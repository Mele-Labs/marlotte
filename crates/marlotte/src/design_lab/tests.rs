use std::fs;
use std::path::{Path, PathBuf};

use gpui::{size, HeadlessAppContext, TestAppContext, VisualTestContext, WindowHandle};
use image::RgbaImage;

use super::*;
use catalogue::entry;
use crate::plugin_proof;
use crate::theme::tests::scratch;
use crate::theme_proof::install_test_patterns;
use crate::voyage_row_fixture::load_fonts;

const GOLDEN: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/visual-check/golden");

/// Everything the Lab draws from: the built-in appearances, the test-pattern packs, the proof's plugins and fonts.
fn install(dir: &Path, cx: &mut App) {
    assert_eq!(theme::init(dir, cx), Ok(None));
    install_test_patterns(cx).unwrap();
    portraits::install_gap(dir, cx).unwrap();
    plugin_proof::install(cx).unwrap();
    load_fonts(cx).unwrap();
}

#[test]
fn the_catalogue_lists_each_component_with_its_states() {
    let listed: Vec<(&str, &[&str])> = CATALOGUE.iter().map(|entry| (entry.id, entry.states)).collect();
    assert_eq!(listed, [
        ("voyage-row", &["rest", "focused"][..]),
        ("block-wrapper", &["rest", "selected", "content-focused", "inspecting"]),
        ("shared-states", &["unavailable", "disabled", "offline", "repair", "loading", "error"]),
        ("drag-resize", &[
            "handle-focused", "hover", "grabbed", "pointer-held", "aimed", "resizing",
            "preview-move", "preview-copy", "placeholder", "copy-unavailable", "column-aimed",
        ]),
        ("crew-avatar", &["neutral", "thinking", "working"]),
        ("crew-portraits", &["window", "sidebar", "card", "fallbacks", "alignment"]),
        ("illustration-slot", &["voyage.atmosphere", "workspace.empty"]),
        ("voyage-atmosphere", &["banner", "banner-safe-area", "thumbnail", "thumbnail-safe-area"]),
        ("nav-row", &["rest", "hover", "pressed", "selected", "focused", "selected-focused", "disabled"]),
        ("plan-step-row", &["rest", "running", "selected", "running-selected", "focused", "done", "failed"]),
        ("resource-row", &["rest", "hover", "focused"]),
        ("toast", &["shown", "focused-undo", "undone", "dismissed"]),
        ("column-layout", &["rest", "focused", "split-4-8", "split-8-4"]),
        ("sidebar-shell", &["rest", "edge-focused", "resizing", "min", "max", "overlay"]),
        ("top-bar", &["rest", "toggle-focused", "customising", "more-open"]),
        ("search-field", &["disabled"]),
        ("keycap", &["field", "filled"]),
        ("voyage-header", &["rest"]),
        ("presence-card", &["none", "idle", "working", "waiting", "offline"]),
        ("tooltip", &["disabled-reason", "full-title"]),
        ("menu", &["open", "item-focused"]),
        ("glyphs", &["places", "status", "controls", "areas"]),
        ("live-output", &["none", "queued", "executing", "streaming", "paused", "focused", "interrupted", "reconnecting", "resumed", "gap", "unresolved"]),
        ("run-receipt", &["complete", "failed", "cancelled", "evidence-saved"]),
        ("action-card", &["requested", "focused", "pressed", "sending", "approved", "stale", "refused", "offline", "replayed"]),
        ("inspector-panel", &["open", "custom-height", "segment-focused", "shared-source"]),
        ("segmented-control", &["chosen", "none", "focused", "disabled"]),
        ("lab-toolbar", &["preview", "compare", "changed", "focused"]),
        ("this-preview", &["follows-app", "changed", "pinned"]),
        ("mode-switch", &["preview", "compare", "focused"]),
        ("tree-row", &["area", "area-unavailable", "family", "family-open", "entry", "selected", "cursor"]),
    ]);
    for listed in CATALOGUE {
        assert_eq!(entry(listed.id).map(|found| found.name), Some(listed.name));
        if let Some(inset) = listed.inset {
            assert!(registry().host.layout.contains_key(inset), "{} insets by {inset}, a host layout length", listed.id);
        }
    }
    assert_eq!(widths(), [1440., 1024., 768., 360.]);
}

/// Every entry is in a listed family, and another crate's specimens join the catalogue after the built-in ones,
/// keeping an id already listed.
#[test]
fn every_entry_has_a_family_and_registered_entries_join_the_catalogue() {
    for listed in CATALOGUE {
        assert!(catalogue::FAMILIES.iter().any(|family| family.name == listed.family), "{} is in {}, no listed family", listed.id, listed.family);
    }
    fn strip(_: &str, _: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
        cx.new(|_| gpui::Empty).into()
    }
    static OTHER: &[catalogue::Entry] = &[
        catalogue::Entry { id: "build-strip", name: "Build strip", family: catalogue::UPDATES, states: &["rest"], specimens: &[], inset: None, mount: strip },
        catalogue::Entry { id: "toast", name: "Another toast", family: catalogue::UPDATES, states: &["rest"], specimens: &[], inset: None, mount: strip },
    ];
    TestAppContext::single().update(|cx| {
        assert_eq!(catalogue::entries(cx).len(), CATALOGUE.len());
        catalogue::register(OTHER, cx);
        let ids: Vec<&str> = catalogue::entries(cx).iter().map(|entry| entry.id).collect();
        assert_eq!(ids.len(), CATALOGUE.len() + 1);
        assert_eq!(ids.last(), Some(&"build-strip"));
        assert_eq!(catalogue::find("toast", cx).map(|entry| entry.name), Some("Toast"), "the first entry for an id stays");
        assert_eq!(catalogue::find("build-strip", cx).map(|entry| entry.family), Some(catalogue::UPDATES));
    });
}

/// `docs/design/components.md` lists every catalogued component, in the
/// catalogue's order, with its name and states, between its index markers.
#[test]
fn the_component_index_lists_the_catalogue() {
    let index = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../docs/design/components.md");
    let text = fs::read_to_string(&index).expect("the component index");
    let table = text
        .split("<!-- catalogue-index: begin -->")
        .nth(1)
        .and_then(|rest| rest.split("<!-- catalogue-index: end -->").next())
        .expect("the catalogue-index markers");
    let rows: Vec<(String, String, Vec<String>)> = table
        .lines()
        .filter(|line| line.starts_with("| `"))
        .map(|line| {
            let cells: Vec<&str> = line.split('|').map(str::trim).collect();
            let states = cells[3].split(',').map(|state| state.trim().to_string()).collect();
            (cells[1].trim_matches('`').to_string(), cells[2].to_string(), states)
        })
        .collect();
    let catalogue: Vec<(String, String, Vec<String>)> = CATALOGUE
        .iter()
        .map(|entry| (entry.id.into(), entry.name.into(), entry.states.iter().map(|state| state.to_string()).collect()))
        .collect();
    assert_eq!(rows, catalogue, "docs/design/components.md and CATALOGUE differ; add the row in the same commit");
}

#[test]
fn every_reference_is_a_catalogued_state_cut_from_its_specimens_at_its_crop() {
    let manifest = references::manifest();
    assert_eq!(manifest.references.len(), 20);
    assert!(manifest.offline.blocked.iter().any(|url| url.starts_with("https://fonts.googleapis.com")), "the fonts were blocked");
    for reference in &manifest.references {
        let entry = entry(&reference.component).unwrap_or_else(|| panic!("{} is not in the catalogue", reference.id));
        assert!(entry.states.contains(&reference.state.as_str()), "{}", reference.id);
        assert!(entry.specimens.iter().any(|specimen| reference.specimen.contains(specimen)), "{}", reference.id);
        assert!([MIDNIGHT, FIELDNOTES].contains(&reference.theme.as_str()), "{}", reference.id);
        let (width, height) = image::image_dimensions(reference.path()).unwrap();
        let scaled = |points: f32| (points * reference.device_scale).round() as u32;
        assert_eq!((width, height), (scaled(reference.crop.width), scaled(reference.crop.height)), "{}", reference.id);
    }
}

