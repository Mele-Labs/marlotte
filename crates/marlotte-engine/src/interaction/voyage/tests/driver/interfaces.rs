//! One disposable Engine. Only the trusted pipe host selects the principal.
//! The planner can propose and wake. Nothing on this path calls Advance.
use super::*;
#[path = "orchestration.rs"]
mod orchestration;
use marlotte_engine_api::Call;
use serde_json::Value;
use std::{
    io::{self, BufRead, Read as _, Write},
    path::Path,
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Op {
    Catalogue,
    Read,
    Work,
    Evidence,
    Receipt,
    Create,
    Propose,
    Approve,
    Grant,
    Run,
    Answer,
}
use Op::*;
const OPS: &[(Op, &str, &str)] = &[
    (
        Catalogue,
        "catalogue.list",
        "List visible offline operations",
    ),
    (Read, "voyage.read", "Read the shared Voyage and plan"),
    (Work, "voyage.work", "Inspect scoped work and eligibility"),
    (
        Evidence,
        "voyage.evidence",
        "Read observed fixture findings",
    ),
    (
        Receipt,
        "voyage.receipt",
        "Look up this principal's original command by ID",
    ),
    (Create, "voyage.create", "Start the sample Voyage"),
    (
        Propose,
        "voyage.propose",
        "Propose the fixed First mate plan",
    ),
    (Approve, "voyage.approve", "Approve the exact proposal"),
    (
        Grant,
        "voyage.grant",
        "Grant the remaining approved fixture checks",
    ),
    (
        Run,
        "voyage.run",
        "Reassess only already granted offline work",
    ),
    (Answer, "voyage.answer", "Resolve the exact held decision"),
];
impl Op {
    fn owner(self) -> bool {
        matches!(self, Create | Approve | Grant | Answer)
    }
    fn writes(self) -> bool {
        self.owner() || matches!(self, Propose | Run)
    }
    fn schema(self) -> Value {
        let mut p = json!({});
        if self.writes() || self == Receipt {
            p = json!({"id":{"type":"string","pattern":"^[a-zA-Z0-9_-]{1,64}$"},"ship":{"type":"string","const":"sample"},"voyage":{"type":"string","const":"design"}});
        }
        if self.writes() {
            p["head"] = json!({"type":"integer","minimum":0,"maximum":128});
        }
        if matches!(self, Approve | Answer) {
            p["plan"] = json!({"type":"integer","minimum":1,"maximum":4294967295u32});
        }
        if self == Answer {
            p["proposal"] = p["plan"].clone();
            p["decision"] = p["id"].clone();
            p["attempt"] = p["id"].clone();
            p["choice"] = json!({"type":"string","enum":["keep","apply"]});
        }
        let required: Vec<_> = p.as_object().unwrap().keys().collect();
        json!({"type":"object","properties":p,"required":required,"additionalProperties":false})
    }
    fn valid(self, input: &Value) -> bool {
        let schema = self.schema();
        let fields = schema["properties"].as_object().unwrap();
        input.as_object().is_some_and(|m| {
            m.len() == fields.len()
                && fields.iter().all(|(k, s)| {
                    let v = &input[k];
                    match k.as_str() {
                        "plan" | "proposal" | "head" => v.as_u64().is_some_and(|n| {
                            n >= s["minimum"].as_u64().unwrap()
                                && n <= s["maximum"].as_u64().unwrap()
                        }),
                        "choice" => matches!(v.as_str(), Some("apply" | "keep")),
                        "ship" | "voyage" => v == &s["const"],
                        _ => v.as_str().is_some_and(key),
                    }
                })
        })
    }
}
fn catalogue(owner: bool) -> Value {
    let ops: Vec<_> = OPS
        .iter()
        .filter(|(op, ..)| owner || !op.owner())
        .map(|(op, name, desc)| {
            json!({
            "name":name,"description":desc,"version":1,"mutating":op.writes(),
            "permission":if op.owner(){"owner"}else if op.writes(){"planner"}else{"read"},
            "inputSchema":op.schema(),"outputSchema":{"type":"object","required":["head"]}
            })
        })
        .collect();
    json!({"operations":ops})
}
fn projection(log: &Log, op: Op) -> Result<Value, Hold> {
    let v = log.view()?;
    let phases: BTreeMap<_, _> = v
        .approved
        .iter()
        .flat_map(|p| &p.steps)
        .map(|s| (&s.id, v.phase(&s.id)))
        .collect();
    let mut out = json!({"head":log.0.len(),"ship":"sample","voyage":"design","eligible":v.eligible(),"phases":phases});
    match op {
        Evidence => out["evidence"] = json!(v.finished),
        Work => {
            out["work"] = json!({"approved":v.approved,"decision":v.decision,"answer":v.answer,"reserved":v.reserved,"started":v.started})
        }
        _ => {
            out["view"] = json!(v);
            out["view"].as_object_mut().unwrap().remove("grants");
        }
    }
    Ok(out)
}
fn execute(
    e: &mut Disposable,
    path: &Path,
    op: Op,
    i: &Value,
    v: &View,
    worker: &mut Worker,
) -> Result<(), Hold> {
    match op {
        Create if v.ship.is_empty() => {
            e.record(&Actor::Owner, &create())?;
        }
        Propose if !v.ship.is_empty() && v.proposed.is_none() && v.approved.is_none() => {
            e.record(
                &Actor::Planner("first-mate".into()),
                &entry("plan", Action::Propose(plan())),
            )?;
        }
        Approve
            if v.proposed == Some(plan())
                && v.approved.is_none()
                && i["plan"] == plan().revision =>
        {
            e.record(&Actor::Owner, &entry("approve", Action::Approve(plan())))?;
        }
        Grant => {
            let p = v.approved.as_ref().ok_or(Hold::Denied)?;
            app::grants(e, v, p)?;
        }
        Run if v.approved.is_some() => {
            drive(e, worker)?;
        }
        Answer if v.answer.is_none() => {
            let d = v.decision.as_ref().ok_or(Hold::Denied)?;
            if i["plan"] != d.plan
                || i["proposal"] != d.proposal
                || i["decision"] != d.id
                || i["attempt"] != d.source.run.attempt
            {
                return Err(Hold::Conflict);
            }
            journal::submit(
                e,
                path,
                d,
                if i["choice"] == "apply" {
                    Choice::Apply
                } else {
                    Choice::Keep
                },
                false,
            )?;
        }
        _ => return Err(Hold::Denied),
    }
    Ok(())
}
fn error(code: &str) -> Value {
    json!({"ok":false,"error":{"code":code}})
}
fn ok(result: Value) -> Value {
    json!({"ok":true,"result":result})
}
fn original(mut log: Log, c: &Command, engine: &str) -> Result<Value, Hold> {
    let Some(end) = c.end else {
        return Ok(error("unknown"));
    };
    if end > log.0.len() {
        return Err(Hold::Integrity);
    }
    log.0.truncate(end);
    let mut receipt = json!({"id":c.call.idempotency_key,"op":c.call.op,"v":1,"head":end,"input":c.call.input,
 "principal":c.principal});
    if engine != "fixture" {
        receipt["session"] = json!(engine);
    }
    if let Some(code) = &c.error {
        return Ok(json!({"ok":false,"error":{"code":code,"receipt":receipt}}));
    }
    let mut result = projection(&log, Read)?;
    result["receipt"] = receipt;
    Ok(ok(result))
}

fn dispatch(
    e: &mut Disposable,
    path: &Path,
    principal: Principal,
    call: Call,
    worker: &mut Worker,
) -> Result<Value, Hold> {
    let Some(&(op, ..)) = OPS.iter().find(|(_, name, _)| *name == call.op) else {
        return Ok(error("unknown_op"));
    };
    let owner = principal == Principal::Owner;
    if !owner && op.owner() {
        return Ok(error("forbidden"));
    }
    let i = &call.input;
    if call.v != Some(1)
        || !op.valid(i)
        || call.idempotency_key.as_deref() != if op.writes() { i["id"].as_str() } else { None }
    {
        return Ok(error("bad_input"));
    }
    let log = e.voyage_log()?;
    if op == Catalogue {
        let mut data = catalogue(owner);
        data["head"] = json!(log.0.len());
        return Ok(ok(data));
    }
    if !op.writes() && op != Receipt {
        return Ok(ok(projection(&log, op)?));
    }
    if !e.evidence.submit || !e.evidence.host_owned || !e.evidence.reservation_intact {
        return Ok(error("forbidden"));
    }
    let mut state = e.state()?;
    if let Some(c) = state
        .commands
        .iter()
        .find(|c| c.principal == principal && c.call.input["id"] == i["id"])
    {
        if op != Receipt && c.call != call {
            return Ok(error("conflict"));
        }
        return original(log, c, &e.origin.engine);
    }
    if op == Receipt {
        return Ok(error("unknown"));
    }
    if state.commands.iter().any(|c| c.end.is_none()) {
        return Ok(error("unknown"));
    }
    if state
        .commands
        .iter()
        .filter(|c| c.principal == principal)
        .count()
        >= 64
    {
        return Ok(error("limit"));
    }
    let view = log.view()?;
    let id = i["id"].as_str().unwrap();
    let stale = i["head"] != log.0.len();
    let mut cmd = Command {
        principal,
        call: call.clone(),
        end: None,
        error: None,
    };
    state.commands.push(cmd.clone());
    e.commit(state, &call.op, id, "pending", false)?;
    if stale {
        cmd.error = Some("stale_revision".into())
    } else if let Err(h) = execute(e, path, op, i, &view, worker) {
        // Never finalize an uncertain partial evaluation as a rejection.
        if !matches!(h, Hold::Denied | Hold::Conflict | Hold::Invalid)
            || e.voyage_log()?.0.len() != log.0.len()
        {
            return Err(h);
        }
        cmd.error = Some("refused".into());
    }
    let log = e.voyage_log()?;
    cmd.end = Some(log.0.len());
    let mut state = e.state()?;
    *state.commands.last_mut().ok_or(Hold::Integrity)? = cmd.clone();
    e.commit(
        state,
        &call.op,
        id,
        cmd.error.as_deref().unwrap_or("accepted"),
        false,
    )?;
    original(log, &cmd, &e.origin.engine)
}
#[test]
#[ignore = "private pipe host only"]
fn session() {
    let mut f = Fixture::new();
    let dir = f.dir.path().to_owned();
    pipe(&mut f, &dir, "fixture", false).unwrap();
}

// The independent host verifies its last closing witness before launch.
// The Engine must separately match the retained seal and journal.
#[cfg(d22_desktop)]
#[test]
#[ignore = "private companion pipe only"]
fn companion() {
    serve_offline().unwrap();
}

/// Private, inherited pipe only. The launcher owns the session lock, tickets
/// and independent closing witness. It passes no user-selected storage path.
#[cfg(d22_desktop)]
pub(in crate::interaction) fn serve_offline() -> Result<(), Hold> {
    let dir = std::env::current_dir().map_err(|_| Hold::Storage)?;
    let mut f = Fixture::new();
    if std::env::var("VOYAGE_MODE").as_deref() == Ok("session") {
        pipe(&mut f, &dir, "fixture", false)?;
        return Ok(());
    }
    let session = std::env::var("VOYAGE_SESSION").map_err(|_| Hold::Denied)?;
    if session.len() != 32 || !session.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(Hold::Denied);
    }
    let fresh = match std::env::var("VOYAGE_MODE").as_deref() {
        Ok("create") => true,
        Ok("resume") => false,
        _ => return Err(Hold::Denied),
    };
    let assignments = match std::env::var("VOYAGE_ASSIGN") {
        Ok(s) if s == "1" => true,
        Err(std::env::VarError::NotPresent) => false,
        _ => return Err(Hold::Denied),
    };
    f.custody = SyntheticCustody::desktop(&dir, fresh)?;
    pipe(&mut f, &dir, &session, assignments)
}
fn settled(e: &Disposable, path: &Path, assignments: bool) -> Result<(), Hold> {
    if assignments {
        return orchestration::settled(e);
    }
    let s = e.state()?;
    let log = e.voyage_log()?;
    let v = log.view()?;
    if s.commands
        .iter()
        .any(|c| c.end.is_none_or(|n| n > log.0.len()))
        || s.head != log.0.len() as u64
        || v.reserved.len() != v.finished.len()
        || path.try_exists().map_err(|_| Hold::Storage)? != v.answer.is_some()
    {
        return Err(Hold::Unknown);
    }
    if v.answer.is_some() {
        journal::check(e, path)?;
    }
    Ok(())
}
fn pipe(f: &mut Fixture, dir: &Path, engine: &str, assignments: bool) -> Result<(), Hold> {
    let joined = engine != "fixture";
    let path = dir.join("pending");
    let mut worker = Worker::default();
    settled(&f.open_at(dir, engine)?, &path, assignments)?;
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    writeln!(output, "\nVOYAGE_RPC ready").unwrap();
    output.flush().unwrap();
    loop {
        let mut line = String::new();
        if input.by_ref().take(8193).read_line(&mut line).unwrap() == 0 {
            if joined {
                // A disconnected host cannot confirm reclamation. Preserve
                // the original hold and never synthesize a closing witness.
                let disposition = f
                    .open_at(dir, engine)
                    .and_then(|e| settled(&e, &path, assignments));
                let _ = match disposition {
                    Ok(()) => writeln!(output, "VOYAGE_RPC closed"),
                    Err(hold) => writeln!(output, "VOYAGE_RPC held {hold:?}"),
                }
                .and_then(|_| output.flush());
            }
            break;
        }
        if line.len() > 8192 || !line.ends_with('\n') {
            break;
        }
        let Some((role, data)) = line.split_once(' ') else {
            break;
        };
        let principal = match role {
            "O" => Principal::Owner,
            "A" if !joined => Principal::FirstMate,
            "M" if joined => Principal::PlannerMcp,
            "C" if joined => Principal::PlannerCli,
            _ => break,
        };
        let reply = match serde_json::from_str::<Call>(data) {
            Ok(call) => f.open_at(dir, engine).and_then(|mut e| {
                if assignments {
                    orchestration::dispatch(&mut e, principal, call)
                } else {
                    dispatch(&mut e, &path, principal, call, &mut worker)
                }
            }),
            Err(_) => Ok(error("bad_input")),
        };
        let held = reply.is_err();
        writeln!(
            output,
            "VOYAGE_RPC {}",
            reply.unwrap_or_else(|_| error("unknown"))
        )
        .unwrap();
        output.flush().unwrap();
        if held {
            break;
        }
    }
    Ok(())
}

