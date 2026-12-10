use std::collections::BTreeSet;

use serde_json::{json, Value};

use super::*;

/// What a mark can expect, read off the slice by the same names.
fn facet(slice: &Slice, name: &str) -> Value {
    match name {
        "run" => slice.run_state().into(),
        "approval" => slice.approval_state().into(),
        "presence" => slice.presence_state().into(),
        "connection" => format!("{:?}", slice.connection).to_lowercase().into(),
        "line_count" => slice.run.lines.len().into(),
        "lines" => slice.run.lines.iter().map(|line| (line.check.clone(), json!(line.result))).collect(),
        "steps" => slice.steps.iter().map(|view| (view.step.step.id.clone(), json!(view.step.status))).collect(),
        "verified" => slice.steps.iter().filter(|view| view.verified).map(|view| view.step.step.id.clone()).collect(),
        "evidence" => evidence(slice).into(),
        other => panic!("no facet {other}"),
    }
}

fn evidence(slice: &Slice) -> &'static str {
    match (&slice.run.status, &slice.run.evidence) {
        (_, Some(_)) => "saved",
        (Some(Run::Finished { .. }), None) => "saving",
        _ => "none",
    }
}

/// Every state the event map draws, by facet.
const DRAWN: [(&str, &[&str]); 5] = [
    ("run", &["queued", "executing", "streaming", "interrupted", "reconnecting", "gap", "unresolved", "complete", "failed", "cancelled"]),
    ("approval", &["requested", "offline", "pressed", "sending", "approved", "stale", "refused"]),
    ("presence", &["none", "idle", "working", "waiting-for-you", "offline"]),
    ("connection", &["connected", "interrupted", "reconnecting", "resumed"]),
    ("evidence", &["saving", "saved"]),
];

#[test]
fn replaying_the_event_script_reaches_every_drawn_state() {
    let marked = replay(SCRIPT).expect("the fixture script plays");
    for mark in &marked {
        let Value::Object(expect) = &mark.expect else { panic!("mark {} expects nothing", mark.name) };
        for (name, wanted) in expect {
            let found = facet(&mark.slice, name);
            match (wanted, &found) {
                // A map or list names only the entries it cares about.
                (Value::Object(wanted), Value::Object(found)) => for (key, value) in wanted {
                    assert_eq!(found.get(key), Some(value), "mark {}: {name}.{key}", mark.name);
                },
                (Value::Array(wanted), Value::Array(found)) => {
                    let text = |values: &Vec<Value>| values.iter().map(Value::to_string).collect::<BTreeSet<_>>();
                    assert_eq!(text(wanted), text(found), "mark {}: {name}", mark.name)
                }
                _ => assert_eq!(&found, wanted, "mark {}: {name}", mark.name),
            }
        }
    }

    for (name, states) in DRAWN {
        let reached: BTreeSet<String> = marked.iter().map(|mark| facet(&mark.slice, name).to_string()).collect();
        for state in states {
            assert!(reached.contains(&json!(state).to_string()), "no mark reaches {name} {state}");
        }
    }
    let statuses: BTreeSet<String> = marked.iter().flat_map(|mark| mark.slice.steps.iter().map(|view| json!(view.step.status).to_string())).collect();
    for status in ["waiting", "queued", "running", "done", "failed", "held"] {
        assert!(statuses.contains(&json!(status).to_string()), "no mark reaches step {status}");
    }
}

#[test]
fn an_event_seen_twice_changes_nothing() {
    let approved = at_mark("approval-approved");
    let replayed = at_mark("approval-replayed");
    assert_eq!(approved.approval, replayed.approval);
    assert_eq!(approved.run, replayed.run);
}

#[test]
fn a_gap_keeps_the_lines_already_read_and_adds_only_what_fleet_still_keeps() {
    let gap = at_mark("gap");
    assert_eq!(gap.run.gap_at, Some(4));
    let seqs: Vec<u64> = gap.run.lines.iter().map(|line| line.seq).collect();
    // seq 6 fell into the gap and is not invented.
    assert_eq!(seqs, [1, 2, 4, 5, 7]);
}