#[test]
fn a_reference_is_found_by_component_state_theme_and_character_art() {
    let id = |component, state, theme, art| references::find(component, state, theme, art).map(|found| found.id.as_str());
    assert_eq!(id("block-wrapper", "rest", MIDNIGHT, true), Some("block-wrapper.rest.midnight"));
    // No reference has a theme of its own unless the manifest says so.
    assert_eq!(id("block-wrapper", "rest", FIELDNOTES, true), None);
    assert_eq!(id("shared-states", "offline", FIELDNOTES, true), Some("shared-states.offline.fieldnotes"));
    assert_eq!(id("shared-states", "offline", MIDNIGHT, true), Some("shared-states.offline.midnight"));
    assert_eq!(id("crew-avatar", "neutral", MIDNIGHT, true), Some("crew-avatar.neutral.midnight"));
    assert_eq!(id("crew-avatar", "neutral", MIDNIGHT, false), Some("crew-avatar.neutral.midnight.monogram"));
    assert_eq!(id("crew-avatar", "neutral", FIELDNOTES, false), None);
    assert_eq!(id("voyage-row", "rest", MIDNIGHT, true), Some("voyage-row.rest.midnight"));
    assert_eq!(id("illustration-slot", "voyage.atmosphere", FIELDNOTES, true), None);
}

#[test]
fn the_reference_panel_shows_the_manifest_image_or_no_reference() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-reference");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    let shown = |cx: &mut TestAppContext| {
        cx.run_until_parked();
        let mut visual = VisualTestContext::from_window(window.into(), cx);
        (visual.debug_bounds("reference-image").map(|bounds| bounds.size), visual.debug_bounds("no-reference").is_some())
    };

    // The Voyage row's is one row of the compact list.
    assert_eq!(shown(&mut cx), (Some(size(px(816.), px(40.))), false));

    // The block wrapper at rest has a Midnight one, drawn at its crop's size in points.
    window.update(&mut cx, |lab, window, cx| lab.show("block-wrapper", "rest", window, cx)).unwrap();
    assert_eq!(shown(&mut cx), (Some(size(px(676.), px(142.))), false));

    // And none in Fieldnotes.
    window.update(&mut cx, |lab, _, cx| lab.switch(|selection| selection.explicit.appearance = built_in(FIELDNOTES), cx)).unwrap();
    assert_eq!(shown(&mut cx), (None, true));
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_lab_controls_take_focus_and_press_from_the_keyboard() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-keyboard");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    cx.run_until_parked();
    let lab = window.entity(&cx).unwrap();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let focused = |visual: &mut VisualTestContext| visual.update(|window, cx| {
        let focused = window.focused(cx)?;
        lab.read(cx).controls.iter().find(|(_, handle)| **handle == focused).map(|(id, _)| id.to_string())
    });
    let press = |visual: &mut VisualTestContext, key: &'static str| {
        visual.simulate_keystrokes(key);
        visual.simulate_event(gpui::KeyUpEvent { keystroke: gpui::Keystroke::parse(key).unwrap() });
        visual.run_until_parked();
    };
    let (midnight, fieldnotes) = (format!("theme-{MIDNIGHT}"), format!("theme-{FIELDNOTES}"));
    let first = lab.read_with(&visual, |lab, _| lab.controls[midnight.as_str()].clone());
    visual.update(|window, cx| window.focus(&first, cx));
    visual.run_until_parked();
    assert!(visual.debug_bounds(Box::leak(format!("{midnight}-ring").into_boxed_str())).is_some(), "the focused control draws its ring");

    // Tab to Fieldnotes and press it with Space: the theme switches, and the picked control carries a check as well
    // as its colour.
    visual.simulate_keystrokes("tab");
    assert_eq!(focused(&mut visual), Some(fieldnotes.clone()));
    assert!(visual.debug_bounds(Box::leak(format!("{midnight}-check").into_boxed_str())).is_some());
    press(&mut visual, "space");
    assert_eq!(visual.update(|_, cx| lab.read(cx).theme(cx).appearance.manifest.id.clone()), FIELDNOTES);
    assert!(visual.debug_bounds(Box::leak(format!("{fieldnotes}-check").into_boxed_str())).is_some());
    assert!(visual.debug_bounds(Box::leak(format!("{midnight}-check").into_boxed_str())).is_none());

    // On along the toolbar to Reduce Motion, a labelled button, and Enter turns it on.
    for _ in 0..12 {
        if focused(&mut visual).as_deref() == Some("reduce-motion") {
            break;
        }
        visual.simulate_keystrokes("tab");
    }
    assert_eq!(focused(&mut visual).as_deref(), Some("reduce-motion"));
    press(&mut visual, "enter");
    assert!(visual.update(|_, cx| lab.read(cx).theme(cx).reduce_motion(cx)));
    let labelled = visual.update(|window, cx| {
        cx.global::<crate::labels::LabelBook>().find(window.window_handle().window_id(), gpui::Role::Button, "Reduce Motion: On").is_some()
    });
    assert!(labelled, "Reduce Motion is a button named for its state");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_theme_switch_in_the_lab_leaves_the_apps_appearance_as_it_was() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-app-appearance");
    cx.update(|cx| install(&dir, cx));
    let saved = fs::read(dir.join("appearance.json")).ok();
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    window.update(&mut cx, |lab, _, cx| {
        lab.switch(|selection| selection.explicit.appearance = built_in(FIELDNOTES), cx);
        lab.set_reduce_motion(true, cx);
    }).unwrap();
    cx.run_until_parked();

    let previewed = window.read_with(&cx, |lab, cx| (lab.theme(cx).appearance.manifest.id.clone(), lab.theme(cx).reduce_motion(cx))).unwrap();
    assert_eq!(previewed, (FIELDNOTES.into(), true), "the Lab previews Fieldnotes with Reduce Motion on");
    let app = cx.update(|cx| (theme::current(cx).appearance.manifest.id.clone(), cx.reduce_motion()));
    assert_eq!(app, (MIDNIGHT.into(), false), "the app still draws Midnight, Reduce Motion as it was");
    assert_eq!(fs::read(dir.join("appearance.json")).ok(), saved, "and its saved appearance is unchanged");
    fs::remove_dir_all(dir).unwrap();
}

/// A feed that fails the test if anything calls Fleet.
struct Panics;

impl Feed for Panics {
    fn poll(&mut self) -> Option<Delivery> {
        None
    }

    fn call(&mut self, call: Call) {
        panic!("a specimen called Fleet: {call:?}");
    }
}

#[test]
fn no_specimen_calls_fleet() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-no-fleet");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    window.update(&mut cx, |lab, _, _| lab.scope.feed = Rc::new(RefCell::new(Panics))).unwrap();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    for entry in CATALOGUE {
        for state in entry.states {
            window.update(&mut visual, |lab, window, cx| lab.show(entry.id, state, window, cx)).unwrap();
            visual.run_until_parked();
        }
    }
    // The action card's Approve, pressed: the card locks, and nothing goes out.
    window.update(&mut visual, |lab, window, cx| lab.show("action-card", "focused", window, cx)).unwrap();
    visual.run_until_parked();
    visual.simulate_keystrokes("cmd-enter");
    visual.run_until_parked();
    assert!(visual.update(|window, cx| cx.global::<crate::labels::LabelBook>().find(window.window_handle().window_id(), gpui::Role::Button, "Approving…").is_some()));
    fs::remove_dir_all(dir).unwrap();
}

/// The Lab in a window rendered by the Metal renderer, as the real app draws it.
struct Lab {
    cx: HeadlessAppContext,
    window: WindowHandle<DesignLab>,
    dir: PathBuf,
}

impl Lab {
    fn open(name: &str) -> Self {
        let mut cx = HeadlessAppContext::with_platform(
            Arc::new(gpui_apple::AppleTextSystem::new()),
            Arc::new(()),
            gpui_platform::current_headless_renderer,
        );
        let dir = scratch(name);
        cx.update(|cx| install(&dir, cx));
        let window = cx.open_window(size(px(1440.), px(900.)), |window, cx| cx.new(|cx| DesignLab::new(window, cx))).unwrap();
        cx.run_until_parked();
        Self { cx, window, dir }
    }