#[cfg(test)]
fn wake(head: usize, id: &str) -> Call {
    Call {
        op: "voyage.run".into(),
        v: Some(1),
        input: json!({"ship":"sample","voyage":"design","head":head,"id":id}),
        idempotency_key: Some(id.into()),
    }
}

#[cfg(test)]
fn granted(f: &mut Fixture) {
    let mut e = f.open().unwrap();
    e.record(&Actor::Owner, &create()).unwrap();
    e.record(
        &Actor::Planner("first-mate".into()),
        &entry("plan", Action::Propose(plan())),
    )
    .unwrap();
    e.record(&Actor::Owner, &entry("approve", Action::Approve(plan())))
        .unwrap();
    let v = e.voyage_log().unwrap().view().unwrap();
    app::grants(&mut e, &v, &plan()).unwrap();
}

#[test]
fn partial_evaluation_fences_fresh_and_replayed_requests() {
    let mut f = Fixture::new();
    granted(&mut f);
    let path = f.dir.path().join("pending");
    let mut worker = Worker {
        lose: Some(Lose::Start),
        ..Worker::default()
    };
    let first = wake(7, "one");
    assert_eq!(
        dispatch(
            &mut f.open().unwrap(),
            &path,
            Principal::FirstMate,
            first.clone(),
            &mut worker
        ),
        Err(Hold::Unknown)
    );
    assert_eq!(worker.calls.len(), 1);
    let mut fresh = Worker::default();
    let mut e = f.open().unwrap();
    for call in [first, wake(9, "two")] {
        assert_eq!(
            dispatch(&mut e, &path, Principal::FirstMate, call, &mut fresh).unwrap(),
            error("unknown")
        );
    }
    let log = e.voyage_log().unwrap();
    assert_eq!(log.0.len(), 9);
    assert!(log.view().unwrap().finished.is_empty());
    assert!(fresh.calls.is_empty());
}

#[test]
fn revoked_grant_and_missing_custody_are_not_authority() {
    let mut f = Fixture::new();
    granted(&mut f);
    let path = f.dir.path().join("pending");
    let mut worker = Worker::default();
    {
        let mut e = f.open().unwrap();
        e.record(
            &Actor::Grantor,
            &entry("withdraw", Action::Revoke(plan().scope("finding").unwrap())),
        )
        .unwrap();
        let first = wake(8, "idle");
        let mut unsupported = first.clone();
        unsupported.v = Some(2);
        assert_eq!(
            dispatch(
                &mut e,
                &path,
                Principal::FirstMate,
                unsupported,
                &mut worker
            )
            .unwrap(),
            error("bad_input")
        );
        let reply = dispatch(
            &mut e,
            &path,
            Principal::FirstMate,
            first.clone(),
            &mut worker,
        )
        .unwrap();
        assert_eq!(reply["result"]["head"], 8);
        assert!(worker.calls.is_empty());
        e.evidence.submit = false;
        assert_eq!(
            dispatch(&mut e, &path, Principal::FirstMate, first, &mut worker).unwrap(),
            error("forbidden")
        );
    }
    f.custody = SyntheticCustody::default();
    assert!(f.open().is_err());
}
