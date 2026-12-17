//! Installed-profile bytes with an in-memory transport, never the installed executable.
use super::*;
use crate::channel::Offline;

const STATUS: &str = r#"{"method":"remoteControl/status/changed","params":{"status":"disabled","serverName":"CANARY_SERVER","installationId":"CANARY_INSTALL","environmentId":null},"emittedAtMs":1234}"#;
const WARNING: &str = r#"{"method":"configWarning","params":{"summary":"CANARY_WARNING","details":null},"emittedAtMs":1234}"#;
const AUTH: &str =
    r#"{"id":8,"result":{"authMethod":"chatgpt","authToken":null,"requiresOpenaiAuth":true}}"#;

fn begin(mode: Mode) -> (Offline, codex_text::Bootstrap<'static>) {
    let mut h = Offline::installed(mode);
    let mut b = codex_text::Bootstrap::new(&h.session(), "/empty").unwrap();
    assert!(!b.setup(&mut h.session()).unwrap());
    assert_eq!(h.writes().len(), 1);
    (h, b)
}

fn response(h: &Offline, slot: usize) {
    match slot {
        2 => {}
        3 => h.feed(format!("{AUTH}\n").as_bytes()),
        4 => h.feed(h.fixture(2, 2).as_bytes()),
        5 => h.feed(h.fixture(3, 3).as_bytes()),
        6 => h.feed(h.fixture(4, 5).as_bytes()),
        7 => h.feed(h.fixture(6, 6).as_bytes()),
        _ => unreachable!(),
    }
}

#[test]
fn later_setup_operations() {
    for bad in 4..=7 {
        let (mut h, mut b) = begin(Mode::Golden);
        h.feed(format!("{}{STATUS}\n", h.fixture(1, 1)).as_bytes());
        for slot in 2..=bad {
            assert!(!b.setup(&mut h.session()).unwrap());
            if slot == bad {
                h.feed(b"{\n");
            } else {
                response(&h, slot);
            }
        }
        assert_eq!(b.read(&h.session()), Err(codex_text::Hold::Malformed));
        let record = codex_text::report();
        assert!(record.starts_with("1 2 2 2 ") && record.ends_with(&format!(" {}", bad - 1)));
        diagnostic();
        assert!(h.cancel());
    }
}

// S6.4 identified the envelope, not the contents of params.
const SKILLS: &str = r#"{"method":"skills/changed","params":{},"emittedAtMs":1235}"#;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Notices {
    None,
    Account,
    Repeated,
    Lifecycle,
    Accounting,
}