    fn update<R>(&mut self, change: impl FnOnce(&mut DesignLab, &mut Window, &mut Context<DesignLab>) -> R) -> R {
        let result = self.window.update(&mut self.cx, change).unwrap();
        self.cx.run_until_parked();
        result
    }

    fn read<R>(&mut self, read: impl FnOnce(&DesignLab, &App) -> R) -> R {
        self.window.read_with(&self.cx, read).unwrap()
    }

    /// What the native frame shows: the window drawn and rendered now, cropped to the frame's bounds.
    fn frame(&mut self) -> RgbaImage {
        self.cx.update_window(self.window.into(), |view, window, cx| {
            let image = render_now(window, cx).unwrap();
            let frame = view.downcast::<DesignLab>().unwrap().read(cx).frame.get();
            let pixels = |points: Pixels| (f32::from(points) * window.scale_factor()).round() as u32;
            let (x, y) = (pixels(frame.origin.x), pixels(frame.origin.y));
            let width = pixels(frame.size.width).min(image.width() - x);
            let height = pixels(frame.size.height).min(image.height() - y);
            image::imageops::crop_imm(&image, x, y, width, height).to_image()
        }).unwrap()
    }
}

impl Drop for Lab {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.dir).ok();
    }
}

#[test]
fn a_theme_switch_redraws_the_pick_in_place() {
    let mut lab = Lab::open("lab-theme");
    lab.update(|lab, window, cx| {
        lab.show("block-wrapper", "selected", window, cx);
        lab.set_width(Width::Fixed(768.), cx);
    });
    let (pick, native) = lab.read(|lab, _| (lab.pick, lab.native.entity_id()));
    let midnight = lab.frame();

    lab.update(|lab, _, cx| lab.switch(|selection| selection.explicit.appearance = built_in(FIELDNOTES), cx));
    assert_eq!(lab.read(|lab, cx| lab.theme(cx).appearance.manifest.id.clone()), FIELDNOTES);
    let fieldnotes = lab.frame();
    assert_eq!(lab.read(|lab, _| (lab.pick, lab.native.entity_id())), (pick, native), "the same pick, the same mounted component");
    assert_eq!(fieldnotes.dimensions(), midnight.dimensions());
    assert!(fieldnotes != midnight, "Fieldnotes draws the component differently");

    lab.update(|lab, _, cx| lab.switch(|selection| selection.explicit.appearance = built_in(MIDNIGHT), cx));
    assert!(lab.frame() == midnight, "and switching back draws it as it was");
}

#[test]
fn the_width_sizes_the_native_frame() {
    let mut lab = Lab::open("lab-width");
    lab.update(|lab, window, cx| lab.show("shared-states", "error", window, cx));
    let scale = lab.cx.update_window(lab.window.into(), |_, window, _| window.scale_factor()).unwrap();
    let sized = |points: f32| (points * scale) as u32;
    // 1440 points is wider than the stage beside the catalogue; the frame scrolls.
    assert_eq!(lab.read(|lab, cx| lab.frame_size(&theme::current(cx))), (1440., FRAME_HEIGHT));

    lab.update(|lab, _, cx| lab.set_width(Width::Fixed(1024.), cx));
    let laptop = lab.frame();
    assert_eq!(laptop.dimensions(), (sized(1024.), sized(FRAME_HEIGHT)));

    lab.update(|lab, _, cx| lab.set_width(Width::Fixed(widths()[3]), cx));
    let narrow = lab.frame();
    assert_eq!(narrow.dimensions(), (sized(360.), sized(FRAME_HEIGHT)));

    // Fit reference sizes the frame to the crop and the page's padding either side.
    lab.update(|lab, _, cx| lab.set_width(Width::Reference, cx));
    let padding = 2. * registry().host.layout["document_padding"];
    assert_eq!(lab.frame().dimensions(), (sized(448. + padding), sized(140. + padding)));

    // A crop grown by an outset, for a ring drawn past the component, sizes the frame to the component alone.
    lab.update(|lab, window, cx| lab.show("drag-resize", "grabbed", window, cx));
    assert_eq!(lab.frame().dimensions(), (sized(420. - 2. * 2. + padding), sized(62. - 2. * 2. + padding)));
}

