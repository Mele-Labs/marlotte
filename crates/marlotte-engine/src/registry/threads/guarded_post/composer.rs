//! The Engine side of a Voyage composer for the guarded post, on a disposable store.
//!
//! With `MARLOTTE_GUARDED_POST=1` the lines are stdin and stdout, for a desktop adapter. Otherwise a thread in
//! this test plays the owner and nothing reads stdin. The harness adds the owner's synthetic identity itself and
//! never writes it out.
//!
//! The harness first writes `SEAT <entry>`: the `crew.roles` entry of `engineer`, bound in Ship `marlotte`. The
//! Voyage is `review`. It then answers every line it reads with exactly one line, in order. The store lives until
//! `finish`, so the owner's process may restart in between if whoever holds this pipe keeps it open.
//!
//! | The owner writes | The harness answers |
//! |---|---|
//! | a `Call` as JSON, `v` 1, for an operation in [`SERVED`] | `RESULT <Reply>` from the Engine's own `dispatch` |
//! | a `Call` for any other operation, `threads.post` included | `REFUSED <op>`, and the Engine never sees it |
//! | `replace-during-post` | `ARMED`. A second session is bound just before the next new guarded post commits |
//! | `replace` | `REPLACED <entry>`. A second session is bound now |
//! | `fetch` or `mark` | The scripted recipient fetches or explicitly marks the waiting request read |
//! | `answer` | `ANSWERED <message>`. The holder read the owner's last request and posted [`ANSWER`] in reply |
//! | `restart` | `REOPENED <entry>`. Drop the Engine, reopen its store and subscribe again |
//! | `finish` | `DONE {"owner":n,"engineer":n,"replaced":bool}`, the messages stored from each, and the test ends |
//!
//! `answer` is `REFUSED answer` unless the owner's last request succeeded and is unanswered. The holder is replaced
//! once a run, so a second `replace` or `replace-during-post` is refused the same way. A line that is not a `Call`,
//! a guarded post without a key, more than [`LINES`] lines or an early end of input fails the test.

use std::collections::HashMap;
use std::io::Write;
use std::sync::mpsc::{channel, Receiver, Sender};

use super::*;

#[cfg(crew_rehearsal)]
#[allow(unexpected_cfgs)]
mod socket;

const SERVED: [&str; 5] = ["crew.roles", "threads.open", "threads.list", "threads.read", PostToHolder::NAME];
const ANSWER: &str = "The API review and the restart test.";
const LINES: usize = 200;

// ---------------------------------------------------------------------------------------------------------------
// The harness

/// Lines from and to whoever plays the owner.
struct Pipe {
    read: Box<dyn FnMut() -> String>,
    write: Box<dyn FnMut(String)>,
}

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
}

struct Harness {
    f: Fixture,
    holder: Caller,
    /// The owner's stored messages by key.
    posted: HashMap<String, Value>,
    /// The owner's last request and its thread, until it is answered.
    unanswered: Option<(Value, Value)>,
    answers: usize,
    armed: bool,
    replaced: bool,
}

impl Harness {
    fn new() -> Self {
        let mut f = Fixture::new();
        f.engine = authority::with_messaging_limits(f.engine);
        f.register(SHIP, "engineer");
        // Restrict before claiming, just as the owner menu must. Neither
        // operation is added to the set accepted from the dialogue pipe.
        let role = f.seat()["role"]["id"].clone();
        let preview = f.ok(&f.owner, "authority.preview_messaging_limit", json!({"role":role}), "");
        let input = json!({"role":role,"pin":preview["pin"]});
        let limited = f.ok(&f.owner, "authority.limit_to_messaging", input, "limit-engineer");
        assert_eq!(limited["first_binding"], preview["proposal"]["after"]);
        let holder = f.hold("first");
        authority::assert_messaging_role(&f.db(), role.as_str().unwrap());
        assert_eq!(why(&send(&f.engine, &holder, "voyage.list", json!({}), "")), "prohibited");
        Self { f, holder, posted: HashMap::new(), unanswered: None, answers: 0, armed: false, replaced: false }
    }

    /// The one line that answers `line`.
    fn line(&mut self, line: &str) -> String {
        match line {
            "replace" | "replace-during-post" if self.armed || self.replaced => format!("REFUSED {line}"),
            "replace-during-post" => {
                self.armed = true;
                "ARMED".to_owned()
            }
            "replace" => {
                self.holder = self.f.hold("second");
                self.replaced = true;
                format!("REPLACED {}", self.f.seat())
            }
            "fetch" | "mark" => {
                let Some((thread, request)) = &self.unanswered else { return format!("REFUSED {line}") };
                if line == "fetch" {
                    self.f.ok(&self.holder, "threads.read", json!({"thread":thread}), "");
                } else {
                    let input = json!({"thread":thread, "through":request});
                    self.f.ok(&self.holder, "threads.mark_read", input, &format!("mark-{}", request.as_str().unwrap()));
                }
                format!("OBSERVED {line}")
            }
            "answer" => self.answer(),
            _ => self.call(line),
        }
    }

