use gpui::TestAppContext;
use serde_json::{json, Value};

use super::*;
use crate::plugin_proof::{install, FLEET, FLEET_MANIFEST, STITCH};

/// Fleet's manifest under another plugin ID, changed by `change`.
fn variant(change: impl FnOnce(&mut Value)) -> Manifest {
    let mut json: Value = serde_json::from_str(FLEET_MANIFEST).unwrap();
    json["id"] = "variant.plugin".into();
    json["kinds"][0]["id"] = "variant-kind".into();
    change(&mut json);
    manifest(&json.to_string()).unwrap()
}

fn refused(change: impl FnOnce(&mut Value), cx: &mut TestAppContext) -> Refusal {
    cx.update(|cx| register(Plugin { manifest: variant(change), view: None }, cx)).unwrap_err()
}

#[gpui::test]
fn the_proofs_plugins_register_enabled_and_their_kinds_are_found(cx: &mut TestAppContext) {
    cx.update(|cx| {
        install(cx).unwrap();
        let plugins = cx.global::<Plugins>();
        assert_eq!((plugins.status(FLEET), plugins.status(STITCH)), (Some(&Status::Enabled), Some(&Status::Enabled)));
        let audit = plugins.find("contrast-audit").unwrap();
        assert_eq!((audit.plugin.id.as_str(), audit.view.is_some()), (STITCH, true));
        assert_eq!(audit.kind.custom_view.as_ref().unwrap().label, "Contrast matrix");
        assert!(plugins.find("check-run").unwrap().view.is_none(), "check-run is drawn by the host alone");
        assert!(plugins.find("nobody.kind").is_none());
        // Option-drag makes a second view only of a kind that declares it can have one.
        assert!(plugins.find("check-run").unwrap().kind.multi_view);
        assert!(!audit.kind.multi_view, "a kind that says nothing has one view");
    });
}

#[gpui::test]
fn a_kind_that_draws_off_the_registry_or_outside_legal_sizes_is_refused(cx: &mut TestAppContext) {
    cx.update(|cx| install(cx).unwrap());
    let kind = || "variant-kind".to_owned();

    assert_eq!(
        refused(|json| json["kinds"][0]["draw"][1]["color"] = "#2E8B57".into(), cx),
        Refusal::UnregisteredToken { kind: kind(), token: "#2E8B57".into() },
    );
    assert_eq!(
        refused(|json| json["kinds"][0]["draw"][1]["color"] = "radius-sm".into(), cx),
        Refusal::UnregisteredToken { kind: kind(), token: "radius-sm".into() },
        "a registered role that is not a colour",
    );
    assert_eq!(
        refused(|json| json["kinds"][0]["draw"][1]["text"] = "headline-xl".into(), cx),
        Refusal::UnknownTextStep { kind: kind(), step: "headline-xl".into() },
    );
    // A chip draws its words in its tone's ink pair, so a tone with no pair cannot be read on.
    assert_eq!(
        refused(|json| json["kinds"][0]["draw"][0]["tones"]["passed"] = "divider".into(), cx),
        Refusal::UnregisteredToken { kind: kind(), token: "on-divider".into() },
    );
    assert_eq!(refused(|json| json["kinds"][0]["size"]["min"] = (MIN_HEIGHT - 1.).into(), cx), Refusal::BadSize(kind()));
    assert_eq!(refused(|json| json["kinds"][0]["size"]["default"] = 500.into(), cx), Refusal::BadSize(kind()));
    assert_eq!(
        refused(|json| json["kinds"][0]["custom_view"] = json!({ "part": "variant.view", "label": "View" }), cx),
        Refusal::CustomView(kind()),
        "a custom view the plugin cannot make",
    );
    assert_eq!(refused(|json| json["kinds"][0]["id"] = "contrast-audit".into(), cx), Refusal::DuplicateKind("contrast-audit".into()));
    assert_eq!(refused(|json| json["id"] = FLEET.into(), cx), Refusal::DuplicatePlugin(FLEET.into()));
    assert!(matches!(manifest("{\"id\": 3}"), Err(Refusal::Unreadable(_))));

    // A disabled-surface tone reads in disabled-ink, its registered pair.
    cx.update(|cx| {
        let manifest = variant(|json| json["kinds"][0]["draw"][0]["tones"]["passed"] = "disabled-surface".into());
        register(Plugin { manifest, view: None }, cx).unwrap();
        assert!(cx.global::<Plugins>().find("variant-kind").is_some());
    });
}

#[gpui::test]
fn turning_off_and_failing_change_only_the_plugins_status(cx: &mut TestAppContext) {
    cx.update(|cx| {
        install(cx).unwrap();
        set_enabled(STITCH, false, cx);
        assert_eq!(cx.global::<Plugins>().status(STITCH), Some(&Status::Disabled));
        fail(STITCH, "Worker exited", cx);
        assert_eq!(cx.global::<Plugins>().status(STITCH), Some(&Status::Failed("Worker exited".into())));
        set_enabled(STITCH, true, cx);
        assert_eq!(cx.global::<Plugins>().status(STITCH), Some(&Status::Enabled));
        assert_eq!(cx.global::<Plugins>().status(FLEET), Some(&Status::Enabled));
        assert!(cx.global::<Plugins>().find("contrast-audit").is_some(), "the kind stays registered throughout");
    });
}

#[test]
fn field_text_reads_dotted_paths() {
    let fields = json!({ "evidence": { "resource": "evidence/run.json", "run": 41 }, "none": null });
    assert_eq!(field_text(&fields, "evidence.resource").as_deref(), Some("evidence/run.json"));
    assert_eq!(field_text(&fields, "evidence.run").as_deref(), Some("41"));
    assert_eq!(field_text(&fields, "none"), None);
    assert_eq!(field_text(&fields, "evidence.missing"), None);
}
