//! `marlotte threads inbox`: the oldest message in one thread that this role has not read, for a session that is
//! already running. It fetches once and prints. It never marks a message read, posts, waits or runs anything.

use clap::Args;
use marlotte_engine_api::{
    Call, CrewRoles, EngineError, ListRoles, ListThreads, MessageShown, Operation, ReadThread, RoleShown, ThreadScope,
    ThreadShown, ThreadsList, ThreadsRead,
};
use marlotte_engine_client::EngineClient;
use serde_json::{json, Value};

use super::{as_holder, ended_error, given_away, name_of, Holder};
use crate::out;
use crate::{Ctx, Failure};

#[derive(Args)]
pub struct InboxArgs {
    thread: String,
    /// The Ship the thread belongs to. A thread in another Ship is refused.
    #[arg(long)]
    ship: String,
    /// The Voyage the thread belongs to. A thread in another Voyage, or in none, is refused.
    #[arg(long)]
    voyage: String,
    #[command(flatten)]
    holder: Holder,
}

/// The role this token speaks for, with the binding and epoch the Engine identified it by.
struct Me {
    role: RoleShown,
    binding: String,
    epoch: u32,
}

pub async fn inbox(ctx: &Ctx, args: InboxArgs) -> Result<(), Failure> {
    let client = as_holder(ctx, args.holder).await?;
    let scope = ThreadScope { ship: args.ship, voyage: Some(args.voyage) };
    let (me, thread, message) = find(&client, &args.thread, scope).await.map_err(|e| if ctx.json { e } else { plain_failure(e) })?;
    if ctx.json {
        out::line(&shown(&me, &thread, message.as_ref()).to_string());
        return Ok(());
    }
    let title = plain(me.role.role.title.as_deref().unwrap_or(&me.role.name));
    let Some(message) = message else {
        out::line(&format!("Nothing unread for {title} in {}.", plain(&thread.thread)));
        return Ok(());
    };
    out::line(&format!("For {title}, from {}: {}", plain(&name_of(&thread, &message.from)), plain(&thread.subject)));
    let posted = plain(&out::when(&message.posted_at, true));
    out::line(&format!("{}  {}  {}  {posted}", message.seq, plain(&message.message), message.kind.as_str()));
    for line in message.body.lines() {
        out::line(&format!("  {}", plain(line)));
    }
    Ok(())
}

async fn find(client: &EngineClient, id: &str, scope: ThreadScope) -> Result<(Me, ThreadShown, Option<MessageShown>), Failure> {
    let me = me(client).await?;
    let thread = in_scope(client, &me, id, scope).await?;
    let message = match thread.unread {
        0 => None,
        _ => oldest_unread(client, &me, &thread.thread).await?,
    };
    Ok((me, thread, message))
}

/// `text` for one line of a terminal. Other sessions write it, so each control, invisible or direction-changing
/// character is written as its escape, such as `\u{1b}`, and cannot move the cursor, start a line or reorder words.
fn plain(text: &str) -> String {
    let hidden = |c: char| {
        c.is_control()
            || matches!(c, '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}'
                | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{fff9}'..='\u{fffb}' | '\u{e0000}'..='\u{e007f}')
    };
    text.chars().map(|c| if hidden(c) { c.escape_default().to_string() } else { c.to_string() }).collect()
}

/// A failure whose words may quote what the Engine sent, made safe to print.
fn plain_failure(failure: Failure) -> Failure {
    match failure {
        Failure::Reply(mut reply) => {
            if let Some(error) = &mut reply.error {
                error.message = plain(&error.message);
            }
            Failure::Reply(reply)
        }
        Failure::Rejected(mut error) => {
            error.message = plain(&error.message);
            Failure::Rejected(error)
        }
        Failure::Client(message) => Failure::Client(plain(&message)),
        other => other,
    }
}

fn shown(me: &Me, thread: &ThreadShown, message: Option<&MessageShown>) -> Value {
    json!({
        "role": {
            "id": me.role.role.id,
            "ship": me.role.ship,
            "name": me.role.name,
            "title": me.role.role.title,
            "binding": me.binding,
            "epoch": me.epoch,
        },
        "thread": thread,
        "message": message,
    })
}

/// One reply and the binding it was answered for. Once `me` is known, every reply must be for that binding.
async fn fetch<O: Operation>(client: &EngineClient, me: Option<&Me>, call: Call) -> Result<(O::Output, Option<String>), Failure> {
    let reply = client.call(call).await?;
    let binding = reply.receipt.caller.binding.clone();
    // A refusal may name no caller. A result always names the one it was for.
    if me.is_some_and(|me| binding.as_ref() != Some(&me.binding) && (reply.ok || binding.is_some())) {
        return Err(Failure::Client("The Engine answered for a different binding than this session's.".into()));
    }
    if !reply.ok {
        return Err(given_away(Failure::Reply(Box::new(reply))));
    }
    Ok((reply.into_result::<O>().map_err(|e| Failure::Client(e.message))?, binding))
}

async fn me(client: &EngineClient) -> Result<Me, Failure> {
    let call = Call::of::<CrewRoles>(&ListRoles { scope: None, presets: None });
    let (roles, binding) = fetch::<CrewRoles>(client, None, call).await?;
    let binding = binding.ok_or_else(|| Failure::Rejected(ended_error()))?;
    roles
        .roles
        .into_iter()
        .find_map(|role| {
            let epoch = role.holder.as_ref().filter(|holder| holder.binding == binding)?.epoch;
            Some(Me { role, binding: binding.clone(), epoch })
        })
        .ok_or_else(|| Failure::Rejected(ended_error()))
}

/// The thread, if this role is in it and its scope is exactly `scope`. Reading records delivery, so this comes first.
async fn in_scope(client: &EngineClient, me: &Me, id: &str, scope: ThreadScope) -> Result<ThreadShown, Failure> {
    let call = Call::of::<ThreadsList>(&ListThreads { unread: None, scope: Some(scope.clone()) });
    let (listed, _) = fetch::<ThreadsList>(client, Some(me), call).await?;
    listed.threads.into_iter().find(|shown| shown.thread == id && shown.scope == scope).ok_or_else(|| {
        let voyage = scope.voyage.as_deref().unwrap_or_default();
        Failure::Rejected(EngineError::not_found(format!("This role is in no thread {id} in Ship {}, Voyage {voyage}.", scope.ship)))
    })
}

/// The first message `me` has not read. Each recipient has a state of its own, and only `me`'s counts.
///
/// It reads one message at a time because the Engine records every message it returns as delivered. Messages after
/// the one printed stay undelivered.
async fn oldest_unread(client: &EngineClient, me: &Me, thread: &str) -> Result<Option<MessageShown>, Failure> {
    let mut after = 0;
    loop {
        let input = ReadThread { thread: thread.to_owned(), after: Some(after), limit: Some(1), key: None };
        let (page, _) = fetch::<ThreadsRead>(client, Some(me), Call::of::<ThreadsRead>(&input)).await?;
        if page.thread != thread {
            return Err(Failure::Client(format!("The Engine returned another thread than {thread}.")));
        }
        let unread = |message: &MessageShown| message.states.iter().any(|state| state.party == me.role.role.id && state.read_at.is_none());
        if let Some(message) = page.messages.into_iter().find(unread) {
            return Ok(Some(message));
        }
        match page.next_after {
            Some(next) if next > after => after = next,
            Some(_) => return Err(Failure::Client(format!("The Engine's pages of {thread} do not advance."))),
            None => return Ok(None),
        }
    }
}
