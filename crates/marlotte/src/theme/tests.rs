use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use gpui::{px, Hsla, Rgba, TestAppContext};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::pack::{self, load_dir, Decoded, Fit, Refusal, Store, Token};
use super::*;

const PATTERNS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/test-pattern");
const CREW_A: &str = "test-pattern-crew-a";
const CREW_B: &str = "test-pattern-crew-b";
const ILLUSTRATION: &str = "test-pattern-illustration";

/// An empty directory of its own under the system temp directory.
pub(crate) fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("marlotte-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), to.join(entry.file_name())).unwrap();
    }
}

fn pattern(id: &str) -> PathBuf {
    Path::new(PATTERNS).join(id)
}

fn pick(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, "1.0.0"))
}

fn built_in(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, BUILT_IN_VERSION))
}

/// An illustration pack picked by name, whatever the appearance.
fn art_pack(id: &str) -> IllustrationPick {
    IllustrationPick::Pack(PackRef::new(id, "1.0.0"))
}

/// Copies `source` into a scratch pack, lets `edit` change it, and imports it into a fresh store.
fn import_edited(name: &str, source: &Path, edit: impl FnOnce(&Path, &mut Value)) -> Result<(), Refusal> {
    let dir = scratch(name);
    let pack = dir.join("pack");
    copy(source, &pack);
    let mut manifest: Value = serde_json::from_slice(&fs::read(pack.join("pack.json")).unwrap()).unwrap();
    edit(&pack, &mut manifest);
    fs::write(pack.join("pack.json"), serde_json::to_vec(&manifest).unwrap()).unwrap();
    let imported = Store::new(dir.join("store")).import(&pack, &mut Decoded::new()).map(drop);
    assert!(imported.is_ok() || !dir.join("store/installed").exists(), "a refused pack is not installed");
    fs::remove_dir_all(dir).unwrap();
    imported
}

fn refused(name: &str, source: &Path, edit: impl FnOnce(&Path, &mut Value)) -> Refusal {
    import_edited(name, source, edit).expect_err("the pack is refused")
}

fn midnight() -> PathBuf {
    Path::new(BUILT_IN).join(MIDNIGHT)
}

#[test]
fn the_built_in_and_test_pattern_packs_load() {
    let mut decoded = Decoded::new();
    let midnight = load_dir(&midnight(), &mut decoded).unwrap();
    assert_eq!(midnight.tokens["window"], Token::Color(Rgba::try_from("#0D141C").unwrap().into()));
    assert_eq!(midnight.tokens["bg-hover"], midnight.tokens["elevated"]);
    assert_eq!(midnight.tokens["radius-md"], Token::Length(px(6.)));
    let fieldnotes = load_dir(&Path::new(BUILT_IN).join(FIELDNOTES), &mut decoded).unwrap();
    assert_eq!(fieldnotes.tokens["radius-md"], Token::Length(px(8.)));
    let crew = load_dir(&pattern(CREW_A), &mut decoded).unwrap();
    let working = &crew.art["first-mate.working"];
    assert_eq!((working.width, working.height, working.frames.len()), (96, 128, 6));
    assert!(crew.manifest.attribution.starts_with("Test pattern"));
    assert!(load_dir(&pattern(ILLUSTRATION), &mut decoded).unwrap().art.contains_key("voyage.atmosphere"));
}

#[test]
fn refuses_an_incompatible_major() {
    assert_eq!(refused("major", &midnight(), |_, m| m["format"]["major"] = 2.into()), Refusal::IncompatibleMajor(2));
}

#[test]
fn refuses_an_unsupported_registry_version() {
    assert_eq!(refused("registry", &midnight(), |_, m| m["registry"] = json!([2])), Refusal::UnsupportedRegistry(vec![2]));
}

#[test]
fn refuses_an_unknown_required_feature() {
    let refusal = refused("feature", &pattern(CREW_A), |_, m| m["required_features"] = json!(["crew.video"]));
    assert_eq!(refusal, Refusal::UnknownFeature("crew.video".into()));
}

#[test]
fn refuses_unknown_roles_states_and_slots() {
    let role = refused("role", &midnight(), |_, m| m["bindings"]["maritime-deck"] = "#000000".into());
    assert_eq!(role, Refusal::Unknown("maritime-deck".into()));
    let state = refused("state", &pattern(CREW_B), |_, m| {
        m["assets"]["first-mate.dancing"] = m["assets"]["first-mate.neutral"].clone();
    });
    assert_eq!(state, Refusal::Unknown("first-mate.dancing".into()));
    let slot = refused("slot", &pattern(ILLUSTRATION), |_, m| {
        m["assets"]["boot.background"] = m["assets"]["workspace.empty"].clone();
    });
    assert_eq!(slot, Refusal::Unknown("boot.background".into()));
}

#[test]
fn refuses_a_missing_required_binding() {
    let refusal = refused("missing", &midnight(), |_, m| {
        m["bindings"].as_object_mut().unwrap().remove("surface");
    });
    assert_eq!(refusal, Refusal::MissingBinding("surface".into()));
}

#[test]
fn refuses_an_alias_cycle() {
    let refusal = refused("cycle", &midnight(), |_, m| {
        m["bindings"]["bg-base"] = json!({"ref": "bg-hover"});
        m["bindings"]["bg-hover"] = json!({"ref": "bg-base"});
    });
    assert_eq!(refusal, Refusal::AliasCycle(vec!["bg-base".into(), "bg-hover".into(), "bg-base".into()]));
}

#[test]
fn refuses_a_value_of_the_wrong_type() {
    let refusal = refused("value", &midnight(), |_, m| m["bindings"]["radius-md"] = "6px".into());
    assert!(matches!(refusal, Refusal::WrongValue(why) if why.starts_with("radius-md")));
    let alias = refused("alias-type", &midnight(), |_, m| m["bindings"]["fg"] = json!({"ref": "radius-md"}));
    assert!(matches!(alias, Refusal::WrongValue(why) if why.contains("radius-md")));
}

