//! The Engine side of an owner menu for the messaging limit, on a disposable store.
//!
//! A scripted owner sends one `Call` a line and reads one `RESULT <Reply>` a line. The harness adds the owner's
//! synthetic identity itself and never writes it out. With `MARLOTTE_LIMIT_MENU=1` the lines are stdin and
//! stdout, for a desktop adapter. Otherwise a thread in this test plays the owner.

use std::collections::HashSet;
use std::io::Write;
use std::sync::mpsc::{channel, Receiver, Sender};

use super::*;

// ---------------------------------------------------------------------------------------------------------------
// The proposed read

pub(super) struct Preview;

impl Operation for Preview {
    const NAME: &'static str = "authority.preview_messaging_limit";
    const V: u32 = 1;
    const PERMISSION: Option<Permission> = None;
    const MUTATING: bool = false;
    type Input = Value;
    type Output = Value;
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Asked {
    role: String,
}

/// The [`proposal`] and its pin, or the reason [`limit`] would refuse the role now and nothing to confirm.
pub(super) fn preview(ctx: &mut Ctx<'_>, input: Value) -> Result<Value, EngineError> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(Preview::NAME));
    }
    let input: Asked = serde_json::from_value(input).map_err(|e| EngineError::bad_input("", e.to_string()))?;
    let Some(target) = role(ctx.db, &input.role)? else {
        return Err(EngineError::not_found(format!("There is no role {}.", input.role)));
    };
    if let Some(refusal) = blocked(ctx.db, &target)? {
        return Ok(json!({"role":target.id,"title":target.title,"blocked":refusal.details["reason"],"proposal":null,"pin":null}));
    }
    let shown = proposal(ctx.db, &target, ctx.now_unix())?;
    let pin = digest(&shown);
    Ok(json!({"role":target.id,"title":target.title,"blocked":null,"proposal":shown,"pin":pin}))
}

// ---------------------------------------------------------------------------------------------------------------
// The harness

/// Lines from and to whoever plays the owner.
struct Pipe {
    read: Box<dyn FnMut() -> String>,
    write: Box<dyn FnMut(String)>,
}

/// The most lines the owner may send in one phase.
const LINES: usize = 40;

impl Pipe {
    fn stdio() -> Self {
        Self {
            read: Box::new(|| {
                let mut line = String::new();
                assert!(std::io::stdin().read_line(&mut line).unwrap() > 0, "the owner left early");
                line
            }),
            // The test runner leaves its own line open, so every line starts on a new one.
            write: Box::new(|line| {
                println!("\n{line}");
                std::io::stdout().flush().unwrap();
            }),
        }
    }

    fn say(&mut self, line: String) {
        (self.write)(line);
    }

    fn hear(&mut self) -> String {
        (self.read)().trim().to_owned()
    }
}

/// Reads a call and checks what every phase requires of one.
fn call(line: &str) -> Call {
    let call: Call = serde_json::from_str(line).unwrap();
    assert_eq!(call.v, Some(1));
    call
}