    fn call(&mut self, line: &str) -> String {
        let call: Call = serde_json::from_str(line).unwrap();
        assert_eq!(call.v, Some(1));
        if !SERVED.contains(&call.op.as_str()) {
            return format!("REFUSED {}", call.op);
        }
        let reply = if call.op == PostToHolder::NAME { self.post(call) } else { self.f.engine.dispatch(call, &self.f.owner) };
        format!("RESULT {}", json!(reply))
    }

    fn post(&mut self, call: Call) -> Reply {
        let key = call.idempotency_key.clone().expect("a guarded post carries a key");
        let thread = call.input["message"]["thread"].clone();
        let replacing = self.armed && !self.posted.contains_key(&key);
        let before = (self.f.messages(), self.f.seat());
        if replacing {
            let (claim, other, owner) = (self.f.claim("second"), self.f.another(), self.f.owner.clone());
            self.f.engine.before_next_write(move || drop(ok(&other, &owner, "crew.bind", claim, "bind-second")));
        }
        let reply = self.f.engine.dispatch(call, &self.f.owner);
        if replacing {
            assert_ne!(self.f.seat()["holder"], before.1["holder"], "the replacement committed");
            assert!(!reply.ok, "a post followed the replacement");
            (self.armed, self.replaced, self.holder) = (false, true, session("second"));
        }
        let new = reply.ok && !self.posted.contains_key(&key);
        assert_eq!(self.f.messages(), before.0 + i64::from(new), "only a new, successful post stores a message");
        if reply.ok {
            let message = json!(reply.result)["message"].clone();
            assert_eq!(self.posted.entry(key).or_insert_with(|| message.clone()), &message, "one key names one message");
            if new {
                self.unanswered = Some((thread, message));
            }
        }
        reply
    }

    /// The holder reads the owner's last request, then posts the linked answer with the shipped operation.
    fn answer(&mut self) -> String {
        let Some((thread, request)) = self.unanswered.take() else { return "REFUSED answer".to_owned() };
        let page = self.f.ok(&self.holder, "threads.read", json!({ "thread": thread }), "");
        assert!(page["messages"].as_array().unwrap().iter().any(|m| m["message"] == request && m["from"] == "owner"));
        let body = if self.answers == 0 { ANSWER } else { "Yes. Merge the API change first, then rerun the desktop restart test." };
        let reply = json!({"thread":thread,"kind":"message","body":body,"reply_to":request});
        let answer = self.f.ok(&self.holder, "threads.post", reply, &format!("answer-{}", request.as_str().unwrap()));
        self.answers += 1;
        format!("ANSWERED {}", answer["message"].as_str().unwrap())
    }

    fn done(&self) -> Value {
        // Recheck even when a replacement won the race against the post.
        authority::assert_messaging_role(&self.f.db(), self.f.seat()["role"]["id"].as_str().unwrap());
        assert_eq!(why(&send(&self.f.engine, &self.holder, "voyage.list", json!({}), "")), "prohibited");
        let owner = self.f.count("SELECT count(*) FROM crew_message WHERE from_party = 'owner'");
        let engineer = self.f.messages() - owner;
        assert_eq!((owner as usize, engineer as usize), (self.posted.len(), self.answers));
        json!({"owner":owner,"engineer":engineer,"replaced":self.replaced})
    }
}

fn publish(pipe: &mut Pipe, line: String) {
    for token in [String::from_utf8(OWNER.to_vec()).unwrap(), fixture_token("first"), fixture_token("second")] {
        assert!(!line.contains(&token) && !line.contains(&sha256_hex(token.as_bytes())), "private fixture data");
    }
    (pipe.write)(line);
}

fn serve(pipe: &mut Pipe) {
    let mut harness = Harness::new();
    let mut notifier = notify(&harness.f.engine);
    publish(pipe, format!("SEAT {}", harness.f.seat()));
    for _ in 0..LINES {
        let line = (pipe.read)();
        if matches!(line.trim(), "finish" | "restart") {
            if let Some(stop) = notifier.take() {
                stop(&harness.f.engine);
            }
            if line.trim() == "finish" {
                return publish(pipe, format!("DONE {}", harness.done()));
            }
            let before = harness.f.seat();
            let count = harness.f.messages();
            drop(harness.f.engine);
            // Only this test's fresh TempDir. Remove the generated file unread,
            // as in Fixture::another, and restore the synthetic owner identity.
            std::fs::remove_file(harness.f.dir.path().join("private/owner.token")).unwrap();
            let engine = Engine::open(harness.f.dir.path()).unwrap().serving::<PostToHolder>(post_to_holder);
            harness.f.engine = authority::with_messaging_limits(engine);
            harness.f.know_owner();
            assert_eq!(harness.f.seat(), before);
            assert_eq!(harness.f.messages(), count);
            notifier = notify(&harness.f.engine);
            publish(pipe, format!("REOPENED {}", harness.f.seat()));
            continue;
        }
        publish(pipe, harness.line(line.trim()));
    }
    panic!("the owner sent more than {LINES} lines");
}

