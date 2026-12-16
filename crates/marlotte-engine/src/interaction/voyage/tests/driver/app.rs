//! One disposable sample per test process. No caller-selected paths, work,
//! principals, grants, effects, worker observations or fault injection.
use super::*;
use std::io::{self, BufRead, Read, Write};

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
    Answer {
        ship: String,
        voyage: String,
        plan: u32,
        proposal: u32,
        decision: String,
        attempt: String,
        choice: String,
    },
}

fn apply(e: &mut Disposable, worker: &mut Worker, input: Input) -> Result<(), Hold> {
    let view = e.voyage_log()?.view()?;
    match input {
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
        Input::Answer {
            ship,
            voyage,
            plan,
            proposal,
            decision,
            attempt,
            choice,
        } => {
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
            e.record(&Actor::Owner, &answer(&d, choice))?;
        }
    }
    Ok(())
}

fn grants(e: &mut Disposable, view: &View, p: &Plan) -> Result<(), Hold> {
    for step in &p.steps {
        let scope = p.scope(&step.id).ok_or(Hold::Integrity)?;
        if !view.reserved.contains_key(&step.id) && !view.grants.contains(&scope) {
            let id = format!("grant-{}-{}", p.revision, step.id);
            e.record(&Actor::Grantor, &entry(&id, Action::Grant(scope)))?;
        }
    }
    Ok(())
}

fn response(e: &Disposable, result: Result<(), Hold>) -> Result<serde_json::Value, Hold> {
    let log = e.voyage_log()?;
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

fn session(f: &mut Fixture, mut input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    let mut worker = Worker::default();
    // libtest writes a partial test name before entering the ignored test.
    writeln!(output)?;
    output.flush()?;
    for _ in 0..128 {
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
            let result = op.and_then(|op| apply(&mut e, &mut worker, op));
            response(&e, result)
        });
        let held = reply.is_err();
        let body=reply.unwrap_or_else(|err|json!({"ok":false,"error":format!("{err:?}"),"head":null,"view":null,"phases":{},"eligible":[]}));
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
    session(&mut Fixture::new(), io::stdin().lock(), io::stdout().lock()).unwrap();
}

#[test]
fn invalid_input_and_oversize_never_create() {
    let mut bytes=b"{\"op\":\"create\",\"goal\":\"foreign\"}\n{\"op\":\"execute\"}\n{\"op\":\"create\",\"op\":\"create\"}\n".to_vec();
    bytes.extend([b' '; 2048]);
    bytes.extend(b"{\"op\":\"create\"}\n");
    let mut output = Vec::new();
    let mut f = Fixture::new();
    session(&mut f, bytes.as_slice(), &mut output).unwrap();
    let lines = String::from_utf8(output).unwrap();
    assert_eq!(lines.matches("VOYAGE_APP ").count(), 4);
    assert_eq!(lines.matches("\"ok\":false").count(), 4);
    assert!(f.open().unwrap().voyage_log().unwrap().0.is_empty());
}
