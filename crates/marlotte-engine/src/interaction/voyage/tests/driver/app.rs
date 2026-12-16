//! One disposable sample per test process. No caller-selected paths, work,
//! principals, grants, effects, worker observations or arbitrary faults.
use super::*;
#[cfg(test)]
use std::io::{self, BufRead, Read, Write};
#[cfg(test)]
use std::path::Path;

#[cfg(test)]
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
enum Input {
    Read {},
    Reopen {},
    Create {},
    Propose {},
    Approve {
        plan: u32,
    },
    Advance {},
    Answer(Answer),
    #[serde(rename = "answerLostAck")]
    AnswerLostAck(Answer),
    Check {},
}

#[cfg(test)]
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Answer {
    ship: String,
    voyage: String,
    plan: u32,
    proposal: u32,
    decision: String,
    attempt: String,
    choice: String,
}

#[cfg(test)]
fn apply(e: &mut Disposable, worker: &mut Worker, input: Input, path: &Path) -> Result<(), Hold> {
    let view = e.voyage_log()?.view()?;
    let lose = matches!(input, Input::AnswerLostAck(_));
    match input {
        Input::Check {} => return journal::check(e, path),
        Input::Read {} | Input::Reopen {} => return Ok(()),
        Input::Create {} => {
            e.record(&Actor::Owner, &create())?;
        }
        Input::Propose {} => {
            e.record(
                &Actor::Planner("first-mate".into()),
                &entry("plan", Action::Propose(plan())),
            )?;
        }
        Input::Approve { plan: revision } => {
            let p = plan();
            if revision != p.revision {
                return Err(Hold::Conflict);
            }
            e.record(&Actor::Owner, &entry("approve", Action::Approve(p)))?;
        }
        Input::Advance {} => {
            let p = view.approved.as_ref().ok_or(Hold::Denied)?;
            grants(e, &view, p)?;
            let current = drive(e, worker)?;
            // Stage exact conditional grants separately. Neither the hold
            // nor an answer alone can create execution authority.
            if let Some(proposed) = &current.proposed {
                grants(e, &current, proposed)?;
            }
        }
        Input::Answer(a) | Input::AnswerLostAck(a) => {
            let Answer {
                ship,
                voyage,
                plan,
                proposal,
                decision,
                attempt,
                choice,
            } = a;
            let d = view.decision.ok_or(Hold::Denied)?;
            if ship != view.ship
                || voyage != view.voyage
                || d.plan != plan
                || d.proposal != proposal
                || d.id != decision
                || d.source.run.attempt != attempt
            {
                return Err(Hold::Conflict);
            }
            let choice = match choice.as_str() {
                "apply" => Choice::Apply,
                "keep" => Choice::Keep,
                _ => return Err(Hold::Invalid),
            };
            journal::submit(e, path, &d, choice, lose)?;
        }
    }
    Ok(())
}

pub(super) fn grants(e: &mut Disposable, view: &View, p: &Plan) -> Result<(), Hold> {
    for step in &p.steps {
        let scope = p.scope(&step.id).ok_or(Hold::Integrity)?;
        if !view.reserved.contains_key(&step.id) && !view.grants.contains(&scope) {
            let id = format!("grant-{}-{}", p.revision, step.id);
            e.record(&Actor::Grantor, &entry(&id, Action::Grant(scope)))?;
        }
    }
    Ok(())
}

#[cfg(test)]
fn response(log: Log, result: Result<(), Hold>) -> Result<serde_json::Value, Hold> {
    let v = log.view()?;
    let phases: BTreeMap<_, _> = v
        .approved
        .iter()
        .flat_map(|p| &p.steps)
        .map(|s| (&s.id, v.phase(&s.id)))
        .collect();
    Ok(
        json!({"ok":result.is_ok(),"error":result.err().map(|err|format!("{err:?}")),
        "head":log.0.len(),"view":v,"phases":phases,"eligible":v.eligible()}),
    )
}

#[cfg(test)]
fn session(
    f: &mut Fixture,
    nonce: &str,
    mut input: impl BufRead,
    mut output: impl Write,
) -> io::Result<()> {
    let path = f.dir.path().join("pending");
    let mut unconfirmed = None;
    let mut worker = Worker::default();
    // libtest writes a partial test name before entering the ignored test.
    writeln!(output)?;
    output.flush()?;
    for request_id in 1..=128 {
        let mut line = Vec::new();
        if input.by_ref().take(2048).read_until(b'\n', &mut line)? == 0 {
            break;
        }
        let truncated = !line.ends_with(b"\n");
        let op = if truncated {
            Err(Hold::Invalid)
        } else {
            serde_json::from_slice::<Input>(&line).map_err(|_| Hold::Invalid)
        };
        if matches!(op, Ok(Input::Reopen {})) {
            worker = Worker::default();
        }
        // Reopen the real SQLite writer under retained custody on every request.
        let reply = f.open().and_then(|mut e| {
            // Never leak a committed successor through read, reopen or a refused
            // mutation while the original acknowledgement is outstanding.
            if let Some(head) = unconfirmed {
                let mut log = e.voyage_log()?;
                let status = match op {
                    Ok(Input::Check {}) => journal::check(&e, &path),
                    Ok(_) => Err(Hold::Unknown),
                    Err(err) => Err(err),
                };
                match status {
                    Ok(()) => {
                        unconfirmed = None;
                    }
                    Err(Hold::Unknown | Hold::Invalid) => log.0.truncate(head),
                    Err(err) => return Err(err),
                }
                return response(log, status);
            }
            let prior = e.voyage_log()?;
            let answering = matches!(op, Ok(Input::Answer(_) | Input::AnswerLostAck(_)));
            let result = op.and_then(|op| apply(&mut e, &mut worker, op, &path));
            if answering && result == Err(Hold::Unknown) {
                unconfirmed = Some(prior.0.len());
                return response(prior, result);
            }
            response(e.voyage_log()?, result)
        });
        let held = reply.is_err();
        let mut body=reply.unwrap_or_else(|err|json!({"ok":false,"error":format!("{err:?}"),"head":null,"view":null,"phases":{},"eligible":[]}));
        body["protocol"] = json!(1);
        body["nonce"] = json!(nonce);
        body["requestId"] = json!(request_id);
        writeln!(output, "VOYAGE_APP {body}")?;
        output.flush()?;
        if truncated || held {
            break;
        }
    }
    Ok(())
}