#[test]
fn the_native_frames_area_scrolls_sideways_only_where_the_frame_is_wider_than_the_stage() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-scroll");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    window.update(&mut cx, |lab, window, cx| lab.show("block-wrapper", "rest", window, cx)).unwrap();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    visual.simulate_resize(size(px(1440.), px(900.)));
    let drawn = |visual: &mut VisualTestContext| {
        visual.run_until_parked();
        let area = visual.debug_bounds("native-scroll").expect("the native frame's area is drawn");
        let fades = ["native-fade-left", "native-fade-right"].map(|id| visual.debug_bounds(id).is_some());
        let most = window.read_with(visual, |lab, _| lab.native_scroll.max_offset().x).unwrap();
        (most, area.size.width, fades)
    };
    let stage = px(1440. - registry().host.layout["sidebar_width"] - 2. * registry().host.spacing["6"]);

    // 1440 points is wider than the stage: the area is held to the stage and scrolls by the rest, fading its right edge.
    let (most, shown, fades) = drawn(&mut visual);
    assert_eq!(shown, stage);
    assert_eq!(most, px(1440. + 2.) - stage);
    assert_eq!(fades, [false, true]);

    // Scrolled to the end, the right edge is in view: the fade moves to the left edge.
    window.update(&mut visual, |lab, _, cx| {
        lab.native_scroll.set_offset(gpui::point(-most, px(0.)));
        cx.notify();
    }).unwrap();
    assert_eq!(drawn(&mut visual).2, [true, false]);

    // 1024 fits: nothing to scroll to and no fade.
    window.update(&mut visual, |lab, _, cx| lab.set_width(Width::Fixed(1024.), cx)).unwrap();
    let (most, shown, fades) = drawn(&mut visual);
    assert_eq!((most, shown, fades), (px(0.), px(1024. + 2.), [false, false]));

    // Only the wider frame's caption says there is more to scroll to.
    assert_eq!(native_caption(1440., 480., 1150.), "Native · 1440 × 480 pt · scroll for the right edge");
    assert_eq!(native_caption(1024., 480., 1150.), "Native · 1024 × 480 pt");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_block_card_reflows_to_fit_the_narrowest_frame() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-narrow");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    window.update(&mut cx, |lab, window, cx| {
        lab.show("block-wrapper", "rest", window, cx);
        lab.set_width(Width::Fixed(widths()[3]), cx);
    }).unwrap();
    cx.run_until_parked();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let mut drawn = |selector: &'static str| visual.debug_bounds(selector).unwrap_or_else(|| panic!("{selector} is drawn"));
    let (frame, card) = (drawn("native-frame"), drawn("card-0"));
    assert_eq!(frame.size.width, px(360.));
    let inside = |outer: Bounds<Pixels>, inner: Bounds<Pixels>| {
        inner.left() >= outer.left() && inner.right() <= outer.right() && inner.top() >= outer.top() && inner.bottom() <= outer.bottom()
    };
    assert!(inside(frame, card), "the card fits the frame: {card:?} in {frame:?}");
    // Nothing in the header is pushed past the card, and it still reads handle, title, then Inspect.
    let (handle, title, inspect) = (drawn("handle-0"), drawn("title-0"), drawn("inspect-0"));
    for part in [handle, title, inspect] {
        assert!(inside(card, part), "{part:?} is inside the card {card:?}");
    }
    assert!(handle.right() <= title.left(), "the handle comes before the title");
    assert!(title.top() < inspect.top() || title.right() <= inspect.left(), "the title comes before Inspect");
    // The content stays in the card under the header, and reads in the description's order, the custom view last.
    let slot = drawn("slot-0");
    assert!(inside(card, slot) && inspect.bottom() <= slot.top(), "the content {slot:?} is in the card {card:?}, under the header");
    let parts = ["contrast-audit.status-0", "contrast-audit.summary-0", "frame-0"].map(&mut drawn);
    assert!(parts.iter().all(|part| inside(slot, *part)), "every part in the content: {parts:?} in {slot:?}");
    assert!(parts.windows(2).all(|pair| pair[0].bottom() <= pair[1].top()), "in the description's order: {parts:?}");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_block_card_is_spaced_as_the_host_wrapper_specimens_space_it() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-card");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    window.update(&mut cx, |lab, window, cx| lab.show("block-wrapper", "rest", window, cx)).unwrap();
    cx.run_until_parked();
    let theme = cx.update(|cx| theme::current(cx));
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let mut drawn = |selector: &'static str| visual.debug_bounds(selector).unwrap_or_else(|| panic!("{selector} is drawn"));
    let (card, slot, inspect) = (drawn("card-0"), drawn("slot-0"), drawn("inspect-0"));
    // Studies A1 and A2: the card `p-4 space-y-3`, inside its hairline; the header as tall as its tallest action.
    let edge = theme.layout("hairline") + theme.space("4");
    assert_eq!(slot.left() - card.left(), edge, "{slot:?} in {card:?}");
    assert_eq!(card.right() - slot.right(), edge);
    assert_eq!(card.bottom() - slot.bottom(), edge);
    assert_eq!(inspect.top() - card.top(), edge);
    assert_eq!(slot.top() - inspect.bottom(), theme.space("3"));
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn drag_and_resize_frames_the_block_it_acts_on() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-drag-frame");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    // The crop starts at the frame's top-left, so the block in the state is the first the page draws. The aimed
    // state needs the block above it too, for its landing line.
    for state in ["handle-focused", "grabbed", "resizing"] {
        window.update(&mut cx, |lab, window, cx| lab.show("drag-resize", state, window, cx)).unwrap();
        cx.run_until_parked();
        let mut visual = VisualTestContext::from_window(window.into(), &cx);
        assert!(visual.debug_bounds("frame-0").is_some(), "{state}: the audit, with its custom view, is first");
    }
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_content_focused_state_focuses_the_content_and_the_resizing_state_holds_no_live_gesture() {
    use crate::plugin_host::page::Page;
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-focus-states");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    let show = |state: &str, cx: &mut TestAppContext| {
        let component = if state == "content-focused" { "block-wrapper" } else { "drag-resize" };
        window.update(cx, |lab, window, cx| lab.show(component, state, window, cx)).unwrap();
        cx.run_until_parked();
        window.update(cx, |lab, _, _| lab.native.clone().downcast::<Page>().unwrap()).unwrap()
    };

    let page = show("content-focused", &mut cx);
    let (content, frame) = cx.read(|cx| {
        let block = page.read(cx).blocks[0].read(cx);
        (block.content.clone(), block.frame.clone())
    });
    let focused = window.update(&mut cx, |_, window, _| (content.is_focused(window), frame.is_focused(window))).unwrap();
    assert_eq!(focused, (true, false), "the plugin's content has focus, not the frame round it");

    // The strip is focused and the block selected, as a resize shows, with nothing in progress for a stray release
    // or pointer move to finish.
    let page = show("resizing", &mut cx);
    let (gesture, selected, audit, resize) = cx.read(|cx| {
        let page = page.read(cx);
        (page.gesture.clone(), page.selected, page.blocks[0].entity_id(), page.blocks[0].read(cx).resize.clone())
    });
    assert_eq!((gesture, selected), (None, Some(audit)));
    assert!(window.update(&mut cx, |_, window, _| resize.is_focused(window)).unwrap());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_block_shows_as_the_spatial_specimens_draw_it_when_its_handle_is_focused_and_when_it_is_held() {
    let mut lab = Lab::open("lab-held");
    let (theme, scale) = lab.cx.update_window(lab.window.into(), |_, window, cx| (theme::current(cx), window.scale_factor())).unwrap();
    let rgb = |role: &str| {
        let gpui::Rgba { r, g, b, .. } = theme.color(role).to_rgb();
        [r, g, b].map(|channel| (channel * 255.).round() as i32)
    };
    let inset = registry().host.layout["document_padding"];
    // In the card's header, left of the handle's gutter; and one point above the card, clear of its corner.
    let mut at = |state: &str, x: f32, y: f32| {
        lab.update(|lab, window, cx| lab.show("drag-resize", state, window, cx));
        let pixel = lab.frame().get_pixel(((inset + x) * scale) as u32, ((inset + y) * scale) as u32).0;
        [pixel[0], pixel[1], pixel[2]].map(i32::from)
    };
    let near = |seen: [i32; 3], role: &str| seen.iter().zip(rgb(role)).all(|(a, b)| (a - b).abs() <= 2);
    let (focused, above_focused) = (at("handle-focused", 6., 20.), at("handle-focused", 40., -1.));
    let focused_edge = at("handle-focused", 40., 0.25);
    let (held, above_held) = (at("grabbed", 6., 20.), at("grabbed", 40., -1.));
    // The ring is drawn wholly outside the card, as `ring-2` is: its outermost point, then the card's own top edge.
    let (ring_outer, card_edge) = (at("grabbed", 40., 0.25 - registry().host.accessibility.focus_ring_width), at("grabbed", 40., 0.25));
    assert!(near(focused, "hover"), "a focused handle reveals the card as hover does: {focused:?}");
    assert!(near(above_focused, "window"), "with no ring round the card: {above_focused:?}");
    assert!(near(focused_edge, "hover"), "and no border: the specimens' cards have none: {focused_edge:?}");
    assert!(near(held, "elevated"), "a held card is elevated: {held:?}");
    assert!(near(above_held, "primary"), "in a primary ring: {above_held:?}");
    assert!(near(ring_outer, "primary"), "as wide as the focus ring outside the card: {ring_outer:?}");
    assert!(near(card_edge, "elevated"), "with no border inside it: {card_edge:?}");
}

#[test]
fn the_hover_state_puts_the_pointer_over_the_card_and_pointer_held_holds_it_by_the_pointer() {
    use crate::plugin_host::page::{Gesture, Page, Spot};
    let mut lab = Lab::open("lab-hover-held");
    let (theme, scale) = lab.cx.update_window(lab.window.into(), |_, window, cx| (theme::current(cx), window.scale_factor())).unwrap();
    let near = |seen: [i32; 3], role: &str| {
        let gpui::Rgba { r, g, b, .. } = theme.color(role).to_rgb();
        seen.iter().zip([r, g, b]).all(|(a, b)| (a - (b * 255.).round() as i32).abs() <= 2)
    };
    let inset = registry().host.layout["document_padding"];
    // The page, whether its handle has focus, and a pixel in the card's header left of the handle's gutter.
    let mut show = |state: &str, x: f32, y: f32| {
        lab.update(|lab, window, cx| lab.show("drag-resize", state, window, cx));
        let frame = lab.frame();
        // The hover state moves the pointer on the platform's next frame, which a headless window never asks for,
        // so the test makes the same move once the page has laid the block out.
        if state == "hover" {
            lab.update(|lab, window, cx| {
                let block = lab.native.clone().downcast::<Page>().unwrap().read(cx).laid_out(0).expect("the block is laid out");
                let over = gpui::MouseMoveEvent { position: block.center(), ..Default::default() };
                window.dispatch_event(gpui::PlatformInput::MouseMove(over), cx);
            });
        }
        let frame = if state == "hover" { lab.frame() } else { frame };
        let pixel = frame.get_pixel(((inset + x) * scale) as u32, ((inset + y) * scale) as u32).0;
        lab.update(|lab, window, cx| {
            let page = lab.native.clone().downcast::<Page>().unwrap();
            let page = page.read(cx);
            (page.gesture.clone(), page.blocks[0].read(cx).handle.is_focused(window), [pixel[0], pixel[1], pixel[2]].map(i32::from))
        })
    };
    let (gesture, focused, hovered) = show("hover", 6., 20.);
    assert_eq!((gesture, focused), (None, false), "nothing is held or focused: the pointer alone reveals the card");
    assert!(near(hovered, "hover"), "the card under the pointer: {hovered:?}");
    let (gesture, focused, above) = show("pointer-held", 40., -1.);
    assert!(matches!(gesture, Some(Gesture::Move { from: Spot { index: 0, .. }, pointer: true, .. })), "held by the pointer: {gesture:?}");
    assert!(focused, "its handle has focus, as a press on it leaves it");
    assert!(near(above, "primary"), "in a primary ring: {above:?}");
}