/// Lets the owner limit `name`, and returns once the owner moves on from a role that is limited.
fn limiting(f: &Fixture, pipe: &mut Pipe, name: &str, id: &str) {
    pipe.say(format!("LIMIT {name}"));
    let mut shown = HashSet::new();
    let mut applied: Option<Value> = None;
    let mut race = false;
    for _ in 0..LINES {
        let line = pipe.hear();
        match line.as_str() {
            "advance" => {
                assert!(applied.is_some(), "{name} is not limited");
                let remembered: i64 = f
                    .db()
                    .query_row("SELECT count(*) FROM idempotency WHERE op = ?1 AND key LIKE '%' || ?2 || '%'", [Limit::NAME, id], |r| r.get(0))
                    .unwrap();
                assert_eq!(remembered, 1, "{name} was limited once");
                return;
            }
            "claim-during-confirm" => {
                assert!(applied.is_none() && !race);
                race = true;
                continue;
            }
            _ => {}
        }
        let call = call(&line);
        let op = call.op.clone();
        let key = call.idempotency_key.clone().unwrap_or_default();
        match op.as_str() {
            Preview::NAME => assert_eq!(call.input, json!({ "role": id })),
            Limit::NAME => {
                let pin = call.input["pin"].as_str().unwrap().to_owned();
                assert_eq!(call.input, json!({ "role": id, "pin": pin }));
                assert!(shown.contains(&pin), "the owner confirms only what a preview showed");
                assert_eq!(key, format!("messaging-limit-{id}-{pin}"));
                if std::mem::take(&mut race) {
                    let (other, name) = (f.another(), name.to_owned());
                    let label = format!("{name}-raced");
                    f.engine.before_next_write(move || assert!(send(&other, &session(&name), "crew.claim", claiming(&name, &label), &label).ok));
                }
            }
            "authority.decide" => {
                assert_eq!(call.input["answer"], "declined");
                assert_eq!(key, format!("owner-card-{}", call.input["request"].as_str().unwrap()));
            }
            "authority.requests" | "crew.roles" | "crew.roster" | "catalogue.list" => {}
            _ => panic!("unexpected operation while limiting: {op}"),
        }
        let (before, logged) = (f.counts(), rules_logged(f));
        let reply = json!(f.engine.dispatch(call, &f.owner));
        if op == Preview::NAME {
            shown.extend(reply["result"]["pin"].as_str().map(str::to_owned));
        } else if op == Limit::NAME {
            if let Some(first) = &applied {
                assert_eq!(&reply, first, "a repeated confirmation returns the first reply");
                assert_eq!(f.counts(), before, "and writes nothing");
            } else if reply["ok"] == true {
                applied = Some(reply.clone());
            } else {
                // A racing claim writes its own log entries, which name no rule.
                assert_eq!((f.counts().0, rules_logged(f)), (before.0, logged), "a refusal writes no rule");
            }
        }
        pipe.say(format!("RESULT {reply}"));
    }
    panic!("the owner sent more than {LINES} lines");
}

/// Log entries that name a rule.
fn rules_logged(f: &Fixture) -> i64 {
    f.db().query_row("SELECT count(*) FROM authority_log WHERE authorization IS NOT NULL", [], |r| r.get(0)).unwrap()
}

/// Has a session claim `name`, lets the owner bind it, and returns the holder.
fn binding(f: &Fixture, pipe: &mut Pipe, name: &str) -> Caller {
    let label = format!("{name}-session");
    let claim = f.claim(name, &label);
    let cards = f.ok(&f.owner, "authority.requests", json!({"state":"pending"}), "");
    let cards = cards["requests"].as_array().unwrap();
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0]["claim"], claim["claim"]);
    only_messaging(name, &cards[0]["facts"]["preview"]["rules"]);
    pipe.say(format!("MENU {name}"));
    pipe.say(format!("COMPARE {}", claim["code"].as_str().unwrap()));
    let mut bound: Option<Value> = None;
    for _ in 0..LINES {
        let line = pipe.hear();
        if line == "advance" {
            assert!(bound.is_some(), "{name} has no holder");
            return Caller::presenting(Credential::Binding { token_sha256: sha256_hex(label.as_bytes()) }, Some(501));
        }
        let call = call(&line);
        let binds = call.op == "crew.bind";
        match call.op.as_str() {
            "crew.bind" => {
                assert_eq!((&call.input["claim"], &call.input["code"]), (&claim["claim"], &claim["code"]));
                assert_eq!(call.idempotency_key.as_deref(), Some(format!("owner-card-{}", cards[0]["request"].as_str().unwrap()).as_str()));
            }
            "authority.requests" | "crew.roles" | "crew.roster" | "catalogue.list" => {}
            op => panic!("unexpected operation while binding: {op}"),
        }
        let reply = json!(f.engine.dispatch(call, &f.owner));
        assert_eq!(reply["ok"], true, "{reply}");
        if binds {
            assert_eq!(bound.get_or_insert_with(|| reply.clone()), &reply);
        }
        pipe.say(format!("RESULT {reply}"));
    }
    panic!("the owner sent more than {LINES} lines");
}