/// Registry v1 keeps the type scale, line heights and motion host-owned (the owner's ruling 4). A pack that tries to
/// set them is refused, whether it binds them as roles or sets them beside its bindings, rather than quietly ignored.
#[test]
fn refuses_a_pack_that_sets_the_type_scale_line_heights_or_motion() {
    for role in ["body-md", "text.body-md", "line-height", "motion.hover", "motion_ms"] {
        let refusal = refused(&format!("bind-{role}"), &midnight(), |_, m| m["bindings"][role] = json!(14));
        assert_eq!(refusal, Refusal::Unknown(role.into()));
    }
    for key in ["text", "motion_ms", "motion", "host"] {
        let refusal = refused(&format!("set-{key}"), &midnight(), |_, m| m[key] = json!({"body-md": {"size": 20, "line_height": 28}}));
        assert!(matches!(&refusal, Refusal::Unreadable(why) if why.contains(key)), "{key}: {refusal:?}");
    }
}

/// The host's motion: named curves, a duration scale, and each host transition's step on it. The export's hover,
/// popover and inspector map to feedback, fast and standard; its dependency-resolution 240 is on no step and is kept
/// apart until design maps it. Pointer resize and drag are direct manipulation, so they move at once.
#[test]
fn the_host_motion_names_curves_a_duration_scale_and_each_transitions_step() {
    let motion = &registry().host.motion;
    assert_eq!(motion.curves["standard"], [0.2, 0., 0., 1.]);
    assert_eq!(motion.curves["enter"], [0.2, 0.8, 0.2, 1.]);
    assert_eq!(motion.curves["exit"], [0.4, 0., 1., 1.]);
    assert_eq!(motion.curves["linear"], [0., 0., 1., 1.]);
    assert!(motion.curves.values().all(|[x1, _, x2, _]| (0. ..=1.).contains(x1) && (0. ..=1.).contains(x2)), "x stays in time");
    let scale: Vec<(&str, u64)> = motion.durations_ms.iter().map(|(name, ms)| (name.as_str(), *ms)).collect();
    let mut want = vec![
        ("direct-manipulation", 0), ("feedback", 80), ("press", 100), ("fast", 140), ("standard", 180),
        ("navigation", 220), ("arrival", 280), ("waterline", 320),
    ];
    want.sort();
    assert_eq!(scale, want);
    let step = |transition: &str| motion.durations_ms[&motion.transitions[transition]];
    assert_eq!([step("hover"), step("popover"), step("inspector")], [80, 140, 180]);
    assert_eq!([step("pointer-resize"), step("drag")], [0, 0]);
    assert!(motion.transitions.values().all(|step| motion.durations_ms.contains_key(step)));
    assert_eq!(motion.unmapped_ms, BTreeMap::from([("dependency-resolution".to_owned(), 240)]));
    assert!(!motion.durations_ms.values().any(|ms| *ms == 240), "240 is on no step");
}

/// Copies `source` into a scratch pack, lets `edit` change its manifest, and loads it in place.
fn load_edited(name: &str, source: &Path, edit: impl FnOnce(&mut Value)) -> Result<pack::Pack, Refusal> {
    let dir = scratch(name);
    copy(source, &dir);
    let mut manifest: Value = serde_json::from_slice(&fs::read(dir.join("pack.json")).unwrap()).unwrap();
    edit(&mut manifest);
    fs::write(dir.join("pack.json"), serde_json::to_vec(&manifest).unwrap()).unwrap();
    let loaded = load_dir(&dir, &mut Decoded::new());
    fs::remove_dir_all(dir).unwrap();
    loaded
}

/// A crew pack declares one `fit` for its art: `contain` when it says nothing, or `cover`. An asset's own `fit`
/// overrides it. Every other kind of pack is refused the field.
#[test]
fn a_crew_pack_declares_its_fit_and_contain_is_the_default() {
    let fits = |pack: &pack::Pack| pack.art.values().map(|art| art.fit).collect::<HashSet<_>>();
    let unfitted = |m: &mut Value| m["assets"].as_object_mut().unwrap().values_mut().for_each(|a| drop(a.as_object_mut().unwrap().remove("fit")));
    let absent = load_edited("fit-absent", &pattern(CREW_A), unfitted).unwrap();
    assert_eq!(fits(&absent), HashSet::from([Fit::Contain]));
    for (declared, want) in [("contain", Fit::Contain), ("cover", Fit::Cover)] {
        let pack = load_edited(&format!("fit-{declared}"), &pattern(CREW_A), |m| {
            unfitted(m);
            m["fit"] = declared.into();
        }).unwrap();
        assert_eq!(fits(&pack), HashSet::from([want]), "{declared}");
    }
    let own = load_edited("fit-own", &pattern(CREW_A), |m| {
        m["fit"] = "cover".into();
        m["assets"]["first-mate.neutral"]["fit"] = "contain".into();
    }).unwrap();
    assert_eq!(own.art["first-mate.neutral"].fit, Fit::Contain, "an asset's own fit wins");
    let stretched = load_edited("fit-fill", &pattern(CREW_A), |m| m["fit"] = "fill".into()).err().unwrap();
    assert!(matches!(&stretched, Refusal::Unreadable(why) if why.contains("fill")), "art is never stretched: {stretched:?}");
    for source in [midnight(), pattern(ILLUSTRATION)] {
        assert_eq!(load_edited("fit-kind", &source, |m| m["fit"] = "cover".into()).err(), Some(Refusal::Unknown("fit".into())));
    }
}