#[test]
#[ignore = "explicit interactive offline fixture only"]
fn interactive() {
    let Ok(nonce) = std::env::var("VOYAGE_APP_NONCE") else {
        return;
    };
    if nonce.len() != 32
        || !nonce
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return;
    }
    session(
        &mut Fixture::new(),
        &nonce,
        io::stdin().lock(),
        io::stdout().lock(),
    )
    .unwrap();
}

#[test]
fn invalid_input_and_oversize_never_create() {
    let mut bytes=b"{\"op\":\"create\",\"goal\":\"foreign\"}\n{\"op\":\"execute\"}\n{\"op\":\"create\",\"op\":\"create\"}\n".to_vec();
    bytes.extend([b' '; 2048]);
    bytes.extend(b"{\"op\":\"create\"}\n");
    let mut output = Vec::new();
    let mut f = Fixture::new();
    session(
        &mut f,
        "00000000000000000000000000000000",
        bytes.as_slice(),
        &mut output,
    )
    .unwrap();
    let lines = String::from_utf8(output).unwrap();
    assert_eq!(lines.matches("VOYAGE_APP ").count(), 4);
    assert_eq!(lines.matches("\"ok\":false").count(), 4);
    assert!(f.open().unwrap().voyage_log().unwrap().0.is_empty());
}

#[test]
fn only_receipt_lookup_resolves_lost_answer() {
    for choice in ["apply", "keep"] {
        let mut f = Fixture::new();
        let mut input = Vec::new();
        for op in [
            json!({"op":"create"}),
            json!({"op":"propose"}),
            json!({"op":"approve","plan":7}),
            json!({"op":"advance"}),
        ] {
            writeln!(input, "{op}").unwrap();
        }
        let lost = json!({"op":"answerLostAck","ship":"sample","voyage":"design","plan":7,"proposal":8,"decision":"source","attempt":"offline-8","choice":choice});
        for op in [
            lost.clone(),
            json!({"op":"read"}),
            json!({"op":"reopen"}),
            lost,
            json!({"op":"advance"}),
            json!({"op":"check"}),
            json!({"op":"check"}),
            json!({"op":"advance"}),
            json!({"op":"check"}),
        ] {
            writeln!(input, "{op}").unwrap();
        }
        let nonce = "0123456789abcdef0123456789abcdef";
        let mut out = Vec::new();
        session(&mut f, nonce, input.as_slice(), &mut out).unwrap();
        let lines = String::from_utf8(out).unwrap();
        let rows: Vec<serde_json::Value> = lines
            .lines()
            .filter_map(|l| l.strip_prefix("VOYAGE_APP "))
            .map(|s| serde_json::from_str(s).unwrap())
            .collect();
        assert_eq!(rows.len(), 13);
        for (i, row) in rows.iter().enumerate() {
            assert_eq!(row["nonce"], nonce);
            assert_eq!(row["protocol"], 1);
            assert_eq!(row["requestId"], i + 1);
        }
        for row in &rows[4..9] {
            assert_eq!(row["error"], "Unknown");
            assert_eq!(row["ok"], false);
            for field in ["head", "view", "phases", "eligible"] {
                assert_eq!(row[field], rows[3][field]);
            }
        }
        for row in &rows[9..11] {
            assert_eq!(row["head"], 17);
            assert_eq!(row["eligible"], json!(["labels"]));
            assert_eq!(
                row["view"]["approved"]["revision"],
                if choice == "apply" { 8 } else { 7 }
            );
            assert_eq!(row["phases"]["labels"], "eligible");
        }
        assert_eq!(rows[11]["view"], rows[12]["view"]);
        assert_eq!(rows[12]["head"], 23);
        let path = f.dir.path().join("pending");
        let e = f.open().unwrap();
        let log = e.voyage_log().unwrap();
        assert_eq!(
            log.0
                .iter()
                .filter(|op| matches!(op.action, Action::Answer(..)))
                .count(),
            1
        );
        let before = read(&e.db).unwrap();
        journal::check(&e, &path).unwrap();
        assert_eq!(read(&e.db).unwrap(), before);
    }
}