#[test]
fn a_card_is_drawn_from_its_card_roles_borderless_in_midnight_and_elevated_in_a_divider_border_under_a_sidebar_header_in_fieldnotes() {
    let mut lab = Lab::open("lab-card-roles");
    let inset = registry().host.layout["document_padding"];
    // The card's left padding, clear of the handle's gutter, from its top down past the header; and its top edge.
    let mut at = |id: &'static str| {
        lab.update(|lab, window, cx| {
            lab.switch(|selection| selection.explicit.appearance = built_in(id), cx);
            lab.show("block-wrapper", "rest", window, cx);
        });
        let (theme, scale) = lab.cx.update_window(lab.window.into(), |view, window, cx| (view.downcast::<DesignLab>().unwrap().read(cx).theme(cx), window.scale_factor())).unwrap();
        let frame = lab.frame();
        let pixel = |x: f32, y: f32| {
            let pixel = frame.get_pixel(((inset + x) * scale) as u32, ((inset + y) * scale) as u32).0;
            [pixel[0], pixel[1], pixel[2]].map(i32::from)
        };
        let near = move |seen: [i32; 3], role: &str| {
            let gpui::Rgba { r, g, b, .. } = theme.color(role).to_rgb();
            seen.iter().zip([r, g, b]).all(|(a, b)| (a - (b * 255.).round() as i32).abs() <= 2)
        };
        let column = (4..240).map(|y| pixel(6., y as f32 / 2.)).collect::<Vec<_>>();
        (column, pixel(40., 0.25), near)
    };
    let (column, edge, near) = at(MIDNIGHT);
    assert!(column.iter().all(|seen| near(*seen, "sidebar")) && near(edge, "sidebar"), "Midnight keeps A1's card, its fill alone: {column:?} {edge:?}");
    let (column, edge, near) = at(FIELDNOTES);
    assert!(near(edge, "divider"), "a Fieldnotes card is in a divider border: {edge:?}");
    let rule = column.iter().position(|seen| !near(*seen, "sidebar")).expect("the header ends");
    assert!(rule >= 40, "the header strip holds the header: it ends {}pt down", rule as f32 / 2. + 2.);
    assert!(near(column[rule], "divider"), "under a divider rule: {:?}", column[rule]);
    assert!(near(column[rule + 4], "elevated"), "and the card is elevated below it: {:?}", column[rule + 4]);
}

#[test]
fn inspect_keeps_a_divider_edge_on_a_held_card_and_holds_the_selection_fill_while_its_inspector_is_open() {
    let mut lab = Lab::open("lab-inspect");
    lab.update(|lab, _, cx| lab.set_width(Width::Fixed(1024.), cx));
    // A point on Inspect's left edge, at its middle, and one inside it, clear of its words.
    let mut at = |component: &str, state: &str| {
        lab.update(|lab, window, cx| lab.show(component, state, window, cx));
        lab.cx.update_window(lab.window.into(), |_, window, cx| {
            let theme = theme::current(cx);
            let inspect = cx.global::<crate::labels::LabelBook>()
                .find(window.window_handle().window_id(), gpui::Role::Button, "Inspect Midnight contrast audit").unwrap().bounds;
            let image = render_now(window, cx).unwrap();
            let pixel = |x: Pixels, y: Pixels| {
                let at = |points: Pixels| (f32::from(points) * window.scale_factor()) as u32;
                let pixel = image.get_pixel(at(x), at(y)).0;
                [pixel[0], pixel[1], pixel[2]].map(i32::from)
            };
            let near = |seen: [i32; 3], role: &str| {
                let gpui::Rgba { r, g, b, .. } = theme.color(role).to_rgb();
                seen.iter().zip([r, g, b]).all(|(a, b)| (a - (b * 255.).round() as i32).abs() <= 2)
            };
            let (edge, fill) = (pixel(inspect.left() + px(0.5), inspect.center().y), pixel(inspect.left() + px(4.), inspect.top() + px(4.)));
            (near(edge, "divider"), ["elevated", "selection"].map(|role| near(fill, role)), edge, fill)
        }).unwrap()
    };
    let (edge, [elevated, _], seen, _) = at("drag-resize", "grabbed");
    assert!(edge, "on a held card Inspect keeps its divider edge: {seen:?}");
    assert!(elevated, "and the card's elevated fill");
    let (edge, [_, selection], _, fill) = at("block-wrapper", "inspecting");
    assert!(edge && selection, "open, it holds the selection fill: {fill:?}");
}

#[test]
fn an_on_control_reads_in_primary_edged_in_primary_and_fit_reference_keeps_its_place_without_a_reference() {
    let mut lab = Lab::open("lab-toggles");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.appearance = built_in(FIELDNOTES), cx);
        lab.show("crew-avatar", "neutral", window, cx);
    });
    // Each control's bounds by name, and the role nearest a point on its left edge at its middle and one inside it.
    let look = |lab: &mut Lab| lab.cx.update_window(lab.window.into(), |view, window, cx| {
        let theme = view.downcast::<DesignLab>().unwrap().read(cx).theme(cx);
        let image = render_now(window, cx).unwrap();
        let book = cx.global::<crate::labels::LabelBook>();
        let id = window.window_handle().window_id();
        let pixel = |x: Pixels, y: Pixels| {
            let at = |points: Pixels| (f32::from(points) * window.scale_factor()) as u32;
            let pixel = image.get_pixel(at(x), at(y)).0;
            [pixel[0], pixel[1], pixel[2]].map(i32::from)
        };
        let role = |seen: [i32; 3]| ["primary", "divider", "selection", "elevated", "sidebar"].into_iter().find(|role| {
            let gpui::Rgba { r, g, b, .. } = theme.color(role).to_rgb();
            seen.iter().zip([r, g, b]).all(|(a, b)| (a - (b * 255.).round() as i32).abs() <= 2)
        });
        ["1440", "768", "Fit reference"].map(|name| {
            let bounds = book.find(id, gpui::Role::Button, name).unwrap_or_else(|| panic!("{name} is drawn")).bounds;
            (bounds, role(pixel(bounds.left() + px(0.5), bounds.center().y)), role(pixel(bounds.left() + px(4.), bounds.top() + px(4.))))
        })
    }).unwrap();
    let [_, _, fitting] = look(&mut lab);
    assert_eq!((fitting.1, fitting.2), (Some("divider"), Some("elevated")), "Fit reference, with a reference to fit");
    lab.update(|lab, window, cx| lab.show("block-wrapper", "rest", window, cx));
    let [picked, other, fit] = look(&mut lab);
    assert_eq!((picked.1, picked.2), (Some("primary"), Some("selection")), "the picked width, on: a primary edge on the selection");
    assert_eq!((other.1, other.2), (Some("divider"), Some("elevated")), "an unpicked one");
    // Fieldnotes has no block-wrapper reference: Fit reference stays where it was, recessed on the toolbar.
    assert_eq!(fit.0, fitting.0, "Fit reference keeps its place");
    assert_eq!((fit.1, fit.2), (Some("divider"), Some("sidebar")));
}

#[test]
fn a_block_at_rest_draws_no_divider_line_under_it() {
    let mut lab = Lab::open("lab-no-rule");
    lab.update(|lab, window, cx| lab.show("block-wrapper", "rest", window, cx));
    let theme = lab.cx.update(|cx| theme::current(cx));
    let gpui::Rgba { r, g, b, .. } = theme.color("divider").to_rgb();
    let divider = [r, g, b].map(|c| (c * 255.).round() as i32);
    let frame = lab.frame();
    // A rule is a row that is the divider colour across most of the frame.
    let rules = (0..frame.height()).filter(|&y| {
        let on = (0..frame.width()).filter(|&x| {
            let pixel = frame.get_pixel(x, y).0;
            (0..3).all(|c| (i32::from(pixel[c]) - divider[c]).abs() <= 2)
        }).count();
        on as u32 > frame.width() / 2
    }).count();
    assert_eq!(rules, 0, "the strip under a block shows nothing at rest");
}

#[test]
fn each_state_draws_differently() {
    let mut lab = Lab::open("lab-state");
    for component in ["block-wrapper", "shared-states", "drag-resize"] {
        let states = entry(component).unwrap().states;
        let drawn: Vec<RgbaImage> = states.iter().map(|state| {
            lab.update(|lab, window, cx| lab.show(component, state, window, cx));
            lab.frame()
        }).collect();
        for (a, first) in drawn.iter().enumerate() {
            for (b, second) in drawn.iter().enumerate().skip(a + 1) {
                assert!(first != second, "{component} draws {} and {} alike", states[a], states[b]);
            }
        }
    }
}