/// A crew pack may name and describe the character it draws for each role. The role keeps its registry name.
#[test]
fn a_crew_pack_may_name_and_describe_each_roles_character() {
    let pack = load_edited("characters", &pattern(CREW_A), |m| {
        m["characters"] = json!({
            "first-mate": {"name": "Ring", "description": "A ring of test-pattern bands"},
            "bosun": {"name": "Square"},
        });
    }).unwrap();
    let first = &pack.manifest.characters["first-mate"];
    assert_eq!((first.name.as_str(), first.description.as_deref()), ("Ring", Some("A ring of test-pattern bands")));
    assert_eq!(pack.manifest.characters["bosun"].description, None);
    assert!(load_dir(&pattern(CREW_A), &mut Decoded::new()).unwrap().manifest.characters.is_empty(), "optional");
    let unknown = load_edited("character-role", &pattern(CREW_A), |m| m["characters"] = json!({"helmsman": {"name": "Wheel"}}));
    assert_eq!(unknown.err(), Some(Refusal::Unknown("helmsman".into())));
    let unnamed = load_edited("character-name", &pattern(CREW_A), |m| m["characters"] = json!({"bosun": {"name": " "}}));
    assert!(matches!(unnamed.err(), Some(Refusal::WrongValue(why)) if why.contains("bosun")));
    let extra = load_edited("character-field", &pattern(CREW_A), |m| m["characters"] = json!({"bosun": {"name": "Square", "species": "x"}}));
    assert!(matches!(extra.err(), Some(Refusal::Unreadable(why)) if why.contains("species")));
    let kind = load_edited("character-kind", &pattern(ILLUSTRATION), |m| m["characters"] = json!({"bosun": {"name": "Square"}}));
    assert_eq!(kind.err(), Some(Refusal::Unknown("characters".into())));
}

/// Each illustration asset carries the accessible description of what it shows; an asset without one is refused.
#[test]
fn an_illustration_asset_requires_an_accessible_description() {
    let pack = load_dir(&pattern(ILLUSTRATION), &mut Decoded::new()).unwrap();
    assert!(pack.art.values().all(|art| art.description.as_ref().is_some_and(|words| !words.trim().is_empty())));
    for (name, edit) in [("description-missing", None), ("description-empty", Some(""))] {
        let refusal = load_edited(name, &pattern(ILLUSTRATION), |m| match edit {
            None => drop(m["assets"]["workspace.empty"].as_object_mut().unwrap().remove("description")),
            Some(words) => m["assets"]["workspace.empty"]["description"] = words.into(),
        });
        assert!(matches!(refusal.err(), Some(Refusal::WrongValue(why)) if why.starts_with("workspace.empty")), "{name}");
    }
}

fn first_path(m: &mut Value) -> &mut Value {
    &mut m["assets"]["first-mate.neutral"]["path"]
}

#[test]
fn refuses_absolute_and_escaping_paths() {
    let absolute = refused("absolute", &pattern(CREW_B), |_, m| *first_path(m) = "/etc/hosts".into());
    assert_eq!(absolute, Refusal::AbsolutePath("/etc/hosts".into()));
    let up = refused("traversal", &pattern(CREW_B), |_, m| *first_path(m) = "../first-mate-neutral.png".into());
    assert_eq!(up, Refusal::Traversal("../first-mate-neutral.png".into()));
}

#[test]
fn refuses_a_symlink() {
    let refusal = refused("symlink", &pattern(CREW_B), |pack, _| {
        std::os::unix::fs::symlink("/etc/hosts", pack.join("hosts.png")).unwrap();
    });
    assert_eq!(refusal, Refusal::Symlink("hosts.png".into()));
}

#[test]
fn refuses_two_paths_to_one_file() {
    let refusal = refused("duplicate", &pattern(CREW_B), |_, m| {
        m["assets"]["first-mate.thinking"]["path"] = "First-Mate-Neutral.png".into();
    });
    assert_eq!(refusal, Refusal::DuplicatePath("First-Mate-Neutral.png".into()));
}

#[test]
fn refuses_a_digest_mismatch() {
    let refusal = refused("digest", &pattern(CREW_B), |_, m| {
        m["assets"]["first-mate.neutral"]["sha256"] = "00".repeat(32).into();
    });
    assert_eq!(refusal, Refusal::DigestMismatch("first-mate-neutral.png".into()));
}

#[test]
fn refuses_media_that_is_not_the_declared_png() {
    let jpeg = refused("jpeg", &pattern(CREW_B), |_, m| m["assets"]["first-mate.neutral"]["media_type"] = "image/jpeg".into());
    assert_eq!(jpeg, Refusal::NotPng("first-mate-neutral.png".into()));
    let text = refused("not-png", &pattern(CREW_B), |pack, m| {
        fs::write(pack.join("note.png"), b"not an image").unwrap();
        let digest = Sha256::digest(b"not an image").iter().map(|b| format!("{b:02x}")).collect::<String>();
        m["assets"]["first-mate.neutral"]["path"] = "note.png".into();
        m["assets"]["first-mate.neutral"]["sha256"] = digest.into();
    });
    assert_eq!(text, Refusal::NotPng("note.png".into()));
    let size = refused("dimensions", &pattern(CREW_B), |_, m| m["assets"]["first-mate.neutral"]["width"] = 113.into());
    assert_eq!(size, Refusal::Dimensions("first-mate-neutral.png".into()));
}

#[test]
fn refuses_packs_over_the_limits() {
    let big = refused("bytes", &pattern(CREW_B), |pack, _| {
        fs::write(pack.join("filler.bin"), vec![0; pack::FILE_BYTES as usize + 1]).unwrap();
    });
    assert!(matches!(big, Refusal::TooLarge(why) if why.starts_with("filler.bin")));
    let side = refused("side", &pattern(CREW_B), |_, m| m["assets"]["first-mate.neutral"]["width"] = 4096.into());
    assert!(matches!(side, Refusal::TooLarge(why) if why.contains("4096x112")));
    let frames = refused("frames", &pattern(CREW_A), |_, m| {
        let frame = m["assets"]["first-mate.working"]["frames"][0].clone();
        m["assets"]["first-mate.working"]["frames"] = Value::Array(vec![frame; pack::MAX_FRAMES + 1]);
    });
    assert!(matches!(frames, Refusal::TooLarge(why) if why.contains("25 frames")));
    let long = refused("duration", &pattern(CREW_A), |_, m| m["assets"]["first-mate.working"]["frame_ms"] = 1000.into());
    assert!(matches!(long, Refusal::TooLarge(why) if why.contains("6000 ms")));
}

