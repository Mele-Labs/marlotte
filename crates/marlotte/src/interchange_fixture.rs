//! End-to-end proof for the spec-backed Voyage row.

use std::io::Write;
use std::process::{Command, Stdio};

use gpui::{prelude::*, Context, Entity, Role, TestAppContext, Window};
use serde_json::Value;

use crate::labels::{label_root, LabelBook};
use crate::theme::{self, tests::scratch, PackRef, Picks, Selection, FIELDNOTES, MIDNIGHT};
use crate::theme_proof::{install_test_patterns, CREW_A};
use crate::voyage_row_fixture::{load_fonts, VoyageRow, EDITED};

const ACTION: &str = "voyage-row.action";

struct Root(Entity<VoyageRow>);

impl Render for Root {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        label_root(self.0.clone())
    }
}

fn exchange() -> Command {
    let mut command = Command::new("python3");
    command.arg(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/design/fixtures/voyage-row/exchange.py"
    ));
    command
}

fn check(spec: &Value) -> (bool, Value) {
    // A file of its own for each check, as the tests that check run at once in one process.
    static CHECKS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let n = CHECKS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("marlotte-check-{}-{n}.json", std::process::id()));
    std::fs::write(&path, serde_json::to_vec(spec).unwrap()).unwrap();
    let output = Command::new("python3")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/interchange/check.py"))
        .arg(&path).args(["--operation", "voyage.review"]).output().unwrap();
    std::fs::remove_file(path).unwrap();
    (output.status.success(), serde_json::from_slice(&output.stdout).expect("check.py reports JSON"))
}

#[test]
fn interchange_checker_takes_registry_tokens_and_semantic_media() {
    let mut spec: Value = serde_json::from_str(EDITED).unwrap();
    let (passed, report) = check(&spec);
    assert!(passed, "{report}");
    spec["parts"]["voyage-row.label"]["media"] = serde_json::json!({"crew": "first-mate.working"});
    spec["fields"] = serde_json::json!({"empty": {"media": {"illustration": "workspace.empty"}}});
    assert!(check(&spec).0);
    spec["fields"]["empty"]["media"] = serde_json::json!({"illustration": "art/empty.png"});
    let (passed, report) = check(&spec);
    assert!(!passed);
    assert_eq!(report["issues"][0], "fields.empty: media reference 'art/empty.png' is a path or URL, not a semantic slot");
    spec["tokens"]["background"] = "maritime-deck".into();
    assert!(check(&spec).1["issues"].as_array().unwrap().contains(&"tokens.background: unregistered token 'maritime-deck'".into()));
}

/// A block's `source` is its URI and an optional named update rule, checked like any other version 1 field.
#[test]
fn interchange_checker_takes_a_block_source_with_a_named_update_rule() {
    let mut spec: Value = serde_json::from_str(EDITED).unwrap();
    spec["source"] = serde_json::json!({"uri": "voyage://v-04/plan", "updates": "on-sitting-completion"});
    let (passed, report) = check(&spec);
    assert!(passed, "{report}");
    spec["source"] = serde_json::json!({"uri": "voyage://v-04/plan"});
    assert!(check(&spec).0, "updates is optional");
    let refused = |source: Value| {
        let mut spec = spec.clone();
        spec["source"] = source;
        let (passed, report) = check(&spec);
        assert!(!passed);
        report["issues"][0].as_str().unwrap().to_owned()
    };
    assert_eq!(refused(serde_json::json!({"uri": "voyage://v-04/plan", "updates": "hourly"})), "source.updates: unknown rule 'hourly'");
    assert_eq!(refused(serde_json::json!({"uri": ""})), "source.uri: nonempty string required");
    assert_eq!(refused("voyage://v-04/plan".into()), "source: expected an object with uri and an optional updates");
    assert_eq!(refused(serde_json::json!({"uri": "voyage://v-04/plan", "pack": "midnight"})), "source: expected an object with uri and an optional updates");
}

#[gpui::test]
fn voyage_row_interchange_round_trip(cx: &mut TestAppContext) {
    let input = exchange().output().unwrap();
    assert!(input.status.success(), "{}", String::from_utf8_lossy(&input.stderr));
    let spec: Value = serde_json::from_slice(&input.stdout).expect("the Voyage row fixture is JSON");
    assert_eq!(spec, serde_json::from_str::<Value>(EDITED).expect("the embedded Voyage row fixture is JSON"));
    assert_eq!(spec["spec_version"], 1);
    assert_eq!(spec["parts"][ACTION]["keys"][0], "Enter");
    assert_eq!(
        spec["slots"]["trailing"]["children"][0],
        spec["parts"][ACTION]["instance_id"]
    );

    let dir = scratch("interchange");
    cx.update(|cx| {
        gpui_component::init(cx);
        load_fonts(cx).unwrap();
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install_test_patterns(cx).unwrap();
    });
    let row = cx.new(|cx| VoyageRow::new(spec, cx));
    let native = row.clone();
    let (_, cx) = cx.add_window_view(move |_, _| Root(native));
    cx.run_until_parked();
    cx.update(|window, cx| {
        cx.global::<LabelBook>()
            .find(window.window_handle().window_id(), Role::Button, "Review Voyage")
            .expect("the edited action is drawn");
        row.read(cx).focus.clone().focus(window, cx);
    });
    cx.simulate_keystrokes("enter");
    cx.run_until_parked();
    let exported = cx.update(|_, cx| {
        let rendered = row.read(cx);
        assert_eq!(rendered.invoked.as_deref(), Some("voyage.review"));
        serde_json::to_vec(&rendered.spec).unwrap()
    });

    // Switch appearance and crew under the drawn row: the spec names roles, so its export does not move.
    cx.update(|_, cx| {
        assert_eq!(theme::current(cx).appearance.manifest.id, MIDNIGHT);
        let selection = Selection {
            explicit: Picks { appearance: Some(PackRef::new(FIELDNOTES, theme::BUILT_IN_VERSION)), crew: Some(PackRef::new(CREW_A, "1.0.0")), illustration: theme::IllustrationPick::Follow },
            ..Default::default()
        };
        assert_eq!(theme::select(selection, cx), Ok(2));
    });
    cx.run_until_parked();
    let switched = cx.update(|window, cx| {
        cx.global::<LabelBook>()
            .find(window.window_handle().window_id(), Role::Button, "Review Voyage")
            .expect("the action is drawn after the switch");
        serde_json::to_vec(&row.read(cx).spec).unwrap()
    });
    assert_eq!(switched, exported);
    std::fs::remove_dir_all(dir).unwrap();

    let mut verification = exchange().arg("verify").stdin(Stdio::piped()).spawn().unwrap();
    verification.stdin.take().unwrap().write_all(&exported).unwrap();
    assert!(verification.wait().unwrap().success());
}