#[test]
fn reduce_motion_draws_the_poster_in_place_of_the_motion() {
    let mut lab = Lab::open("lab-motion");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.crew = pack(CREW_A), cx);
        lab.show("crew-avatar", "working", window, cx);
    });
    // One frame of the Lab per frame of the motion, each caught halfway through its turn.
    let step = lab.read(|lab, cx| lab.theme(cx).crew("first-mate", "working").art.unwrap().frame);
    lab.cx.advance_clock(step / 2);
    let mut moving = Vec::new();
    for _ in 0..6 {
        moving.push(lab.frame());
        lab.cx.advance_clock(step);
    }
    for (a, first) in moving.iter().enumerate() {
        assert!(moving[a + 1..].iter().all(|later| later != first), "frame {a} of the motion was caught twice");
    }
    lab.update(|lab, _, cx| lab.set_reduce_motion(true, cx));
    let still = lab.frame();
    assert!(moving.iter().all(|frame| *frame != still), "the poster, not a frame of the motion");
    // What it draws is the poster: the art is fitted whole and centred, so the avatar's centre is the poster's.
    let poster = image::open(concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/test-pattern/test-pattern-crew-a/first-mate-working-poster.png"))
        .unwrap().to_rgba8();
    let want = *poster.get_pixel(poster.width() / 2, poster.height() / 2);
    let drawn = lab.cx.update_window(lab.window.into(), |_, window, cx| {
        let image = render_now(window, cx).unwrap();
        let book = cx.global::<crate::labels::LabelBook>();
        let avatar = book.find(window.window_handle().window_id(), gpui::Role::Image, "First mate").unwrap().bounds;
        let pixels = |points: Pixels| (f32::from(points) * window.scale_factor()).round() as u32;
        *image.get_pixel(pixels(avatar.center().x), pixels(avatar.center().y))
    }).unwrap();
    let near = want.0.iter().zip(drawn.0).all(|(a, b)| a.abs_diff(b) <= 8);
    assert!(near, "the avatar's centre is {drawn:?}, the poster's {want:?}");
    // The poster stays put: it draws the same however long the Lab is open.
    lab.cx.advance_clock(Duration::from_millis(500));
    assert!(lab.frame() == still);
}

#[test]
fn the_still_and_the_motion_draw_in_one_box_inside_the_avatars_rounded_border() {
    let mut lab = Lab::open("lab-avatar-box");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.crew = pack(CREW_A), cx);
        lab.show("crew-avatar", "working", window, cx);
    });
    let window = lab.read(|lab, cx| lab.theme(cx).color("window"));
    let window = window.to_rgb();
    let window = [window.r, window.g, window.b].map(|channel| (channel * 255.).round() as u8);
    // Where the art lies along the avatar's middle row, and what is drawn just inside its frame's top-left corner.
    let look = |lab: &mut Lab| lab.cx.update_window(lab.window.into(), |_, window_, cx| {
        let image = render_now(window_, cx).unwrap();
        let book = cx.global::<crate::labels::LabelBook>();
        let avatar = book.find(window_.window_handle().window_id(), gpui::Role::Image, "First mate").unwrap().bounds;
        let pixels = |points: Pixels| (f32::from(points) * window_.scale_factor()).round() as u32;
        let row = pixels(avatar.center().y);
        let inside = pixels(avatar.left() + px(2.))..pixels(avatar.right() - px(2.));
        let art: Vec<u32> = inside.filter(|&x| image.get_pixel(x, row).0[..3].iter().zip(window).any(|(a, b)| a.abs_diff(b) > 8)).collect();
        let corner = *image.get_pixel(pixels(avatar.left() + px(1.)), pixels(avatar.top() + px(1.)));
        ((art[0], art[art.len() - 1]), corner)
    }).unwrap();
    let (moving, moving_corner) = look(&mut lab);
    lab.update(|lab, _, cx| lab.set_reduce_motion(true, cx));
    let (still, still_corner) = look(&mut lab);
    assert_eq!(moving, still, "the motion spans {moving:?} of the avatar's middle row, the still {still:?}");
    // The art's own light edge never reaches the frame's rounded corner.
    let poster = image::open(concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/test-pattern/test-pattern-crew-a/first-mate-working-poster.png"))
        .unwrap().to_rgba8();
    let edge = *poster.get_pixel(1, poster.height() / 2);
    for corner in [moving_corner, still_corner] {
        let far = edge.0[..3].iter().zip(corner.0).any(|(a, b)| a.abs_diff(b) > 24);
        assert!(far, "the frame's corner draws {corner:?}, the art's edge {edge:?}");
    }
}

/// The avatar honours the crew pack's `fit` in the square frame the host owns. Test pattern A is 3:4 portrait art:
/// contained, it is drawn whole and the frame's sides show the window; covered, it spans the frame and is clipped top
/// and bottom. A pack that names no fit is contained.
#[test]
fn the_avatar_contains_or_covers_its_art_as_the_crew_pack_declares() {
    let mut lab = Lab::open("lab-avatar-fit");
    let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("design/fixtures/test-pattern").join(CREW_A);
    let mut span = |fit: Option<&str>| {
        let id = format!("crew-fit-{}", fit.unwrap_or("absent"));
        let dir = lab.dir.join(&id);
        fs::create_dir_all(&dir).unwrap();
        for entry in fs::read_dir(&source).unwrap() {
            let entry = entry.unwrap();
            fs::copy(entry.path(), dir.join(entry.file_name())).unwrap();
        }
        let mut manifest: serde_json::Value = serde_json::from_slice(&fs::read(dir.join("pack.json")).unwrap()).unwrap();
        manifest["id"] = id.clone().into();
        manifest["assets"].as_object_mut().unwrap().values_mut().for_each(|asset| drop(asset.as_object_mut().unwrap().remove("fit")));
        if let Some(fit) = fit {
            manifest["fit"] = fit.into();
        }
        fs::write(dir.join("pack.json"), serde_json::to_vec(&manifest).unwrap()).unwrap();
        lab.update(|lab, window, cx| {
            theme::import(&dir, cx).unwrap();
            lab.switch(|selection| selection.explicit.crew = pack(&id), cx);
            lab.show("crew-avatar", "neutral", window, cx);
        });
        let window = lab.read(|lab, cx| lab.theme(cx).color("window")).to_rgb();
        let window = [window.r, window.g, window.b].map(|channel| (channel * 255.).round() as u8);
        lab.cx.update_window(lab.window.into(), |_, window_, cx| {
            let image = render_now(window_, cx).unwrap();
            let book = cx.global::<crate::labels::LabelBook>();
            let avatar = book.find(window_.window_handle().window_id(), gpui::Role::Image, "First mate").unwrap().bounds;
            let pixels = |points: Pixels| (f32::from(points) * window_.scale_factor()).round() as u32;
            let row = pixels(avatar.center().y);
            let inside = pixels(avatar.left() + px(2.))..pixels(avatar.right() - px(2.));
            let width = inside.len();
            let art = inside.filter(|&x| image.get_pixel(x, row).0[..3].iter().zip(window).any(|(a, b)| a.abs_diff(b) > 8)).count();
            art as f32 / width as f32
        }).unwrap()
    };
    let (contain, cover, absent) = (span(Some("contain")), span(Some("cover")), span(None));
    assert!(contain < 0.85, "contained 3:4 art leaves the frame's sides to the window: {contain}");
    assert!(cover > 0.98, "covered art spans the frame: {cover}");
    assert_eq!(absent, contain, "no fit is contain");
}