/// Gives the test pattern's atmosphere art a generated PNG of `width` by `height`, declared as `declared`.
fn atmosphere_of(pack: &Path, manifest: &mut Value, (width, height): (u32, u32), declared: (u32, u32)) {
    let mut bytes = Vec::new();
    image::RgbaImage::new(width, height).write_to(&mut std::io::Cursor::new(&mut bytes), image::ImageFormat::Png).unwrap();
    fs::write(pack.join("voyage-atmosphere.png"), &bytes).unwrap();
    let asset = &mut manifest["assets"]["voyage.atmosphere"];
    asset["width"] = declared.0.into();
    asset["height"] = declared.1.into();
    asset["sha256"] = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect::<String>().into();
}

/// Design's approved atmosphere spec is 2400x800, so a side may be 2400 pixels and no more.
#[test]
fn an_illustration_side_may_be_2400_pixels() {
    assert_eq!(pack::MAX_SIDE, 2400);
    let spec = (2400, 800);
    import_edited("side-spec", &pattern(ILLUSTRATION), |pack, m| atmosphere_of(pack, m, spec, spec)).expect("2400x800 loads");
    let over = (2401, 800);
    let declared = refused("side-declared", &pattern(ILLUSTRATION), |pack, m| atmosphere_of(pack, m, over, over));
    assert!(matches!(declared, Refusal::TooLarge(why) if why.contains("2401x800")));
    let decoded = refused("side-decoded", &pattern(ILLUSTRATION), |pack, m| atmosphere_of(pack, m, over, spec));
    assert!(matches!(decoded, Refusal::TooLarge(why) if why.contains("decodes to 2401x800")));
}

#[test]
fn a_version_installs_once() {
    let dir = scratch("conflict");
    let store = Store::new(dir.join("store"));
    let mut decoded = Decoded::new();
    store.import(&midnight(), &mut decoded).unwrap();
    store.import(&midnight(), &mut decoded).expect("the same pack again is a no-op");
    let edited = dir.join("edited");
    copy(&midnight(), &edited);
    let text = fs::read_to_string(edited.join("pack.json")).unwrap().replace("#0D141C", "#000000");
    fs::write(edited.join("pack.json"), text).unwrap();
    assert_eq!(store.import(&edited, &mut decoded).err(), Some(Refusal::Conflict(format!("midnight@{BUILT_IN_VERSION}"))));
    assert!(fs::read_dir(dir.join("store/staging")).unwrap().next().is_none(), "staging is cleared");
    fs::remove_dir_all(dir).unwrap();
}

/// The built-ins changed their bindings after shipping at 1.0.0, so they ship under a new version: a store that still
/// holds the 1.0.0 copies installs the new ones beside them and starts, rather than meeting a Conflict.
#[gpui::test]
fn the_built_ins_start_over_their_first_installed_copies(cx: &mut TestAppContext) {
    let dir = scratch("upgrade");
    let store = Store::new(dir.join("packs"));
    for id in [MIDNIGHT, FIELDNOTES] {
        let old = dir.join("old").join(id);
        copy(&Path::new(BUILT_IN).join(id), &old);
        let mut manifest: Value = serde_json::from_slice(&fs::read(old.join("pack.json")).unwrap()).unwrap();
        manifest["version"] = json!("1.0.0");
        manifest["bindings"].as_object_mut().unwrap().remove("ink-decorative");
        fs::write(old.join("pack.json"), serde_json::to_vec(&manifest).unwrap()).unwrap();
        store.import(&old, &mut Decoded::new()).unwrap();
    }
    init_in(&dir, cx);
    cx.update(|cx| assert_eq!(current(cx).appearance.manifest.version, BUILT_IN_VERSION));
    fs::remove_dir_all(dir).unwrap();
}

fn relative_luminance(color: Hsla) -> f32 {
    let Rgba { r, g, b, .. } = color.to_rgb();
    let linear = |c: f32| if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) };
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