#[test]
fn pending_account_holds() {
    for fault in [
        WARNING.to_owned(),
        SKILLS.replace("{}", r#"{"extension":"CANARY_CHANGE"}"#),
    ] {
        let (mut h, mut b) = begin(Mode::Golden);
        h.feed(format!("{}{STATUS}\n", h.fixture(1, 1)).as_bytes());
        for slot in 2..=4 {
            assert!(!b.setup(&mut h.session()).unwrap());
            if slot < 4 {
                response(&h, slot);
            }
        }
        h.feed(format!("{SKILLS}\n{fault}\n{}", h.fixture(2, 2)).as_bytes());
        assert!(b.setup(&mut h.session()).is_err());
        let first = codex_text::report();
        assert!(
            first.starts_with("1 2 2 ")
                && first.split_whitespace().nth(4) == Some("5")
                && first.ends_with(" 3")
        );
        assert!(b.snapshot().is_err() && b.next_write().is_none());
        assert!(b.read(&h.session()).is_err());
        assert_eq!(first, codex_text::report());
        assert_eq!(h.writes().len(), 4);
        assert!(h.cancel());
        diagnostic();
    }
}

fn ready(mode: Mode, split: bool, notices: Notices) -> (Offline, codex_text::Bootstrap<'static>) {
    let (mut h, mut b) = begin(mode);
    let reply = h.fixture(1, 1);
    if split {
        h.feed(reply.as_bytes());
        for _ in 0..2 {
            assert!(!b.setup(&mut h.session()).unwrap());
            assert_eq!(b.next_write(), None);
            assert_eq!(h.writes().len(), 1);
        }
        h.feed(format!("{STATUS}\n").as_bytes());
    } else {
        h.feed(format!("{reply}{STATUS}\n").as_bytes());
    }
    b.read(&h.session()).unwrap();
    assert_eq!(b.read(&h.session()), Ok(0));
    for slot in 2..=7 {
        assert_eq!(b.next_write(), Some(slot));
        assert!(!b.setup(&mut h.session()).unwrap());
        if slot == 4 && matches!(notices, Notices::Repeated | Notices::Account) {
            assert_eq!((h.status().last, h.writes().len()), (3, 4));
            if split {
                h.feed(format!("{SKILLS}\n").as_bytes());
                assert_eq!(b.read(&h.session()), Ok(1));
                assert!(!b.setup(&mut h.session()).unwrap());
                assert!(b.next_write().is_none() && b.snapshot().is_err());
                assert_eq!((h.status().last, h.writes().len()), (4, 4));
                response(&h, slot);
            } else {
                h.feed(format!("{SKILLS}\n{}", h.fixture(2, 2)).as_bytes());
            }
        } else {
            response(&h, slot);
        }
        b.read(&h.session()).unwrap();
    }
    assert!(b.setup(&mut h.session()).unwrap());
    assert_eq!(
        (h.status().last, h.writes().len()),
        (
            8 + usize::from(matches!(notices, Notices::Repeated | Notices::Account)),
            7
        )
    );
    (h, b)
}

fn diagnostic() {
    let report = codex_text::report();
    assert!(report.len() <= 508 && report.bytes().all(|b| b.is_ascii_digit() || b == b' '));
    eprintln!("s63 {report}");
}

#[test]
fn startup_negative_delivery() {
    for notice in [
        WARNING.to_owned(),
        STATUS.replace("1234", "null"),
        STATUS.replace("disabled", "connected"),
    ] {
        let (mut h, mut b) = begin(Mode::Golden);
        h.feed(format!("{}{notice}\n{STATUS}\n", h.fixture(1, 1)).as_bytes());
        assert!(b.setup(&mut h.session()).is_err());
        let first = codex_text::report();
        assert!(b.read(&h.session()).is_err());
        assert_eq!(h.writes().len(), 1);
        assert!(h.cancel());
        assert_eq!(first, codex_text::report());
        diagnostic();
    }
    for conflict in [false, true] {
        let (mut h, mut b) = begin(Mode::Golden);
        h.feed(format!("{}{STATUS}\n", h.fixture(1, 1)).as_bytes());
        assert_eq!(b.read(&h.session()), Ok(2));
        if conflict {
            h.contradict()
        } else {
            h.feed(format!("{STATUS}\n").as_bytes());
        }
        assert!(b.setup(&mut h.session()).is_err());
        assert_eq!(h.writes().len(), 1);
        assert!(h.cancel());
    }
    let (mut h, mut b) = begin(Mode::Golden);
    h.feed(h.fixture(1, 1).as_bytes());
    assert!(!b.setup(&mut h.session()).unwrap());
    assert!(h.close());
    assert!(b.read(&h.session()).is_err());
    assert_eq!(h.writes().len(), 1);
    diagnostic();
}

#[test]
fn later_auth_fault() {
    let (mut h, mut b) = begin(Mode::Golden);
    h.feed(format!("{}{STATUS}\n", h.fixture(1, 1)).as_bytes());
    for _ in 0..2 {
        assert!(!b.setup(&mut h.session()).unwrap());
    }
    h.feed(format!("{}\n", AUTH.replace("chatgpt", "CANARY_AUTH")).as_bytes());
    assert!(b.read(&h.session()).is_err());
    let r = codex_text::report();
    assert!(r.starts_with("1 2 2 ") && r.ends_with(" 2"));
    codex_text::failure(codex_text::Hold::Incomplete, 10);
    assert_eq!(r, codex_text::report());
    assert!(h.cancel());
    diagnostic();
}

struct MemoryEffects(Rc<OnceCell<Target>>);
impl Effects for MemoryEffects {
    fn launch(&mut self, t: &Target) -> Option<Target> {
        Some(t.clone())
    }
    fn write(&mut self, _: &Target, _: &str, _: bool) -> Option<(Target, String)> {
        panic!("unencoded write")
    }
    fn cancel(&mut self, target: &Target) {
        self.0.set(target.clone()).unwrap();
    }
}

fn receive(e: &mut Disposable, src: &rx::Source, h: &mut Offline, d: &Driver, closed: bool) {
    let originals: Vec<_> = h
        .originals()
        .into_iter()
        .map(|f| {
            assert_eq!(&f.stream, h.stream());
            rx::Frame {
                position: f.position,
                raw: f.bytes.to_vec(),
            }
        })
        .collect();
    let channel = rx::Channel {
        source: src,
        originals: &originals,
        last: h.status().last,
        clean: h.status().closure == Closure::Clean,
        fault: h.status().output_fault,
    };
    let decoded = d.decoded().unwrap();
    assert_eq!(decoded.prefix.closed, closed);
    let count = decoded.prefix.observations.len();
    let credit = rx::receive(e, channel, decoded).unwrap();
    assert_eq!(credit.source, *src);
    assert_eq!(
        (credit.physical, credit.observations),
        (originals.len(), count)
    );
    assert!(h.credit(&h.stream().clone(), credit.physical));
}

// Derived from 0.177.4 turn_processor and bespoke_event_handling.
// Padding places the reply at physical 21 only for regression. No claim
// that these intervening notifications occurred in the attended session.
fn lifecycle(h: &Offline, early: bool) -> Vec<serde_json::Value> {
    use serde_json::{json, Value};
    let frame = |n| serde_json::from_str::<Value>(&h.fixture(n, n)).unwrap();
    let mut reply = frame(8);
    reply["result"]["turn"]["startedAt"] = Value::Null;
    reply["result"]["turn"]["itemsView"] = json!("notLoaded");
    let mut start = frame(7);
    start["params"]["turn"]["itemsView"] = json!("notLoaded");
    let mut rows = vec![serde_json::from_str(SKILLS).unwrap(); 12];
    if early {
        rows[11] = start.clone();
    }
    rows[0] = json!({"method":"thread/name/updated","params":{"threadId":"T","threadName":"CANARY_LABEL"}});
    rows[1] = json!({"method":"thread/name/updated","params":{"threadId":"T"}});
    rows.push(reply);
    rows.push(if early {
        serde_json::from_str(SKILLS).unwrap()
    } else {
        start
    });
    rows.extend([frame(10), frame(11)]);
    let mut limits = frame(6)["result"]["rateLimits"].clone();
    limits["primary"]["usedPercent"] = json!(11);
    let notice = json!({"method":"account/rateLimits/updated","params":{"rateLimits":limits}});
    let reason = json!({"id":"r","type":"reasoning","summary":[],"content":[]});
    rows.extend([
        json!({"method":"item/started","params":{"item":reason,"threadId":"T","turnId":"U","startedAtMs":2500}}),
        json!({"method":"item/reasoning/summaryPartAdded","params":{"threadId":"T","turnId":"U","itemId":"r","summaryIndex":0}}),
        json!({"method":"item/reasoning/summaryTextDelta","params":{"threadId":"T","turnId":"U","itemId":"r","summaryIndex":0,"delta":"CANARY_SUMMARY"}}),
        notice.clone(),
        json!({"method":"item/reasoning/textDelta","params":{"threadId":"T","turnId":"U","itemId":"r","contentIndex":0,"delta":"CANARY_REASON"}}),
        json!({"method":"item/completed","params":{"item":reason,"threadId":"T","turnId":"U","completedAtMs":2500}}),
        notice,
    ]);
    let mut open = frame(12);
    let mut close = frame(15);
    if early {
        open["params"]["item"]["phase"] = Value::Null;
        close["params"]["item"]["phase"] = Value::Null;
    }
    close["params"]["contentTokenCount"] = json!(2);
    let mut echo = close["params"]["item"].clone();
    echo["startedAtMs"] = json!(2500);
    echo["completedAtMs"] = json!(2500);
    if early {
        close["params"]["contentTokenCount"] = Value::Null;
        open["params"]["item"]["startedAtMs"] = json!(2500);
        open["params"]["item"]["completedAtMs"] = Value::Null;
        close["params"]["item"]["completedAtMs"] = json!(2500);
    }
    let mut terminal = frame(16);
    if early {
        terminal["params"]["turn"]["durationMs"] = Value::Null;
    }
    terminal["params"]["turn"]["itemsView"] = json!("summary");
    terminal["params"]["turn"]["items"] = json!([echo]);
    rows.extend([
        open,
        frame(13),
        frame(14),
        close,
        frame(9),
        terminal,
        frame(17),
    ]);
    rows
}

fn sample(update: serde_json::Value) -> serde_json::Value {
    serde_json::json!({"method":"account/rateLimits/updated","params":{"rateLimits":update}})
}

// Position 121 matches the retained failure family and ordinal only.
// No retained evidence identifies the changed field or adjacent events.
fn with_accounting(rows: &mut Vec<serde_json::Value>) {
    use serde_json::json;
    let credit = |amount: &str| {
        sample(json!({"credits":{
        "hasCredits":true,"unlimited":false,"balance":amount}}))
    };
    let changes = [
        credit("2.50"),
        credit("1.00"),
        credit("3.00"),
        credit("CANARY_BALANCE"),
        sample(json!({"credits":{"hasCredits":false,"unlimited":false,"balance":null}})),
        sample(json!({"primary":{"usedPercent":101,"windowDurationMins":300,"resetsAt":999}})),
        sample(
            json!({"primary":{"usedPercent":0,"windowDurationMins":300,"resetsAt":1111},
            "secondary":{"usedPercent":22,"windowDurationMins":null,"resetsAt":null}}),
        ),
        sample(
            json!({"limitName":"CANARY_LABEL","normalModelSlug":null,"planType":null,
            "spendControlReached":null,"limitId":null,"primary":null,"secondary":null}),
        ),
        sample(json!({"rateLimitReachedType":"rate_limit_reached"})),
        rows[19].clone(), // delayed prior window
    ];
    rows[0] = changes[0].clone(); // while the turn reply is pending
    rows[22] = changes[6].clone();
    rows.splice(26..26, changes.iter().cycle().take(83).cloned());
    rows.insert(111, rows[112].clone()); // token usage immediately before the snapshot
    rows.insert(
        112,
        sample(json!({"rateLimitReachedType":"rate_limit_reached"})),
    );
}

#[test]
fn accounting_boundary() {
    use serde_json::json;
    // No snapshot substitutes for the outstanding qualification reply.
    let (mut h, mut b) = begin(Mode::Golden);
    h.feed(format!("{}{STATUS}\n", h.fixture(1, 1)).as_bytes());
    assert_eq!(b.read(&h.session()), Ok(2));
    assert!(!b.setup(&mut h.session()).unwrap());
    let early = sample(json!({"primary":{"usedPercent":0}}));
    h.feed(format!("{early}\n").as_bytes());
    assert!(b.read(&h.session()).is_err());
    assert!(b.snapshot().is_err());
    assert_eq!(h.writes().len(), 2);
    diagnostic();
    assert!(h.cancel());

    let (mut h, mut b) = ready(Mode::Golden, true, Notices::None);
    let unavailable =
        sample(json!({"planType":null,"spendControlReached":null,"primary":null,"credits":null}));
    let usage = sample(json!({"primary":{"usedPercent":23}}));
    h.feed(format!("{unavailable}\n{usage}\n").as_bytes());
    assert_eq!(b.read(&h.session()), Ok(2));
    let snap = b.snapshot().unwrap();
    assert_eq!(
        (
            snap.existing_credits,
            snap.ordinary_usage_allowed,
            snap.resets_at
        ),
        (None, Some(true), Some(999))
    );
    assert_eq!(h.writes().len(), 7);
    assert!(h.cancel());
    let (mut h, mut b) = ready(Mode::Golden, false, Notices::None);
    let change =
        sample(json!({"credits":{"hasCredits":true,"unlimited":false,"balance":"CANARY_BALANCE"}}));
    h.feed(format!("{change}\n").as_bytes());
    assert!(b.read(&h.session()).is_err());
    assert!(b.snapshot().is_err());
    assert_eq!(h.writes().len(), 7);
    diagnostic();
    assert!(h.cancel());

    for (bad, detail) in [
        (json!("CANARY_BAD"), 1),
        (json!({"limitId":"other"}), 3),
        (json!({"planType":"other"}), 4),
        (json!({"spendControlReached":true}), 5),
        (json!({"rateLimitReachedType":"unknown"}), 6),
        (json!({"primary":{"usedPercent":2147483648_u64}}), 7),
        (json!({"secondary":{"usedPercent":1,"resetsAt":-1}}), 8),
        (
            json!({"credits":{"hasCredits":true,"unlimited":false,"balance":123}}),
            9,
        ),
        (json!({"credits":{"unlimited":true}}), 10),
        (json!({"individualLimit":{"limit":"CANARY_LIMIT"}}), 11),
        (json!({"limitName":false}), 12),
        (json!({"CANARY_EXTRA":true}), 13),
    ] {
        let (mut h, b) = ready(Mode::Golden, true, Notices::None);
        let src = codex_text::test_source(&h, &b);
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let written = h.write_once(8, &wire);
        d.confirm(&h.session(), &wire, written).unwrap();
        let mut rows = lifecycle(&h, false);
        with_accounting(&mut rows);
        rows[112] = sample(bad);
        for row in rows {
            h.feed(format!("{row}\n").as_bytes());
        }
        assert_eq!(h.status().last, 123);
        assert!(d.read(&h.session()).is_err());
        let report = codex_text::report();
        let c: Vec<u16> = report
            .split_whitespace()
            .map(|v| v.parse().unwrap())
            .collect();
        assert_eq!((c[4], c[5], c[17], c[18], c[25]), (121, 15, 9, detail, 8));
        assert!(!d.done());
        assert!(d.read(&h.session()).is_err());
        assert_eq!(report, codex_text::report());
        assert_eq!(h.writes().len(), 8);
        diagnostic();
        assert!(h.cancel());
    }
}

#[test]
fn terminal_requires_complete_delivery() {
    use serde_json::{json, Value};
    for fault in 0..12 {
        let (mut h, b) = ready(Mode::Golden, true, Notices::None);
        let src = codex_text::test_source(&h, &b);
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let written = h.write_once(8, &wire);
        d.confirm(&h.session(), &wire, written).unwrap();
        let mut rows = lifecycle(&h, true);
        let unload = json!({"method":"thread/closed","params":{"threadId":"T"}});
        match fault {
            0 => rows.push(unload),
            1 => rows.truncate(28), // full answer item, no terminal
            2 => rows.insert(13, rows[12].clone()), // second acknowledgement
            3 => rows.push(rows[28].clone()),
            4 => rows[12]["result"]["turn"]["startedAt"] = json!(1),
            5 => {
                rows[12]["result"]["turn"]
                    .as_object_mut()
                    .unwrap()
                    .remove("startedAt");
            }
            6 => rows[12]["result"]["turn"]["CANARY_FIELD"] = Value::Null,
            7 => {
                rows[28]["params"]["turn"]["itemsView"] = json!("notLoaded");
                rows[28]["params"]["turn"]["items"] = json!([]);
            }
            8 => rows.push(json!({"method":"item/tool/call","id":77,"params":{}})),
            9 => {
                let all = json!([
                    rows[15]["params"]["item"],
                    rows[21]["params"]["item"],
                    rows[26]["params"]["item"]
                ]);
                rows[28]["params"]["turn"]["itemsView"] = json!("full");
                rows[28]["params"]["turn"]["items"] = all;
            }
            10 => {
                rows[26]["params"]["completedAtMs"] = json!(9999);
                rows[26]["params"]["item"]["completedAtMs"] = json!(9999);
                rows[28]["params"]["turn"]["items"][0]["completedAtMs"] = json!(9999);
                rows[28]["params"]["turn"]["completedAt"] = Value::Null;
                rows[28]["params"]["turn"]["durationMs"] = json!(1);
            }
            _ => rows.push(json!({"method":"thread/closed","params":{"threadId":"other"}})),
        }
        for row in rows {
            h.feed(format!("{row}\n").as_bytes());
        }
        let read = d.read(&h.session());
        if fault <= 1 {
            read.unwrap();
            assert!(d.decoded().unwrap().finished.is_none());
            assert!(h.close());
            assert_eq!(d.finish(&h.session()).is_ok(), fault == 0);
        } else {
            assert!(read.is_err());
            assert!(h.cancel());
        }
        assert_eq!(h.writes().len(), 8);
    }
}

#[test]
fn turn_refusals() {
    use serde_json::{json, Value};
    for (n, path, bad) in [
        (9, "/params/threadId", json!("other")),
        (10, "/method", json!("thread/closed")),
        (21, "/id", json!("6")),
        (21, "/id", json!(7)),
        (21, "/result", json!({"other":1})),
        (21, "/result/turn", Value::Null),
        (21, "/result/turn/id", json!(" ")),
        (21, "/result/turn/startedAt", json!("CANARY_CLOCK")),
        (21, "/result/turn/startedAt", json!(-1)),
        (21, "/result/turn/rootTurnId", json!("foreign")),
        (21, "/result/turn/clientTurnId", json!("foreign")),
        (21, "/result/turn/items", json!([{}])),
        (21, "/result/turn/status", json!("completed")),
        (21, "/result/turn/error", json!({})),
        (22, "/params/turn/id", json!("different")),
        (22, "/params/turn/startedAt", json!(9)),
        (23, "/params/threadId", json!("foreign")),
        (24, "/params/item/content/0/text", json!("different")),
        (26, "/params/itemId", json!("x")),
        (27, "/params/summaryIndex", json!(-1)),
        (28, "/params/rateLimits/spendControlReached", json!(true)),
        (28, "/params/rateLimits/planType", json!("other")),
        (29, "/params/turnId", json!("foreign")),
        (29, "/method", json!("unknown")),
        (30, "/params/item/id", json!("other")),
        (31, "/params/rateLimits/primary/usedPercent", json!(-1)),
        (31, "/params/rateLimits/primary/resetsAt", json!("bad")),
        (31, "/params/rateLimits/credits", json!({})),
        (32, "/params/item/phase", json!("commentary")),
        (33, "/params/itemId", json!("other")),
        (34, "/params/delta", json!("changed")),
        (35, "/params/item/phase", json!("partial_answer")),
        (37, "/params/turn/items/0/text", json!("CANARY_REPLACEMENT")),
        (37, "/params/turn/items/0/id", json!("x")),
        (37, "/params/turn/items/0/startedAtMs", json!(1)),
        (37, "/params/turn/durationMs", json!(99999)),
        (37, "/params/turn/startedAt", json!(3)),
        (38, "/params/tokenUsage/total/inputTokens", json!(-1)),
        (38, "/params/turnId", json!("other")),
    ] {
        let (mut h, b) = ready(Mode::Golden, false, Notices::None);
        let src = codex_text::test_source(&h, &b);
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let written = h.write_once(8, &wire);
        d.confirm(&h.session(), &wire, written).unwrap();
        let mut rows = lifecycle(&h, false);
        *rows[n - 9].pointer_mut(path).unwrap() = bad;
        for row in rows {
            h.feed(format!("{row}\n").as_bytes());
        }
        assert!(d.read(&h.session()).is_err(), "{n} {path}");
        let first = codex_text::report();
        let codes: Vec<usize> = first
            .split_whitespace()
            .map(|v| v.parse().unwrap())
            .collect();
        if n == 21 && path == "/result/turn/startedAt" {
            assert_eq!(
                (codes[4], codes[5], codes[17], codes[18], codes[25]),
                (21, 4, 1, 4, 7)
            );
        }
        assert!(!d.done());
        assert!(d.read(&h.session()).is_err());
        assert_eq!(first, codex_text::report());
        assert_eq!(h.writes().len(), 8);
        diagnostic();
        assert!(h.cancel());
    }
}

#[test]
fn installed_receiver() {
    for (mode, split, fail_op, notices) in [
        (Mode::Golden, false, 0, Notices::Accounting),
        (Mode::Golden, true, 0, Notices::Accounting),
        (Mode::Golden, false, 0, Notices::Lifecycle),
        (Mode::Golden, true, 0, Notices::Lifecycle),
        (Mode::Golden, false, 0, Notices::None),
        (Mode::Golden, true, 0, Notices::None),
        (Mode::Interrupted, true, 0, Notices::None),
        (Mode::Raced, false, 0, Notices::None),
        (Mode::Trailing, true, 0, Notices::None),
        (Mode::Golden, false, 7, Notices::None),
        (Mode::Golden, false, 8, Notices::None),
        (Mode::Interrupted, false, 9, Notices::None),
        (Mode::Golden, false, 0, Notices::Account),
        (Mode::Golden, true, 0, Notices::Account),
        (Mode::Golden, true, 0, Notices::Repeated),
        (Mode::Interrupted, true, 0, Notices::Repeated),
        (Mode::Raced, false, 0, Notices::Repeated),
    ] {
        let burst = notices == Notices::Repeated;
        let shift = usize::from(matches!(notices, Notices::Repeated | Notices::Account))
            + 2 * usize::from(burst);
        let (mut h, b) = ready(mode, split, notices);
        let snap = b.snapshot().unwrap();
        let principal = snap.principal.to_owned();
        let mut proof = evidence();
        let msg = &mut proof.approved;
        msg.intent = "send-1".into();
        msg.approval = format!("owner-{}", origin().history);
        msg.route.account = snap.account.into();
        msg.route.model = snap.model.into();
        msg.route.generation = 1;
        msg.body = ATTENDED_MESSAGE.into();
        msg.route.input_limit = if cfg!(d22_attended) {
            4096
        } else {
            ATTENDED_MESSAGE.len()
        };
        msg.route.payer = "managed-chatgpt".into();
        proof.actual = msg.route.clone();
        let approved = msg.clone();
        let dir = tempfile::tempdir().unwrap();
        let cancelled = Rc::new(OnceCell::new());
        let mut sink = MemoryEffects(cancelled.clone());
        let mut custody = SyntheticCustody::default();
        let clock = ManualClock::new(OffsetDateTime::UNIX_EPOCH);
        let mut e = Disposable::open(
            &dir.path().join("engine"),
            origin(),
            &mut custody,
            proof,
            &clock,
            &mut sink,
        )
        .unwrap();
        let mut client = Conversation::reopen(Disk::create(dir.path(), origin()), &mut e).unwrap();
        client.edit(ATTENDED_MESSAGE.into()).unwrap();
        client
            .submit_draft(&mut e, approved.route.clone(), approved.approval.clone())
            .unwrap();
        let target = client.turn().unwrap().target.clone().unwrap();
        for step in [Step::Claim, Step::Launch] {
            e.stage(&target, step).unwrap();
        }
        let src = rx::Source {
            origin: origin(),
            target: target.clone(),
            message: approved,
            peer: "offline".into(),
            incarnation: h.stream().incarnation,
            principal,
        };
        rx::bind(&mut e, &src).unwrap();
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let thread = d.thread().unwrap().to_owned();
        let expected = "What makes a software development tool enjoyable to use every day?";
        assert_eq!(expected.len(), 66);
        assert_eq!(src.message.body, expected);
        assert_eq!(
            src.message.route.input_limit,
            if cfg!(d22_attended) {
                4096
            } else {
                expected.len()
            }
        );
        let encode = |text: &str| {
            format!("{}\n",serde_json::json!({"id":6,"method":"turn/start","params":{"threadId":thread,"input":[{"type":"text","text":text,"text_elements":[]}]}})).into_bytes()
        };
        assert_eq!(wire, encode(expected));
        assert!(
            rx::release(&mut e, &src, &thread, &encode(BODY), |_| panic!(
                "historical text escaped"
            ))
            .is_err()
        );
        assert_eq!(h.writes().len(), 7);
        rx::release(&mut e, &src, &thread, &wire, |bytes| {
            let written = h.write_once(8, bytes);
            d.confirm(&h.session(), bytes, written).is_ok()
        })
        .unwrap();
        assert_eq!(h.writes()[7], encode(expected));
        assert!(rx::release(&mut e, &src, &thread, &wire, |_| panic!("second release")).is_err());
        let stop = matches!(mode, Mode::Interrupted | Mode::Raced);
        if burst {
            h.feed(format!("{SKILLS}\n{SKILLS}\n").as_bytes());
            assert_eq!(d.read(&h.session()), Ok(2));
            assert_eq!(d.read(&h.session()), Ok(0));
            assert!(!d.done());
            assert_eq!(h.writes().len(), 8);
            assert!(observe(&mut e, "send-1").answer().is_none());
        }
        let accounting = notices == Notices::Accounting;
        let realistic = accounting || notices == Notices::Lifecycle;
        if realistic {
            let mut rows = lifecycle(&h, split);
            if accounting {
                with_accounting(&mut rows);
            }
            for chunk in rows.chunks(if split { 1 } else { rows.len() }) {
                let block = chunk
                    .iter()
                    .map(|row| format!("{row}\n"))
                    .collect::<String>();
                h.feed(block.as_bytes());
                assert_eq!(d.read(&h.session()), Ok(chunk.len()));
                assert_eq!(d.read(&h.session()), Ok(0));
                if split && (32..37).contains(&h.status().last) {
                    receive(&mut e, &src, &mut h, &d, false);
                    assert_eq!(h.status().covered, h.status().last);
                }
                assert!(observe(&mut e, "send-1").answer().is_none());
            }
        } else if fail_op != 7 {
            h.feed(
                h.fixture(
                    7,
                    if burst || stop || fail_op == 8 {
                        12
                    } else {
                        17
                    },
                )
                .as_bytes(),
            );
            d.read(&h.session()).unwrap();
        }
        if stop {
            client.stop_attempt(&mut e, &target.attempt).unwrap();
            assert_eq!(cancelled.get(), Some(&target));
            h.request_stop();
            rx::interrupt(&mut e, &src, "stop-send-1", || {
                d.interrupt(&mut h.session(), "stop-send-1")
                    .map_err(|_| Hold::Unknown)
            })
            .unwrap();
        }
        if fail_op != 0 {
            h.feed(b"{\n");
            assert!(checked(8, d.read(&h.session())).is_err());
            assert!(codex_text::report().ends_with(&format!(" {fail_op}")));
            diagnostic();
            assert!(h.cancel());
            e.stage(&target, Step::Lost).unwrap();
            assert!(observe(&mut e, "send-1").answer().is_none());
            assert_eq!(h.writes().len(), if stop { 9 } else { 8 });
            drop(e);
            dir.close().unwrap();
            continue;
        }
        if burst {
            let delayed = sample(serde_json::json!({"primary":{"usedPercent":1,"resetsAt":1111}}));
            h.feed(format!("{delayed}\n").as_bytes());
            assert_eq!(d.read(&h.session()), Ok(1));
            assert!(!d.done());
            if !stop {
                h.feed(h.fixture(13, 17).as_bytes());
                d.read(&h.session()).unwrap();
            }
        }
        if stop {
            h.feed(h.fixture(13, 15).as_bytes());
            d.read(&h.session()).unwrap();
        }
        assert!(d.done());
        assert_eq!(h.writes().len(), if stop { 9 } else { 8 });
        receive(&mut e, &src, &mut h, &d, false);
        assert!(observe(&mut e, "send-1").answer().is_none());
        if mode == Mode::Trailing {
            h.feed(b"{\n");
        }
        if burst {
            h.feed(format!("{SKILLS}\n").as_bytes());
            if mode == Mode::Golden {
                let count = d.decoded().unwrap().prefix.observations.len();
                assert_eq!(d.read(&h.session()), Ok(1));
                assert_eq!(d.decoded().unwrap().prefix.observations.len(), count);
                receive(&mut e, &src, &mut h, &d, false);
                assert_eq!(h.status().covered, 24);
                assert!(observe(&mut e, "send-1").answer().is_none());
            }
        }
        assert!(h.close());
        if mode == Mode::Trailing {
            assert!(checked(10, d.finish(&h.session())).is_err());
            assert!(observe(&mut e, "send-1").answer().is_none());
            diagnostic();
        } else {
            d.finish(&h.session()).unwrap();
            let tails: &[usize] = match mode {
                Mode::Golden if realistic && split => &[21, 21, 33, 34, 35, 37],
                Mode::Golden if realistic => &[21, 22, 33, 34, 35, 37],
                Mode::Golden => &[10, 10, 15, 16, 17, 18],
                Mode::Interrupted => &[9, 10, 14, 15, 16],
                Mode::Raced => &[9, 10, 14, 17, 15, 16],
                _ => unreachable!(),
            };
            // One setup notice, two before turn reply, one after original
            // frame 12 and one after terminal evidence in the repeated case.
            let tails: Vec<_> = tails
                .iter()
                .map(|&n| {
                    n + shift
                        + usize::from(burst && n > 14)
                        + if accounting {
                            match n {
                                35 => 83,
                                37 => 85,
                                _ => 0,
                            }
                        } else {
                            0
                        }
                })
                .collect();
            let extra = 85 * usize::from(accounting)
                + 19 * usize::from(realistic)
                + shift
                + 2 * usize::from(burst);
            if stop {
                d.assert_trace(&h.session(), &tails);
            } else {
                let p = d.decoded().unwrap().prefix;
                assert_eq!((p.frames.len(), p.observations.len()), (19 + extra, 6));
                assert_eq!(d.usage().len(), if accounting { 2 } else { 1 });
                if accounting {
                    assert_eq!(d.usage()[0].0, 120);
                }
                let (pos, usage) = d.usage().last().unwrap();
                assert_eq!(
                    (*pos, usage.model_context_window),
                    (19 + extra - usize::from(burst), Some(8000))
                );
                assert_eq!((usage.total.total_tokens, usage.last.total_tokens), (18, 9));
            }
            for (i, o) in d.decoded().unwrap().prefix.observations.iter().enumerate() {
                if i == 1 && realistic && split {
                    assert_eq!(o.contributors, [20, 21]);
                } else if i == 1 && !stop && !realistic {
                    assert_eq!(o.contributors, [9 + shift, 10 + shift]);
                } else {
                    assert_eq!(o.contributors, [tails[i]]);
                }
            }
            receive(&mut e, &src, &mut h, &d, true);
            e.stage(&target, Step::Exit).unwrap();
            e.stage(&target, reclaim()).unwrap();
            let turn = observe(&mut e, "send-1");
            assert!(turn.has(Reclaimed));
            assert_eq!(
                turn.answer(),
                match mode {
                    Mode::Golden => Some("Path Path "),
                    Mode::Raced => Some("Path"),
                    _ => None,
                }
            );
            assert_eq!(turn.has(Stopped), mode == Mode::Interrupted);
            assert_eq!(
                h.status().covered,
                match mode {
                    Mode::Golden => 19,
                    Mode::Raced => 17,
                    _ => 16,
                } + extra
            );
            eprintln!(
                "installed {mode:?} split={split} physical={} observations={} reclaimed",
                h.status().covered,
                tails.len()
            );
            diagnostic();
        }
        drop(e);
        for entry in fs::read_dir(dir.path()).unwrap() {
            let data = fs::read(entry.unwrap().path()).unwrap();
            for secret in [
                "\"raw\":",
                "CANARY_",
                "skills/changed",
                "rateLimits",
                "CANARY_BALANCE",
                "installationId",
                "emittedAtMs",
                "codexHome",
            ] {
                assert!(!data.windows(secret.len()).any(|w| w == secret.as_bytes()));
            }
        }
        dir.close().unwrap();
    }
}