/// Runs both phases for both roles, then checks what the two holders can do.
fn serve(pipe: &mut Pipe) {
    let mut f = Fixture::new();
    f.engine = f.engine.serving::<Preview>(preview);
    let names = [FIRST_MATE, "engineer"];
    let ids = names.map(|name| f.register(name));
    for (name, id) in names.iter().zip(&ids) {
        limiting(&f, pipe, name, id);
    }
    let [mate, engineer] = names.map(|name| binding(&f, pipe, name));

    for holder in [&mate, &engineer] {
        let denied = f.send(holder, "voyage.list", json!({}), "").error.unwrap();
        assert_eq!(denied.details["reason"], "prohibited");
    }
    let opened = json!({"with":[{"ship":SHIP,"role":"engineer"}],"subject":"Review a change","scope":{"ship":SHIP}});
    let thread = f.ok(&mate, "threads.open", opened, "open")["thread"].clone();
    f.ok(&mate, "threads.post", json!({"thread":thread,"kind":"request","body":"Check the change."}), "ask");
    let read = f.ok(&engineer, "threads.read", json!({"thread":thread}), "");
    assert_eq!(read["messages"][0]["body"], "Check the change.");

    let roles: Vec<_> = names
        .iter()
        .zip(&ids)
        .map(|(name, id)| {
            let live = f.live_rules(id);
            only_messaging(name, &live.iter().map(|a| json!({"capability":a.capability,"scope":a.scope,"mode":a.mode})).collect());
            let allowed: Vec<_> = live.iter().filter(|a| a.mode != "prohibited").map(|a| json!({"capability":a.capability,"scope":a.scope,"mode":a.mode})).collect();
            json!({"name":name,"role":id,"allowed":allowed,"prohibited":live.len() - allowed.len()})
        })
        .collect();
    pipe.say(format!("DONE {}", json!({ "roles": roles })));
}

// ---------------------------------------------------------------------------------------------------------------
// The scripted owner

struct Script {
    to: Sender<String>,
    from: Receiver<String>,
}

impl Script {
    fn next(&self, prefix: &str) -> String {
        let line = self.from.recv().expect("the harness stopped");
        line.strip_prefix(prefix).unwrap_or_else(|| panic!("wanted {prefix}, got {line}")).to_owned()
    }

    fn say(&self, line: &str) {
        self.to.send(line.to_owned()).unwrap();
    }

    fn call(&self, op: &str, input: Value, key: Option<String>) -> Value {
        let mut call = json!({"op":op,"v":1,"input":input});
        if let Some(key) = key {
            call["idempotency_key"] = json!(key);
        }
        self.say(&call.to_string());
        serde_json::from_str(&self.next("RESULT ")).unwrap()
    }

    fn read(&self, op: &str, input: Value) -> Value {
        let reply = self.call(op, input, None);
        assert_eq!(reply["ok"], true, "{reply}");
        reply["result"].clone()
    }

    fn preview(&self, id: &str) -> Value {
        self.read(Preview::NAME, json!({ "role": id }))
    }

    fn confirm(&self, shown: &Value) -> Value {
        let (id, pin) = (shown["role"].as_str().unwrap(), shown["pin"].as_str().unwrap());
        self.call(Limit::NAME, json!({"role":id,"pin":pin}), Some(format!("messaging-limit-{id}-{pin}")))
    }

    fn pending(&self) -> Value {
        let cards = self.read("authority.requests", json!({"state":"pending"}));
        assert_eq!(cards["requests"].as_array().unwrap().len(), 1);
        cards["requests"][0].clone()
    }