fn notify(engine: &Engine) -> Option<impl FnOnce(&Engine)> {
    // The Electron rehearsal uses real post-commit notifications. Only a
    // thread id crosses the test pipe. No hint is a message or a receipt.
    if std::env::var("MARLOTTE_GUARDED_POST").as_deref() == Ok("1")
        && std::env::var("MARLOTTE_DIALOGUE_WAKE").as_deref() == Ok("1")
    {
        // Never wait for a pipe reader while holding the Engine store lock.
        // The bounded script permits at most one notification per command.
        let (to, from) = channel::<String>();
        let subscription = engine.subscribe(move |event| {
            if event.kind == "thread.posted" && event.data["to"] == json!(["owner"]) {
                to.send(event.data["thread"].as_str().unwrap().to_owned()).unwrap();
            }
        }).unwrap();
        let worker = std::thread::spawn(move || {
            for thread in from {
                println!("\nWAKE {thread}");
                std::io::stdout().flush().unwrap();
            }
        });
        Some(move |engine: &Engine| {
            engine.unsubscribe(subscription.id);
            worker.join().unwrap();
        })
    } else {
        None
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The scripted owner

const QUESTION: &str = "Which checks block the desktop change?";

struct Script {
    to: Sender<String>,
    from: Receiver<String>,
}

/// What one owner process knows after it opens the conversation.
struct View {
    thread: Value,
    expected: Value,
}

impl Script {
    /// Sends one line and returns the one that answers it.
    fn say(&self, line: &str) -> String {
        self.to.send(line.to_owned()).unwrap();
        self.hear()
    }

    fn hear(&self) -> String {
        let line = self.from.recv().expect("the harness stopped");
        assert!(!line.contains(&sha256_hex(OWNER)) && !line.contains(std::str::from_utf8(OWNER).unwrap()));
        line
    }

    fn call(&self, op: &str, input: Value, key: Option<&str>) -> Value {
        let mut call = json!({"op":op,"v":1,"input":input});
        if let Some(key) = key {
            call["idempotency_key"] = json!(key);
        }
        serde_json::from_str(self.say(&call.to_string()).strip_prefix("RESULT ").unwrap()).unwrap()
    }

    fn read(&self, op: &str, input: Value) -> Value {
        let reply = self.call(op, input, None);
        assert_eq!(reply["ok"], true, "{reply}");
        reply["result"].clone()
    }

    fn holder(&self) -> Value {
        let roster = self.read("crew.roles", json!({"scope":{"ship":SHIP}}));
        roster["roles"].as_array().unwrap().iter().find(|r| r["name"] == "engineer").unwrap()["holder"].clone()
    }

    /// Opens the conversation as each owner process does, with the same key.
    fn attach(&self) -> View {
        let holder = self.holder();
        let scope = json!({"ship":SHIP,"voyage":VOYAGE});
        let input = json!({"scope":scope,"with":[{"ship":SHIP,"role":"engineer"}],"subject":"Voyage conversation"});
        let thread = self.call("threads.open", input, Some("owner-open"))["result"]["thread"].clone();
        let listed = self.read("threads.list", json!({ "scope": scope }));
        assert_eq!(listed["threads"].as_array().unwrap().iter().filter(|t| t["thread"] == thread).count(), 1);
        let expected = json!({"ship":SHIP,"voyage":VOYAGE,"role":"engineer","binding":holder["binding"],"epoch":holder["epoch"]});
        View { thread, expected }
    }

    fn post(&self, view: &View, key: &str) -> Value {
        let message = json!({"thread":view.thread,"kind":"request","body":QUESTION});
        self.call(PostToHolder::NAME, json!({"expected":view.expected,"message":message}), Some(key))
    }

    fn history(&self, view: &View) -> Vec<Value> {
        self.read("threads.read", json!({"thread":view.thread}))["messages"].as_array().unwrap().clone()
    }

    fn finish(&self) -> Value {
        serde_json::from_str(self.say("finish").strip_prefix("DONE ").unwrap()).unwrap()
    }
}

/// Runs the harness against `owner` on a thread of its own, once the owner has read the seat.
fn played(owner: impl FnOnce(&Script, Value) + Send + 'static) {
    let (to, lines) = channel();
    let (replies, from) = channel();
    let owner = std::thread::spawn(move || {
        let script = Script { to, from };
        let seat = serde_json::from_str(script.hear().strip_prefix("SEAT ").unwrap()).unwrap();
        owner(&script, seat);
    });
    let mut pipe = Pipe {
        read: Box::new(move || lines.recv().expect("the owner stopped")),
        write: Box::new(move |line| replies.send(line).expect("the owner stopped")),
    };
    serve(&mut pipe);
    owner.join().unwrap();
}

// ---------------------------------------------------------------------------------------------------------------
// Tests

/// The test a desktop adapter runs with `MARLOTTE_GUARDED_POST=1`.
#[test]
fn a_lost_reply_and_a_restart_leave_one_post_and_one_answer() {
    if std::env::var("MARLOTTE_GUARDED_POST").as_deref() == Ok("1") {
        return serve(&mut Pipe::stdio());
    }
    played(|owner, seat| {
        let view = owner.attach();
        assert_eq!((&seat["ship"], &seat["holder"]["binding"]), (&json!(SHIP), &view.expected["binding"]));
        assert_eq!(owner.say("answer"), "REFUSED answer", "nothing was asked");

        // The owner process drops this reply and ends. The Engineer answers before the next one starts.
        let lost = owner.post(&view, "draft-1");
        assert_eq!(lost["ok"], true, "{lost}");
        assert!(owner.say("restart").starts_with("REOPENED "));
        let answer = owner.say("answer").strip_prefix("ANSWERED ").unwrap().to_owned();

        assert!(owner.say("restart").starts_with("REOPENED "));
        let restarted = owner.attach();
        assert_eq!((&restarted.thread, &restarted.expected), (&view.thread, &view.expected));
        let found = owner.read("threads.read", json!({"thread":restarted.thread,"key":"draft-1"}));
        assert_eq!(found["messages"][0]["message"], lost["result"]["message"]);
        assert_eq!(owner.post(&restarted, "draft-1"), lost, "the same call returns the first reply");
        assert_eq!(owner.say("answer"), "REFUSED answer", "it is answered");

        let history = owner.history(&restarted);
        assert_eq!(history.len(), 2);
        assert_eq!((&history[0]["from"], &history[0]["body"]), (&json!("owner"), &json!(QUESTION)));
        assert_eq!((&history[1]["message"], &history[1]["body"]), (&json!(answer), &json!(ANSWER)));
        assert_eq!((&history[1]["from"], &history[1]["from_binding"]), (&seat["role"]["id"], &seat["holder"]["binding"]));
        assert_eq!(history[1]["reply_to"], lost["result"]["message"]);

        // A replacement now leaves the exchange, and a replay still returns the first reply.
        let next = owner.say("replace");
        assert!(next.starts_with("REPLACED ") && owner.holder() != seat["holder"]);
        assert_eq!(owner.post(&restarted, "draft-1"), lost);
        assert_eq!(owner.post(&restarted, "draft-2")["error"]["reason"], "holder_changed");
        assert_eq!(owner.finish(), json!({"owner":1,"engineer":1,"replaced":true}));
    });
}

#[test]
fn a_replacement_before_the_commit_leaves_no_post_and_no_answer() {
    played(|owner, seat| {
        let view = owner.attach();
        assert_eq!(owner.say("replace-during-post"), "ARMED");
        // Reads and a repeated open leave the replacement for the post.
        owner.attach();
        assert_eq!(owner.holder(), seat["holder"]);

        for _ in 0..2 {
            assert_eq!(owner.post(&view, "draft-1")["error"]["reason"], "holder_changed");
            assert_ne!(owner.holder(), seat["holder"]);
            assert_eq!(owner.say("answer"), "REFUSED answer");
        }
        assert!(owner.history(&view).is_empty());
        for again in ["replace", "replace-during-post"] {
            assert_eq!(owner.say(again), format!("REFUSED {again}"));
        }
        assert_eq!(owner.finish(), json!({"owner":0,"engineer":0,"replaced":true}));
    });
}

#[test]
fn an_ordinary_post_or_another_operation_never_reaches_the_engine() {
    let mut harness = Harness::new();
    let thread = harness.f.open(json!({"ship":SHIP,"voyage":VOYAGE}), json!([{"ship":SHIP,"role":"engineer"}]));
    let written = |h: &Harness| ["crew_message", "receipts", "idempotency", "events"].map(|t| h.f.count(&format!("SELECT count(*) FROM {t}")));
    let before = written(&harness);
    for (op, input) in [("threads.post", json!({"thread":thread,"kind":"request","body":QUESTION})), ("crew.bind", json!({})), ("voyage.list", json!({}))] {
        let call = json!({"op":op,"v":1,"input":input,"idempotency_key":"ordinary"});
        assert_eq!(harness.line(&call.to_string()), format!("REFUSED {op}"));
    }
    assert_eq!(written(&harness), before);
}