#[test]
fn a_stale_reply_carries_the_current_revision_and_the_decision_already_made() {
    let Some(ApprovalView { state: ApprovalState::Stale { current_revision, prior: Some(prior) }, .. }) = at_mark("approval-stale").approval else {
        panic!("not stale");
    };
    assert_eq!((current_revision, prior.revision, prior.by.id.as_str()), (4, 2, "p_owner"));
}

#[test]
fn a_press_while_offline_does_nothing() {
    let mut slice = at_mark("interrupted");
    assert!(!slice.press_approve());
    assert_eq!(slice.outgoing(), None);
}

#[test]
fn the_inspector_becomes_a_sheet_when_sidebar_content_and_inspector_dont_fit() {
    use shell::{layout_at, Columns, Inspector, Layout, Sidebar};
    let at = |window: f32, sidebar: f32| layout_at(window, sidebar);
    // The 1440 composition with every width the sidebar can take.
    for sidebar in [200., 240., 320.] {
        assert_eq!(at(1440., sidebar), Layout { sidebar: Sidebar::Inline, inspector: Inspector::Beside, columns: Columns::Two });
        assert_eq!(at(1024., sidebar), Layout { sidebar: Sidebar::Inline, inspector: Inspector::Sheet, columns: Columns::Two });
        for narrow in [768., 360.] {
            assert_eq!(at(narrow, sidebar), Layout { sidebar: Sidebar::Overlay, inspector: Inspector::Sheet, columns: Columns::Stacked });
        }
    }
    // The sheet comes in where 500 of content and the 360 inspector no longer fit beside the sidebar: 1100 at 240.
    assert_eq!(at(1100., 240.).inspector, Inspector::Beside);
    assert_eq!(at(1099., 240.).inspector, Inspector::Sheet);
    assert_eq!(at(1100., 320.).inspector, Inspector::Sheet);
    assert_eq!(at(1060., 200.).inspector, Inspector::Beside);
    // Below 1024 the overlay takes no layout width, so only content and inspector count against the window: 860.
    assert_eq!(at(1023., 200.).inspector, Inspector::Beside);
    assert_eq!(at(860., 320.).inspector, Inspector::Beside);
    assert_eq!(at(859., 200.).inspector, Inspector::Sheet);
}

#[test]
fn the_overlay_sidebar_takes_no_width_from_the_inspector() {
    use shell::{layout_at, Columns, Inspector, Layout, Sidebar};
    // At 900 with the 240 saved width, 500 of content and the 360 inspector fit beside each other under the overlay.
    assert_eq!(layout_at(900., 240.), Layout { sidebar: Sidebar::Overlay, inspector: Inspector::Beside, columns: Columns::Stacked });
}

#[test]
fn the_saved_sidebar_width_is_clamped_and_kept() {
    let dir = std::env::temp_dir().join(format!("marlotte-sidebar-{}", std::process::id()));
    fs_reset(&dir);
    assert_eq!(shell::saved_width(&dir), 240., "nothing saved: the default");
    assert_eq!(shell::save_width(&dir, 260.).unwrap(), 260.);
    assert_eq!(shell::saved_width(&dir), 260., "kept across a reload");
    assert_eq!(shell::save_width(&dir, 400.).unwrap(), 320.);
    assert_eq!(shell::saved_width(&dir), 320.);
    assert_eq!(shell::save_width(&dir, 100.).unwrap(), 200.);
    assert_eq!(shell::saved_width(&dir), 200.);
    // A width saved past the limits by an older build, or by hand, reads back clamped.
    std::fs::write(dir.join(shell::PREFERENCE), br#"{"width": 900}"#).unwrap();
    assert_eq!(shell::saved_width(&dir), 320.);
    std::fs::write(dir.join(shell::PREFERENCE), b"not json").unwrap();
    assert_eq!(shell::saved_width(&dir), 240., "a file that doesn't read: the default");
    assert!(!dir.join("sidebar.json.new").exists(), "nothing staged is left behind");
    std::fs::remove_dir_all(&dir).ok();
}

fn fs_reset(dir: &std::path::Path) {
    std::fs::remove_dir_all(dir).ok();
    std::fs::create_dir_all(dir).unwrap();
}