    fn play(self) {
        for name in [FIRST_MATE, "engineer"] {
            assert_eq!(self.next("LIMIT "), name);
            let roster = self.read("crew.roles", json!({"scope":{"ship":SHIP}}));
            let entry = roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == name).unwrap();
            let id = entry["role"]["id"].as_str().unwrap();
            let mut shown = self.preview(id);
            assert!(shown["blocked"].is_null());
            only_messaging(name, &shown["proposal"]["after"]);
            if name == "engineer" {
                // A session claims the role after the owner confirms and before the limit is written.
                self.say("claim-during-confirm");
                let refused = self.confirm(&shown);
                assert_eq!(refused["error"]["reason"], "claim_pending", "{refused}");
                let closed = self.preview(id);
                assert_eq!((&closed["blocked"], &closed["proposal"], &closed["pin"]), (&json!("claim_pending"), &Value::Null, &Value::Null));
                let card = self.pending();
                let key = format!("owner-card-{}", card["request"].as_str().unwrap());
                let declined = self.call("authority.decide", json!({"request":card["request"],"answer":"declined"}), Some(key));
                assert_eq!(declined["result"]["state"], "declined");
                shown = self.preview(id);
            }
            // The first reply is taken as lost, so the owner sends the same line again.
            let lost = self.confirm(&shown);
            let recovered = self.confirm(&shown);
            assert_eq!(recovered["ok"], true, "{recovered}");
            assert_eq!(recovered, lost);
            assert_eq!(recovered["result"]["first_binding"], shown["proposal"]["after"]);
            assert_eq!(self.preview(id)["blocked"], "rules_exist");
            self.say("advance");
        }
        for name in [FIRST_MATE, "engineer"] {
            assert_eq!(self.next("MENU "), name);
            let code = self.next("COMPARE ");
            let card = self.pending();
            assert_eq!(card["code"], code);
            only_messaging(name, &card["facts"]["preview"]["rules"]);
            let key = format!("owner-card-{}", card["request"].as_str().unwrap());
            assert_eq!(self.call("crew.bind", json!({"claim":card["claim"],"code":code}), Some(key))["ok"], true);
            self.say("advance");
        }
        let done: Value = serde_json::from_str(&self.next("DONE ")).unwrap();
        for role in done["roles"].as_array().unwrap() {
            assert_eq!(role["allowed"], json!([{"capability":"threads","scope":"ship:fixture","mode":"automatic"}]));
        }
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

#[test]
fn an_owner_menu_limits_and_binds_both_roles() {
    if std::env::var("MARLOTTE_LIMIT_MENU").as_deref() == Ok("1") {
        return serve(&mut Pipe::stdio());
    }
    let (to, lines) = channel();
    let (replies, from) = channel();
    let owner = std::thread::spawn(|| Script { to, from }.play());
    let mut pipe = Pipe {
        read: Box::new(move || lines.recv().expect("the owner stopped")),
        write: Box::new(move |line| replies.send(line).expect("the owner stopped")),
    };
    serve(&mut pipe);
    owner.join().unwrap();
}

#[test]
fn only_the_owner_reads_the_preview_and_a_blocked_role_offers_nothing_to_confirm() {
    let mut f = Fixture::new();
    f.engine = f.engine.serving::<Preview>(preview);
    let id = f.register("engineer");
    let ask = |who: &Caller, input: Value| f.send(who, Preview::NAME, input, "");
    let reason = |reply: Reply| {
        assert!(reply.result.is_none());
        let error = reply.error.unwrap();
        error.details.get("reason").and_then(Value::as_str).unwrap_or(error.code.as_str()).to_owned()
    };
    assert_eq!(reason(ask(&session("engineer"), json!({ "role": id }))), "owner_only");
    assert_eq!(reason(ask(&f.owner, json!({"role":"cr_missing"}))), "not_found");
    assert_eq!(reason(ask(&f.owner, json!({"role":id,"mode":"automatic"}))), "bad_input");

    // The pin is the one the limit accepts, and reading it changes nothing.
    let before = f.counts();
    let shown = ask(&f.owner, json!({ "role": id })).result.unwrap();
    assert_eq!(json!({"role":id,"pin":shown["pin"]}), f.confirmed(&id));
    assert_eq!((f.counts().0, f.counts().1), (before.0, before.1));

    let blocked = |id: &str, reason: &str| {
        let shown = ask(&f.owner, json!({ "role": id })).result.unwrap();
        assert_eq!((&shown["blocked"], &shown["proposal"], &shown["pin"]), (&json!(reason), &Value::Null, &Value::Null));
    };
    f.claim("engineer", "waiting");
    blocked(&id, "claim_pending");
    let held = f.register("designer");
    f.hold("designer", "holder");
    blocked(&held, "role_was_held");
    assert_eq!(reason(ask(&Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"holder") }, Some(501)), json!({ "role": id }))), "owner_only");
    let ruled = f.register("reviewer");
    f.ok(&f.owner, Limit::NAME, f.confirmed(&ruled), "limit");
    blocked(&ruled, "rules_exist");
}