/// The shipped crew's portraits drawn at each avatar size: each frame is the size asked for, and what the art covers
/// in it is the portrait's own opaque box, contained in the frame's inner box and scaled with it.
#[test]
fn the_crew_portraits_are_contained_at_every_avatar_size() {
    let mut lab = Lab::open("lab-portraits");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.crew = Some(portraits::shipped()), cx);
        lab.show("crew-portraits", "window", window, cx);
    });
    let (window, hairline, radius) = lab.read(|lab, cx| {
        let theme = lab.theme(cx);
        (theme.color("window").to_rgb(), f32::from(theme.layout("hairline")), f32::from(theme.length("radius-md")))
    });
    let window = [window.r, window.g, window.b].map(|channel| (channel * 255.).round() as u8);
    let source = Path::new(theme::BUILT_IN).join(theme::BUILT_IN_CREWS[0]);
    for role in registry().crew.roles.keys() {
        let png = image::open(source.join(format!("{role}.neutral.png"))).unwrap().to_rgba8();
        let found = portraits::alignment(png.width(), png.height(), |x, y| png.get_pixel(x, y).0[3]).unwrap().opaque;
        let name = registry().crew.roles[role].name.clone();
        lab.cx.update_window(lab.window.into(), |_, window_, cx| {
            let image = render_now(window_, cx).unwrap();
            let scale = window_.scale_factor();
            let book = cx.global::<crate::labels::LabelBook>();
            let avatars: Vec<_> = book.drawn(window_.window_handle().window_id()).iter()
                .filter(|drawn| drawn.role == gpui::Role::Image && drawn.name == name).collect();
            assert_eq!(avatars.len(), portraits::SIDES.len(), "{role}");
            for (avatar, side) in avatars.into_iter().zip(portraits::SIDES) {
                let bounds = avatar.bounds;
                assert_eq!((f32::from(bounds.size.width), f32::from(bounds.size.height)), (side, side), "{role}");
                assert_eq!(avatar.shown, bounds, "{role} at {side} is drawn whole");
                // Where the art differs from the window inside the frame's border, in device pixels, leaving out the
                // corners the frame's radius draws into.
                let device = |points: f32| (points * scale).round() as u32;
                let (left, top) = (f32::from(bounds.left()) + hairline, f32::from(bounds.top()) + hairline);
                let inner = side - 2. * hairline;
                let near = |at: u32, from: f32| at < device(from + radius) || at >= device(from + inner - radius);
                let (mut min, mut max) = ((u32::MAX, u32::MAX), (0, 0));
                for y in device(top)..device(top + inner) {
                    for x in device(left)..device(left + inner) {
                        if near(x, left) && near(y, top) {
                            continue;
                        }
                        if image.get_pixel(x, y).0[..3].iter().zip(window).any(|(a, b)| a.abs_diff(b) > 24) {
                            min = (min.0.min(x), min.1.min(y));
                            max = (max.0.max(x + 1), max.1.max(y + 1));
                        }
                    }
                }
                let to = inner / png.width() as f32 * scale;
                let expect = [
                    left * scale + found.left() * to,
                    top * scale + found.top() * to,
                    left * scale + found.right() * to,
                    top * scale + found.bottom() * to,
                ];
                let drawn = [min.0, min.1, max.0, max.1].map(|edge| edge as f32);
                // Outward, no further than sampling blurs the edge; inward, a little more, as the corners left out
                // may hold the art's outermost pixels at the smallest sizes.
                for (at, edge) in ["left", "top", "right", "bottom"].iter().enumerate() {
                    let outward = if at < 2 { expect[at] - drawn[at] } else { drawn[at] - expect[at] };
                    assert!((-3.5..=1.5).contains(&outward), "{role} at {side}: the art's {edge} is at {}, its opaque box at {}", drawn[at], expect[at]);
                }
            }
        }).unwrap();
    }
}

/// Each portrait draws from a copy resampled to its frame's device pixels, not from the full-size art.
#[test]
fn the_crew_portraits_draw_at_their_frames_pixel_size() {
    let mut lab = Lab::open("lab-portraits-renditions");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.crew = Some(portraits::shipped()), cx);
        lab.show("crew-portraits", "window", window, cx);
    });
    lab.cx.update_window(lab.window.into(), |view, window, cx| {
        render_now(window, cx).unwrap();
        let scale = window.scale_factor();
        let theme = view.downcast::<DesignLab>().unwrap().read(cx).theme(cx);
        let hairline = f32::from(theme.layout("hairline"));
        let renditions = cx.global::<crate::theme_proof::Renditions>();
        for role in registry().crew.roles.keys() {
            let art = theme.crew(role, "neutral").art.unwrap();
            for side in portraits::SIDES {
                let (width, height) = crate::theme_proof::drawn_pixels(art.width, art.height, art.fit, side - 2. * hairline, scale);
                assert!(width as f32 <= side * scale && height as f32 <= side * scale, "{role} at {side}");
                let drawn = renditions.get(&art.still, width, height).unwrap_or_else(|| panic!("{role} at {side} has no {width}x{height} rendition"));
                let size = drawn.size(0);
                assert_eq!((size.width.0 as u32, size.height.0 as u32), (width, height), "{role} at {side}");
            }
        }
    }).unwrap();
}

/// At the narrowest width the portrait grid wraps, so no role runs off the frame's side, and it scrolls down to the
/// roles below the frame's foot.
#[test]
fn the_crew_portraits_reach_every_role_at_the_narrowest_width() {
    let mut lab = Lab::open("lab-portraits-narrow");
    lab.update(|lab, window, cx| {
        lab.switch(|selection| selection.explicit.crew = Some(portraits::shipped()), cx);
        lab.show("crew-portraits", "window", window, cx);
        lab.set_width(Width::Fixed(widths()[3]), cx);
    });
    // Each role's avatars, as drawn and as the frame lets them show, and the frame.
    let drawn = |lab: &mut Lab| lab.cx.update_window(lab.window.into(), |view, window, cx| {
        render_now(window, cx).unwrap();
        let frame = view.downcast::<DesignLab>().unwrap().read(cx).frame.get();
        let book = cx.global::<crate::labels::LabelBook>();
        let drawn = book.drawn(window.window_handle().window_id());
        let avatars: Vec<Vec<(Bounds<Pixels>, Bounds<Pixels>)>> = registry().crew.roles.values().map(|role| {
            drawn.iter().filter(|drawn| drawn.role == gpui::Role::Image && drawn.name == role.name)
                .map(|drawn| (drawn.bounds, drawn.shown)).collect()
        }).collect();
        (frame, avatars)
    }).unwrap();
    let (frame, avatars) = drawn(&mut lab);
    for (role, avatars) in registry().crew.roles.keys().zip(&avatars) {
        assert_eq!(avatars.len(), portraits::SIDES.len(), "{role}");
        for (bounds, _) in avatars {
            assert!(bounds.left() >= frame.left() && bounds.right() <= frame.right(), "{role} runs off the frame's side");
        }
    }
    let last = |avatars: &[Vec<(Bounds<Pixels>, Bounds<Pixels>)>]| *avatars.last().unwrap().last().unwrap();
    assert!(last(&avatars).0.bottom() > frame.bottom(), "the last role starts below the frame's foot");

    lab.update(|_, window, cx| {
        let over = frame.center();
        window.dispatch_event(gpui::PlatformInput::MouseMove(gpui::MouseMoveEvent { position: over, ..Default::default() }), cx);
        let down = gpui::ScrollDelta::Pixels(gpui::point(px(0.), -frame.size.height * 4.));
        window.dispatch_event(gpui::PlatformInput::Scroll(gpui::ScrollEvent { position: over, delta: down, ..Default::default() }), cx);
    });
    let (frame, avatars) = drawn(&mut lab);
    let (bounds, shown) = last(&avatars);
    assert_eq!(shown, bounds, "scrolled down, the last role's largest avatar shows whole");
    assert!(bounds.bottom() <= frame.bottom());
}