fn contrast(a: Hsla, b: Hsla) -> f32 {
    let (a, b) = (relative_luminance(a), relative_luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

/// Text pairs at 4.5:1, and focus and filled indicators at 3:1 against every surface they sit on. Focus can sit on a
/// code block too, so it is held to 3:1 on `code-surface` as well. Dividers are decorative separators, not required
/// indicators, so they are not held to 3:1 (they sit at 1.2 to 1.6). `ink-decorative` is never text, so it is exempt
/// from 4.5:1 and held to 3:1 as a non-text mark. A status ink reads at 4.5:1 on its own status surface, and the code
/// output inks on `code-surface`. Where a pack draws the selected state with an edge of its own, that edge holds 3:1.
/// `primary` and `ink-primary` read at 4.5:1 on `primary-tint`, and `control-border` holds 3:1 on every ground a
/// control sits on, since it is a control's only edge.
#[test]
fn both_appearances_meet_the_contrast_minimums() {
    let host = &registry().host.accessibility;
    let surfaces = [
        "window", "canvas", "surface", "sidebar", "elevated", "selection", "hover", "pressed", "card", "card-header",
        "success-surface", "execution-surface", "attention-surface", "failure-surface",
    ];
    for id in [MIDNIGHT, FIELDNOTES] {
        let pack = load_dir(&Path::new(BUILT_IN).join(id), &mut Decoded::new()).unwrap();
        let color = |role: &str| match pack.tokens[role] {
            Token::Color(color) => color,
            _ => unreachable!(),
        };
        let mut checked = 0;
        for role in registry().appearance.keys().filter_map(|name| name.strip_prefix("on-")) {
            let ratio = contrast(color(&format!("on-{role}")), color(role));
            assert!(ratio >= host.min_text_contrast, "{id}: on-{role} on {role} is {ratio:.2}:1");
            checked += 1;
        }
        assert_eq!(checked, 13);
        for (ink, ground) in ["ink-primary", "ink-secondary", "ink-muted"].iter().flat_map(|ink| surfaces.map(|s| (*ink, s)))
            .chain([("disabled-ink", "disabled-surface")])
            // A status chip's ink on its `window` tint, an accent button's on its elevated fill, and an on control's,
            // a readout's or Insert here's on the selection.
            .chain([("attention", "window"), ("primary", "window"), ("primary", "elevated"), ("primary", "selection")])
            .chain([
                ("success", "success-surface"), ("execution", "execution-surface"),
                ("attention", "attention-surface"), ("failure", "failure-surface"),
            ])
            .chain(["code-success", "code-running", "code-failure", "code-attention"].map(|ink| (ink, "code-surface")))
            .chain([("primary", "primary-tint"), ("ink-primary", "primary-tint")])
        {
            let ratio = contrast(color(ink), color(ground));
            assert!(ratio >= host.min_text_contrast, "{id}: {ink} on {ground} is {ratio:.2}:1");
        }
        for indicator in ["focus", "primary", "success", "execution", "coordination", "attention", "failure", "ink-decorative"] {
            let code = (indicator == "focus").then_some("code-surface");
            for ground in surfaces.into_iter().chain(code) {
                let ratio = contrast(color(indicator), color(ground));
                assert!(ratio >= host.min_ui_contrast, "{id}: {indicator} against {ground} is {ratio:.2}:1");
            }
        }
        for ground in ["window", "canvas", "surface", "sidebar", "elevated", "card"] {
            let ratio = contrast(color("control-border"), color(ground));
            assert!(ratio >= host.min_ui_contrast, "{id}: control-border against {ground} is {ratio:.2}:1");
        }
        if color("selection-edge") != color("selection") {
            for ground in ["sidebar", "surface", "selection"] {
                let ratio = contrast(color("selection-edge"), color(ground));
                assert!(ratio >= host.min_ui_contrast, "{id}: selection-edge against {ground} is {ratio:.2}:1");
            }
        }
    }
}

/// `ink-decorative` is for marks that carry no meaning of their own. No text role of a built-in pack refers to it or
/// shares its colour, and no source line that names it paints text with it.
#[test]
fn decorative_ink_draws_no_text() {
    let text_role = |name: &str| {
        name != "ink-decorative"
            && (name.starts_with("on-") || name.starts_with("ink-") || name.starts_with("code-") && name != "code-surface"
                || ["disabled-ink", "fg"].contains(&name))
    };
    for id in [MIDNIGHT, FIELDNOTES] {
        let dir = Path::new(BUILT_IN).join(id);
        let manifest: Value = serde_json::from_slice(&fs::read(dir.join("pack.json")).unwrap()).unwrap();
        let pack = load_dir(&dir, &mut Decoded::new()).unwrap();
        let decorative = &pack.tokens["ink-decorative"];
        let mut checked = 0;
        for name in registry().appearance.keys().filter(|name| text_role(name)) {
            assert_ne!(manifest["bindings"][name]["ref"], "ink-decorative", "{id}: {name} refers to ink-decorative");
            assert_ne!(&pack.tokens[name], decorative, "{id}: {name} takes ink-decorative's colour");
            checked += 1;
        }
        assert!(checked >= 20, "{id}: only {checked} text roles");
    }
    fn walk(dir: &Path, found: &mut Vec<String>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, found);
            } else if !path.ends_with("theme/tests.rs") {
                let text = fs::read_to_string(&path).unwrap();
                for line in text.lines().filter(|line| line.contains("\"ink-decorative\"")) {
                    if line.contains("text_color") || !(line.contains(".bg(") || line.contains(".border_color(")) {
                        found.push(format!("{}: {}", path.display(), line.trim()));
                    }
                }
            }
        }
    }
    let mut found = Vec::new();
    walk(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut found);
    assert!(found.is_empty(), "ink-decorative is painted only as a fill or a border: {found:#?}");
}

/// Design's illustrations-01 inventory: each pack, its PNG's sha256, and the description design wrote for it.
const VOYAGE_ART: &[(&str, &str, &str)] = &[
    ("voyage-midnight", "641c22649d69d011071c8f444fd85696891dfef873ef4f5b83d61f3d957407ab",
        "A small ivory sailboat on a quiet blue sea beneath a golden moon."),
    ("voyage-fieldnotes", "23a42daf086386e44ac3306ac7ac9ccdaf86999791ad70db6d91fc1c8a33aa25",
        "A small ivory sailboat on a sunlit blue sea framed by green coastal hills."),
];

/// Both Voyage packs ship as illustration packs whose atmosphere art is design's PNG byte for byte, at 2400x800 and
/// covered, and both install with the app.
#[gpui::test]
fn the_voyage_illustration_packs_load_and_install(cx: &mut TestAppContext) {
    assert_eq!(BUILT_IN_ILLUSTRATIONS, VOYAGE_ART.iter().map(|(id, ..)| *id).collect::<Vec<_>>());
    let dir = scratch("voyage-packs");
    init_in(&dir, cx);
    for (id, sha256, description) in VOYAGE_ART {
        let source = Path::new(BUILT_IN).join(id);
        let manifest: Value = serde_json::from_slice(&fs::read(source.join("pack.json")).unwrap()).unwrap();
        let png = fs::read(source.join(manifest["assets"]["voyage.atmosphere"]["path"].as_str().unwrap())).unwrap();
        assert_eq!(Sha256::digest(&png).iter().map(|byte| format!("{byte:02x}")).collect::<String>(), *sha256, "{id}");
        let pack = Store::new(dir.join("packs")).load(id, BUILT_IN_ILLUSTRATION_VERSION, &mut Decoded::new()).unwrap();
        assert_eq!(pack.manifest.kind, pack::Kind::Illustration);
        assert_eq!(pack.art.keys().collect::<Vec<_>>(), ["voyage.atmosphere"], "{id} fills the atmosphere slot alone");
        let art = &pack.art["voyage.atmosphere"];
        assert_eq!((art.width, art.height, art.fit, art.description.as_deref()), (2400, 800, Fit::Cover, Some(*description)), "{id}");
    }
    fs::remove_dir_all(dir).unwrap();
}

fn init_in(dir: &Path, cx: &mut TestAppContext) {
    cx.update(|cx| assert_eq!(init(dir, cx), Ok(None)));
}