#[test]
fn the_comparator_scores_a_known_pair() {
    let dir = scratch("lab-golden");
    let golden = Path::new(GOLDEN);
    let boxes: Vec<[f32; 4]> = serde_json::from_slice(&fs::read(golden.join("boxes.json")).unwrap()).unwrap();
    assert_eq!(boxes, [[10., 2., 4., 4.]]);
    let score = compare::run(&golden.join("reference.png"), 2., &golden.join("native.png"), 2., &boxes, &dir.join("diff.png")).unwrap();
    // 16 by 8 points at scale 2. The text box, grown by 2 points, masks the right half; of the 256 pixels left, the
    // 8 by 8 block of the wrong colour differs, and fills a quarter of the first 8-point cell. The white glyph in the
    // box changes its mean colour, so the box is listed, though it is not scored.
    assert_eq!(score, compare::Score {
        score: 75.,
        layout_colour: compare::LayoutColour { compared: 256, different: 64 },
        text: compare::Text { boxes: 1, pixels: 256, different: 64, ink_differs: vec![[10., 2., 4., 4.]] },
        regions: vec![[0., 0., 8., 8.]],
        explained: Default::default(),
        diff: Some(dir.join("diff.png")),
    });
    assert!(image::image_dimensions(dir.join("diff.png")).is_ok());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_comparator_skips_what_lies_outside_the_component_and_lists_the_ink_muted_substitution_apart() {
    let dir = scratch("lab-outside");
    // Two 8-point cells at scale 1. The left one is ink-muted as the specimens draw it; the right one is black, with
    // its top row outside the component's rounded corner, so transparent.
    let reference = RgbaImage::from_fn(16, 8, |x, y| match (x, y) {
        (0..8, _) => image::Rgba([0x71, 0x84, 0x94, 255]),
        (_, 0) => image::Rgba([0, 0, 0, 0]),
        _ => image::Rgba([0, 0, 0, 255]),
    });
    // Natively the left is ink-muted as the registry has it, and the right is white.
    let native = RgbaImage::from_fn(16, 8, |x, _| if x < 8 { image::Rgba([0x8F, 0xA3, 0xB3, 255]) } else { image::Rgba([255; 4]) });
    reference.save(dir.join("reference.png")).unwrap();
    native.save(dir.join("native.png")).unwrap();
    let score = compare::run(&dir.join("reference.png"), 1., &dir.join("native.png"), 1., &[], &dir.join("diff.png")).unwrap();
    // The 8 transparent pixels are not compared. The 64 ink-muted ones are explained, not different; the 56 white
    // ones differ.
    assert_eq!(score.layout_colour, compare::LayoutColour { compared: 120, different: 56 });
    assert_eq!(score.score, 53.3);
    assert_eq!(score.regions, [[8., 0., 8., 8.]]);
    assert_eq!(score.explained.keys().collect::<Vec<_>>(), ["ink-muted"]);
    assert_eq!(score.explained["ink-muted"], compare::Explained { pixels: 64, ink: vec![], regions: vec![[0., 0., 8., 8.]] });
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_centred_cover_keeps_the_voyage_safe_area_in_the_boxes_wide_enough_for_it() {
    use crate::theme_proof::cover_crop;
    use illustrations::{banner_art, holds_safe_area, safe_area, thumbnail_art};
    let source = size(2400., 800.);
    let near = |found: f32, wanted: f32| (found - wanted).abs() < 0.05;
    assert_eq!(safe_area(source), gpui::Bounds::new(gpui::point(400., 60.), size(1600., 680.)));

    // 10A's banner is about 471 by 144 at 1440 points and 298 by 144 at 1024: a cover shows the full width at 1440 and
    // the full height at 1024, and both keep the safe area.
    let wide = banner_art(1440.);
    assert!(near(wide.width, 471.08) && wide.height == 144., "{wide:?}");
    let shown = cover_crop(source, wide);
    assert!(near(shown.origin.x, 0.) && near(shown.origin.y, 33.19) && near(shown.size.height, 733.63), "{shown:?}");
    let laptop = banner_art(1024.);
    assert!(near(laptop.width, 297.75), "{laptop:?}");
    let shown = cover_crop(source, laptop);
    assert!(near(shown.origin.x, 372.92) && near(shown.size.width, 1654.17) && near(shown.size.height, 800.), "{shown:?}");
    assert!(holds_safe_area(source, wide) && holds_safe_area(source, laptop));

    // validation_08's thumbnail shows 110 by 54 inside its border.
    assert_eq!(thumbnail_art(), size(110., 54.));
    assert!(holds_safe_area(source, thumbnail_art()));
    // 10A has no narrower layout, so at 768 and 360 points its column is too narrow for the safe area: reported, not
    // asserted.
}

#[test]
fn the_voyage_atmosphere_is_drawn_in_10a_and_validation_08_boxes_and_collapses_with_none() {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("lab-atmosphere");
    cx.update(|cx| install(&dir, cx));
    let window: WindowHandle<DesignLab> = cx.add_window(DesignLab::new);
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    visual.simulate_resize(size(px(1440.), px(900.)));
    let drawn = |state: &'static str, width: f32, visual: &mut VisualTestContext| {
        window.update(visual, |lab, window, cx| {
            lab.show("voyage-atmosphere", state, window, cx);
            lab.set_width(Width::Fixed(width), cx);
        }).unwrap();
        visual.run_until_parked();
        let selector = if state == "banner" { "banner-art" } else { "thumbnail-art" };
        visual.debug_bounds(selector).map(|bounds| (f32::from(bounds.size.width), f32::from(bounds.size.height)))
    };
    let hairline = registry().host.layout["hairline"];
    for width in [1440., 1024.] {
        // The column is the art and its left hairline, laid out to whole points.
        let (column, height) = drawn("banner", width, &mut visual).expect("Midnight follows its own art");
        assert!((column - hairline - illustrations::banner_art(width).width).abs() < 0.5 && height == 144., "{width}: {column} × {height}");
    }
    assert_eq!(drawn("thumbnail", 1024., &mut visual), Some((112., 56.)));

    window.update(&mut visual, |lab, _, cx| lab.switch(|selection| selection.explicit.illustration = IllustrationPick::Off, cx)).unwrap();
    assert_eq!(drawn("banner", 1440., &mut visual), None, "with none, the slot collapses and the words keep the banner");
    assert_eq!(drawn("thumbnail", 1024., &mut visual), None);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn every_catalogue_entry_has_a_pairing_and_every_reference_its_own() {
    let all = &references::pairings().pairings;
    for pairing in all {
        assert!(entry(&pairing.component).is_some(), "{} is not in the catalogue", pairing.component);
    }
    // Compare is offered on every entry and opens on its pairing's verdict, `none` included.
    for listed in CATALOGUE {
        assert!(all.iter().any(|pairing| pairing.component == listed.id && pairing.state.is_none()), "{} has no pairing", listed.id);
        for state in listed.states {
            for theme in [MIDNIGHT, FIELDNOTES] {
                for art in [true, false] {
                    assert!(references::pairing(listed.id, state, theme, art).is_some(), "{} {state} {theme}", listed.id);
                }
            }
        }
    }
    for reference in &references::manifest().references {
        let named: Vec<_> = all.iter().filter(|pairing| pairing.reference.as_deref() == Some(reference.id.as_str())).collect();
        let [pairing] = named[..] else { panic!("{} has {} pairings", reference.id, named.len()) };
        let at = (pairing.component.as_str(), pairing.state.as_deref(), pairing.theme.as_deref());
        assert_eq!(at, (reference.component.as_str(), Some(reference.state.as_str()), Some(reference.theme.as_str())), "{}", reference.id);
        assert_eq!(pairing.variant.as_deref() == Some("monogram"), reference.character_art == Some(false), "{}", reference.id);
        let size = [reference.crop.width - 2. * reference.outset, reference.crop.height - 2. * reference.outset];
        assert_eq!(pairing.reference_size, Some(size), "{}: the crop less its outset", reference.id);
        let found = references::pairing(&reference.component, &reference.state, &reference.theme, reference.character_art.unwrap_or(true));
        assert!(found.is_some_and(|found| std::ptr::eq(found, pairing)), "{} is found by its pick", reference.id);
    }
}

#[test]
fn no_equivalent_pairing_has_unequal_sizes() {
    for pairing in &references::pairings().pairings {
        if pairing.verdict != references::Verdict::None {
            assert!(pairing.reference.is_some(), "{} {:?}: only a reference can be compared", pairing.component, pairing.state);
        }
        if pairing.verdict == references::Verdict::Equivalent {
            let (Some(reference), Some(native)) = (pairing.reference_size, pairing.native_size) else {
                panic!("{:?} is equivalent with no sizes", pairing.reference)
            };
            assert_eq!(reference, native, "{:?} is equivalent at different logical sizes", pairing.reference);
        }
    }
}