fn import_patterns(cx: &mut TestAppContext) {
    cx.update(|cx| {
        for id in [CREW_A, CREW_B, ILLUSTRATION] {
            assert_eq!(import(&pattern(id), cx), Ok(PackRef::new(id, "1.0.0")));
        }
    });
}

fn select_ok(selection: Selection, cx: &mut TestAppContext) -> Arc<ThemeSnapshot> {
    cx.update(|cx| {
        select(selection, cx).unwrap();
        current(cx)
    })
}

#[gpui::test]
fn midnight_is_built_in_and_generation_one(cx: &mut TestAppContext) {
    let dir = scratch("built-in");
    init_in(&dir, cx);
    let snapshot = cx.update(|cx| current(cx));
    assert_eq!(snapshot.generation, 1);
    assert_eq!(snapshot.appearance.manifest.id, MIDNIGHT);
    assert_eq!(snapshot.color("bg-base"), snapshot.color("surface"));
    assert_eq!(snapshot.text("title-md").line_height, px(24.));
    assert!(snapshot.crew.is_none() && snapshot.illustration("workspace.empty").is_none());
    let look = snapshot.crew("first-mate", "working");
    assert_eq!((look.step, look.monogram, look.name), (CrewStep::Monogram, "FM", "First mate"));
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn explicit_choice_beats_the_preset_which_beats_the_built_in(cx: &mut TestAppContext) {
    let dir = scratch("precedence");
    init_in(&dir, cx);
    import_patterns(cx);
    let mut selection = Selection { preset: Picks { appearance: built_in(FIELDNOTES), crew: pick(CREW_A), illustration: IllustrationPick::Follow }, ..Default::default() };
    let preset = select_ok(selection.clone(), cx);
    assert_eq!((preset.appearance.manifest.id.as_str(), preset.crew.as_ref().unwrap().manifest.id.as_str()), (FIELDNOTES, CREW_A));
    selection.explicit = Picks { appearance: built_in(MIDNIGHT), crew: pick(CREW_B), illustration: IllustrationPick::Follow };
    let mixed = select_ok(selection, cx);
    assert_eq!(mixed.generation, 3);
    assert_eq!((mixed.appearance.manifest.id.as_str(), mixed.crew.as_ref().unwrap().manifest.id.as_str()), (MIDNIGHT, CREW_B));
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn crew_art_falls_back_requested_neutral_built_in_monogram(cx: &mut TestAppContext) {
    let dir = scratch("fallback");
    init_in(&dir, cx);
    import_patterns(cx);
    let selection = Selection { explicit: Picks { crew: pick(CREW_A), ..Default::default() }, ..Default::default() };
    let snapshot = select_ok(selection.clone(), cx);
    let working = snapshot.crew("first-mate", "working");
    assert_eq!(working.step, CrewStep::Requested);
    assert_eq!(working.art.unwrap().frames.len(), 6);
    assert_eq!(snapshot.crew("navigator", "thinking").step, CrewStep::Requested);
    let neutral = snapshot.crew("navigator", "working");
    assert_eq!(neutral.step, CrewStep::Neutral);
    assert!(Arc::ptr_eq(&neutral.art.unwrap().still, &snapshot.crew("navigator", "neutral").art.unwrap().still));
    assert_eq!(snapshot.crew("bosun", "working").step, CrewStep::Monogram);

    cx.update(|cx| set_builtin_crew(pick(CREW_B), cx));
    let snapshot = select_ok(selection, cx);
    let built_in = snapshot.crew("bosun", "working");
    assert_eq!((built_in.step, built_in.art.unwrap().width), (CrewStep::BuiltIn, 112));
    let monogram = snapshot.crew("quartermaster", "thinking");
    assert_eq!((monogram.step, monogram.monogram), (CrewStep::Monogram, "QM"));
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn character_art_off_goes_straight_to_the_monogram(cx: &mut TestAppContext) {
    let dir = scratch("no-art");
    init_in(&dir, cx);
    import_patterns(cx);
    cx.update(|cx| set_builtin_crew(pick(CREW_B), cx));
    let selection = Selection { explicit: Picks { crew: pick(CREW_A), ..Default::default() }, character_art: false, ..Default::default() };
    let snapshot = select_ok(selection, cx);
    for (role, state) in [("first-mate", "working"), ("navigator", "working"), ("bosun", "neutral")] {
        let look = snapshot.crew(role, state);
        assert_eq!((look.step, look.art.is_none()), (CrewStep::Monogram, true), "{role}.{state}");
    }
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn appearance_and_illustration_swap_alone(cx: &mut TestAppContext) {
    let dir = scratch("swap");
    init_in(&dir, cx);
    import_patterns(cx);
    let mut selection = Selection { explicit: Picks { crew: pick(CREW_A), illustration: art_pack(ILLUSTRATION), ..Default::default() }, ..Default::default() };
    let before = select_ok(selection.clone(), cx);
    selection.explicit.appearance = built_in(FIELDNOTES);
    let restyled = select_ok(selection.clone(), cx);
    assert_ne!(restyled.color("surface"), before.color("surface"));
    // The same art, decoded once, across generations.
    let still = |s: &ThemeSnapshot| s.crew("first-mate", "working").art.unwrap().still.clone();
    assert!(Arc::ptr_eq(&still(&before), &still(&restyled)));
    let empty = |s: &ThemeSnapshot| s.illustration("workspace.empty").unwrap().still.clone();
    assert!(Arc::ptr_eq(&empty(&before), &empty(&restyled)));

    selection.explicit.illustration = IllustrationPick::Off;
    let collapsed = select_ok(selection, cx);
    assert!(collapsed.illustration("workspace.empty").is_none() && collapsed.illustration("voyage.atmosphere").is_none());
    assert_eq!(collapsed.color("surface"), restyled.color("surface"));
    assert!(Arc::ptr_eq(&still(&collapsed), &still(&restyled)));
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn a_refused_selection_changes_nothing(cx: &mut TestAppContext) {
    let dir = scratch("refused");
    init_in(&dir, cx);
    import_patterns(cx);
    let good = Selection { explicit: Picks { crew: pick(CREW_A), ..Default::default() }, ..Default::default() };
    select_ok(good.clone(), cx);
    let saved = fs::read(dir.join(PREFERENCE)).unwrap();
    let missing = Selection { explicit: Picks { appearance: pick("harbour"), ..good.explicit.clone() }, ..good.clone() };
    let wrong_kind = Selection { explicit: Picks { appearance: pick(CREW_B), ..good.explicit.clone() }, ..good.clone() };
    cx.update(|cx| {
        assert_eq!(select(missing, cx).unwrap_err().refusal, Refusal::NotInstalled("harbour@1.0.0".into()));
        let report = select(wrong_kind, cx).unwrap_err();
        assert_eq!(report.to_string(), "test-pattern-crew-b@1.0.0: test-pattern-crew-b@1.0.0 is not an appearance pack; the previous appearance stays");
        let bad = scratch("refused-import");
        copy(&midnight(), &bad);
        fs::write(bad.join("pack.json"), b"{\"format\": {\"major\": 9}}").unwrap();
        assert_eq!(import(&bad, cx).unwrap_err().refusal, Refusal::IncompatibleMajor(9));
        fs::remove_dir_all(bad).unwrap();
        let snapshot = current(cx);
        assert_eq!((snapshot.generation, &snapshot.selection), (2, &good));
    });
    assert_eq!(fs::read(dir.join(PREFERENCE)).unwrap(), saved);
    fs::remove_dir_all(dir).unwrap();
}

#[gpui::test]
fn the_selection_is_restored_from_the_preference(cx: &mut TestAppContext) {
    let dir = scratch("restore");
    init_in(&dir, cx);
    import_patterns(cx);
    let chosen = Selection { explicit: Picks { appearance: built_in(FIELDNOTES), crew: pick(CREW_B), illustration: art_pack(ILLUSTRATION) }, ..Default::default() };
    select_ok(chosen.clone(), cx);
    let saved: Value = serde_json::from_slice(&fs::read(dir.join(PREFERENCE)).unwrap()).unwrap();
    assert_eq!(saved["explicit"]["crew"], json!({"id": CREW_B, "version": "1.0.0"}));
    let mut later = TestAppContext::single();
    init_in(&dir, &mut later);
    let restored = later.update(|cx| current(cx));
    assert_eq!((restored.generation, &restored.selection), (1, &chosen));
    fs::remove_dir_all(dir).unwrap();
}

/// The atmosphere pack drawn, or `None` for a collapsed slot.
fn atmosphere(snapshot: &ThemeSnapshot) -> Option<&str> {
    snapshot.illustration("voyage.atmosphere")?;
    snapshot.illustration.as_ref().map(|pack| pack.manifest.id.as_str())
}

fn appearance(id: &str, illustration: IllustrationPick) -> Selection {
    Selection { explicit: Picks { appearance: built_in(id), illustration, ..Default::default() }, ..Default::default() }
}

/// Following is the default, and each appearance's manifest names its own Voyage art; switching appearance swaps it.
#[gpui::test]
fn each_appearance_follows_its_own_illustration(cx: &mut TestAppContext) {
    let dir = scratch("follow");
    init_in(&dir, cx);
    let first = cx.update(|cx| current(cx));
    assert_eq!(first.selection.explicit.illustration, IllustrationPick::Follow);
    assert_eq!(atmosphere(&first), Some("voyage-midnight"));
    assert!(first.illustration("workspace.empty").is_none(), "Voyage art fills the atmosphere slot alone");
    assert_eq!(atmosphere(&select_ok(appearance(FIELDNOTES, IllustrationPick::Follow), cx)), Some("voyage-fieldnotes"));
    assert_eq!(atmosphere(&select_ok(appearance(MIDNIGHT, IllustrationPick::Follow), cx)), Some("voyage-midnight"));
    fs::remove_dir_all(dir).unwrap();
}

/// A pack picked by name, or none, stays through appearance switches both ways: either Voyage art under either
/// appearance.
#[gpui::test]
fn a_picked_illustration_or_none_survives_an_appearance_switch(cx: &mut TestAppContext) {
    let dir = scratch("cross");
    init_in(&dir, cx);
    for (picked, drawn) in [("voyage-fieldnotes", Some("voyage-fieldnotes")), ("voyage-midnight", Some("voyage-midnight"))] {
        for id in [MIDNIGHT, FIELDNOTES, MIDNIGHT] {
            let snapshot = select_ok(appearance(id, art_pack(picked)), cx);
            assert_eq!((snapshot.appearance.manifest.id.as_str(), atmosphere(&snapshot)), (id, drawn), "{picked} under {id}");
        }
    }
    for id in [FIELDNOTES, MIDNIGHT] {
        let none = select_ok(appearance(id, IllustrationPick::Off), cx);
        assert!(none.illustration.is_none(), "none under {id}");
        assert!(none.illustration("voyage.atmosphere").is_none() && none.illustration("workspace.empty").is_none());
    }
    fs::remove_dir_all(dir).unwrap();
}

/// A followed pack whose PNG is corrupt or which is missing collapses the slot; the appearance still switches and the
/// app still starts. A pack picked by name that will not load is refused like any other pick.
#[gpui::test]
fn a_followed_pack_that_will_not_load_collapses_the_slot(cx: &mut TestAppContext) {
    let dir = scratch("follow-broken");
    init_in(&dir, cx);
    let installed = |id: &str| dir.join("packs/installed").join(id).join(BUILT_IN_ILLUSTRATION_VERSION);
    fs::write(installed("voyage-midnight").join("voyage-atmosphere-midnight.png"), b"\x89PNG not a picture").unwrap();
    fs::remove_dir_all(installed("voyage-fieldnotes")).unwrap();

    let fieldnotes = select_ok(appearance(FIELDNOTES, IllustrationPick::Follow), cx);
    assert_eq!((fieldnotes.appearance.manifest.id.as_str(), atmosphere(&fieldnotes)), (FIELDNOTES, None), "missing");
    let midnight = select_ok(appearance(MIDNIGHT, IllustrationPick::Follow), cx);
    assert_eq!((midnight.appearance.manifest.id.as_str(), atmosphere(&midnight)), (MIDNIGHT, None), "corrupt");
    cx.update(|cx| assert_eq!(select(appearance(MIDNIGHT, art_pack("voyage-midnight")), cx).unwrap_err().refusal,
        Refusal::DigestMismatch("voyage-atmosphere-midnight.png".into())));

    // The next start reinstalls neither over the store's copies, and still starts collapsed.
    let mut later = TestAppContext::single();
    init_in(&dir, &mut later);
    assert_eq!(atmosphere(&later.update(|cx| current(cx))), None);
    fs::remove_dir_all(dir).unwrap();
}

/// A follow is saved as `null` and none as `"none"`. A preference saved when the pick was an optional pack still
/// reads: its `null` follows, and a pack it named stays picked.
#[gpui::test]
fn illustration_picks_save_and_older_preferences_still_read(cx: &mut TestAppContext) {
    let dir = scratch("saved-picks");
    init_in(&dir, cx);
    import_patterns(cx);
    select_ok(appearance(FIELDNOTES, IllustrationPick::Off), cx);
    let saved: Value = serde_json::from_slice(&fs::read(dir.join(PREFERENCE)).unwrap()).unwrap();
    assert_eq!(saved["explicit"]["illustration"], "none");
    select_ok(appearance(FIELDNOTES, IllustrationPick::Follow), cx);
    let saved: Value = serde_json::from_slice(&fs::read(dir.join(PREFERENCE)).unwrap()).unwrap();
    assert_eq!(saved["explicit"]["illustration"], Value::Null);

    let older = |illustration: Value| json!({
        "preset": {"appearance": null, "crew": null, "illustration": null},
        "explicit": {"appearance": {"id": FIELDNOTES, "version": BUILT_IN_VERSION}, "crew": null, "illustration": illustration},
        "character_art": true,
    });
    for (file, want, drawn) in [
        (older(Value::Null), IllustrationPick::Follow, Some("voyage-fieldnotes")),
        (older(json!({"id": ILLUSTRATION, "version": "1.0.0"})), art_pack(ILLUSTRATION), Some(ILLUSTRATION)),
        (json!({"explicit": {"appearance": {"id": FIELDNOTES, "version": BUILT_IN_VERSION}}, "character_art": true}), IllustrationPick::Follow, Some("voyage-fieldnotes")),
        (older(json!("none")), IllustrationPick::Off, None),
    ] {
        fs::write(dir.join(PREFERENCE), serde_json::to_vec(&file).unwrap()).unwrap();
        let mut later = TestAppContext::single();
        init_in(&dir, &mut later);
        let restored = later.update(|cx| current(cx));
        assert_eq!((&restored.selection.explicit.illustration, atmosphere(&restored)), (&want, drawn), "{file}");
        assert_eq!(restored.appearance.manifest.id, FIELDNOTES);
    }
    fs::remove_dir_all(dir).unwrap();
}

/// An appearance names its default illustration; any other kind of pack is refused the field.
#[test]
fn only_an_appearance_names_a_default_illustration() {
    let named = |m: &mut Value| m["default_illustration"] = json!({"id": "voyage-midnight", "version": "1.0.0"});
    assert_eq!(load_edited("default-crew", &pattern(CREW_A), named).err(), Some(Refusal::Unknown("default_illustration".into())));
    assert_eq!(load_edited("default-art", &pattern(ILLUSTRATION), named).err(), Some(Refusal::Unknown("default_illustration".into())));
    let midnight = load_dir(&midnight(), &mut Decoded::new()).unwrap();
    assert_eq!(midnight.manifest.default_illustration, Some(PackRef::new("voyage-midnight", BUILT_IN_ILLUSTRATION_VERSION)));
}

#[test]
fn pack_families_resolve_to_faces_this_mac_has() {
    let mut cx = TestAppContext::build_with_text_system(
        gpui::TestDispatcher::new(0),
        None,
        Arc::new(gpui_apple::AppleTextSystem::new()),
    );
    let dir = scratch("faces");
    init_in(&dir, &mut cx);
    let midnight = cx.update(|cx| current(cx));
    assert_eq!((midnight.family("display"), midnight.family("mono")), (".SystemUIFont".into(), ".SF NS Mono".into()));
    let fieldnotes = select_ok(Selection { explicit: Picks { appearance: built_in(FIELDNOTES), ..Default::default() }, ..Default::default() }, &mut cx);
    assert_eq!((fieldnotes.family("display"), fieldnotes.family("body")), (".New York".into(), ".SystemUIFont".into()));
    fs::remove_dir_all(dir).unwrap();
}

/// Crew roles are the host's; what each character is belongs to its pack. So no source file names a species: this is
/// the one file that lists them. Words are split at case changes and underscores, so `FoxArt` and `fox_art` count.
#[test]
fn the_source_names_no_species() {
    const SPECIES: [&str; 7] = ["fox", "owl", "bear", "beaver", "rabbit", "badger", "otter"];
    fn walk(dir: &Path, found: &mut Vec<String>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, found);
                continue;
            }
            if path.ends_with("theme/tests.rs") {
                continue;
            }
            let text = String::from_utf8_lossy(&fs::read(&path).unwrap()).into_owned();
            let spaced = text.chars().fold(String::new(), |mut out, c| {
                if c.is_uppercase() && out.chars().last().is_some_and(char::is_lowercase) {
                    out.push(' ');
                }
                out.push(c);
                out
            });
            for word in spaced.split(|c: char| !c.is_ascii_alphabetic()).map(str::to_ascii_lowercase) {
                let singular = word.strip_suffix("es").filter(|stem| *stem == "fox").or(word.strip_suffix('s')).unwrap_or(&word);
                if SPECIES.contains(&word.as_str()) || SPECIES.contains(&singular) {
                    found.push(format!("{}: {word}", path.display()));
                }
            }
        }
    }
    let mut found = Vec::new();
    walk(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut found);
    assert!(found.is_empty(), "the source names a species: {found:?}");
}
