//! The app's window: the preview setting, and going between Above Deck, the Engine Room and the Design Lab by the
//! keyboard map, each context kept as it was left.

use std::sync::Arc;

use gpui::{px, size, Entity, Role, TestAppContext, VisualTestContext, WindowHandle};

use super::router::{Context as Where, Place};
use super::*;
use crate::labels::LabelBook;
use crate::theme::tests::scratch;

#[test]
fn previews_are_off_until_the_person_turns_one_on() {
    let dir = scratch("app-previews");
    assert_eq!(Previews::read(&dir), Previews::default(), "nothing saved");
    std::fs::write(dir.join(PREVIEWS), "not json").unwrap();
    assert_eq!(Previews::read(&dir), Previews::default(), "a file that doesn't read");
    std::fs::write(dir.join(PREVIEWS), r#"{"design_lab": true}"#).unwrap();
    assert!(Previews::read(&dir).design_lab);
    assert!(exposed(&Previews::read(&dir)));
    assert!(exposed(&Previews::default()), "a development build always exposes the Lab");
    std::fs::remove_dir_all(dir).unwrap();
}

struct Mounted {
    cx: VisualTestContext,
    app: Entity<AppWindow>,
    dir: std::path::PathBuf,
}

fn mount(name: &str, exposed: bool) -> Mounted {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch(name);
    cx.update(|cx| prepare(&dir, exposed, cx).unwrap());
    let window: WindowHandle<AppWindow> = cx.add_window(move |window, cx| AppWindow::new(exposed, window, cx));
    let app = window.entity(&cx).unwrap();
    let cx = VisualTestContext::from_window(window.into(), &cx);
    cx.simulate_resize(size(px(1440.), px(900.)));
    let mounted = Mounted { cx, app, dir };
    mounted.cx.run_until_parked();
    mounted
}

impl Mounted {
    fn find(&mut self, role: Role, name: &str) -> bool {
        self.cx.update(|window, cx| cx.global::<LabelBook>().find(window.window_handle().window_id(), role, name).is_some())
    }

    fn context(&mut self) -> Where {
        let app = self.app.clone();
        self.cx.update(|_, cx| app.read(cx).router.read(cx).context())
    }

    fn keys(&mut self, keys: &str) {
        self.cx.simulate_keystrokes(keys);
        self.cx.run_until_parked();
    }

    /// Enter on a focused control: gpui clicks it when the key comes up.
    fn press(&mut self) {
        self.cx.simulate_keystrokes("enter");
        self.cx.simulate_event(gpui::KeyUpEvent { keystroke: gpui::Keystroke::parse("enter").unwrap() });
        self.cx.run_until_parked();
    }

    fn focused_is(&mut self, pick: impl FnOnce(&AppWindow, &gpui::App) -> gpui::FocusHandle) -> bool {
        let app = self.app.clone();
        self.cx.update(|window, cx| pick(app.read(cx), cx).is_focused(window))
    }
}

impl Drop for Mounted {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.dir).ok();
    }
}

#[test]
fn the_keyboard_map_goes_between_contexts_and_each_keeps_its_place() {
    let mut app = mount("app-contexts", true);
    assert_eq!(app.context(), Where::AboveDeck);
    assert!(app.find(Role::Link, "Engine Room"), "the sidebar's foot offers the Engine Room");

    app.keys("alt-cmd-down");
    assert_eq!(app.context(), Where::EngineRoom);
    assert!(app.find(Role::Heading, "Engine Room"));
    assert!(app.find(Role::Link, "Above Deck"));
    assert!(app.focused_is(|app, cx| app.engine.read(cx).first_usable().clone()), "focus moves to the Design Lab's row");

    // Return on the Design Lab's row opens the Lab on its first entry, with focus in its tree.
    app.press();
    assert_eq!(app.context(), Where::DesignLab);
    assert!(app.find(Role::Heading, "Segmented control"));
    assert!(app.focused_is(|app, cx| app.lab.as_ref().unwrap().nav.read(cx).tree.clone()));

    // Up to the entry before it in the family and open it: the review follows.
    app.keys("up");
    app.keys("enter");
    let shown = app.cx.update(|_, cx| app_lab(&app.app, cx));
    assert_ne!(shown, "segmented-control");
    let name = app.cx.update(|_, cx| crate::design_lab::catalogue::find(shown, cx).unwrap().name);
    assert!(app.find(Role::Heading, name), "the review shows {name}");

    // Above Deck and back: the Lab opens where it was left.
    app.keys("alt-cmd-up");
    assert_eq!(app.context(), Where::AboveDeck);
    assert!(app.find(Role::Banner, "Top bar"));
    app.keys("alt-cmd-down");
    assert_eq!(app.context(), Where::EngineRoom, "⌥⌘↓ goes to the Engine Room, not past it");
    let lab = app.app.clone();
    app.cx.update(|_, cx| lab.update(cx, |app, cx| app.router.update(cx, |router, cx| {
        router.go(Where::DesignLab);
        cx.notify();
    })));
    app.cx.run_until_parked();
    assert_eq!(app.cx.update(|_, cx| app_lab(&app.app, cx)), shown);
    let place = app.cx.update(|_, cx| app.app.read(cx).router.read(cx).place());
    assert_eq!(place, Place::DesignLab(shown.into()));
}

fn app_lab(app: &Entity<AppWindow>, cx: &gpui::App) -> &'static str {
    app.read(cx).lab.as_ref().unwrap().design_lab.read(cx).pick.component
}

#[test]
fn the_tree_opens_and_closes_families_and_search_filters_it() {
    let mut app = mount("app-tree", true);
    let router = app.app.clone();
    app.cx.update(|_, cx| router.update(cx, |app, cx| app.router.update(cx, |router, cx| {
        router.go(Where::DesignLab);
        cx.notify();
    })));
    app.cx.run_until_parked();
    assert!(app.find(Role::TreeItem, "Search field") || app.find(Role::TreeItem, "Keycap"), "the first entry's family is open");

    // Left goes to the family, and Left again closes it.
    app.keys("left");
    app.keys("left");
    let open = app.cx.update(|_, cx| router.read(cx).router.read(cx).nav(Where::DesignLab).expanded.clone());
    assert!(open.is_empty(), "{open:?}");

    // ⌘F and a word: the tree gives way to the catalogue's matches.
    app.keys("cmd-f");
    assert!(app.focused_is(|app, cx| app.lab.as_ref().unwrap().nav.read(cx).search.clone()));
    app.keys("k e y c a p");
    assert!(app.find(Role::Tree, "Search results"));
    assert!(app.find(Role::TreeItem, "Keycap"));
    app.keys("enter");
    assert_eq!(app.cx.update(|_, cx| app_lab(&router, cx)), "keycap");

    app.keys("cmd-f");
    app.keys("z z z z z");
    assert!(app.cx.debug_bounds("lab.search.none").is_some(), "No matches");
}

#[test]
fn unexposed_above_deck_has_no_way_to_the_engine_room() {
    let mut app = mount("app-unexposed", false);
    assert!(!app.find(Role::Link, "Engine Room"));
    app.keys("alt-cmd-down");
    assert_eq!(app.context(), Where::AboveDeck);
}

/// Opens the Lab on `component` in `state`.
fn lab_on(app: &mut Mounted, component: &'static str, state: &'static str) -> (Entity<crate::design_lab::review::Review>, Entity<crate::design_lab::DesignLab>) {
    let window = app.app.clone();
    app.cx.update(|_, cx| window.update(cx, |app, cx| app.router.update(cx, |router, cx| {
        router.go(Where::DesignLab);
        cx.notify();
    })));
    app.cx.run_until_parked();
    let (review, lab) = app.cx.update(|_, cx| {
        let lab = window.read(cx).lab.as_ref().unwrap();
        (lab.review.clone(), lab.design_lab.clone())
    });
    let shows = lab.clone();
    app.cx.update(|window, cx| shows.update(cx, |lab, cx| lab.show(component, state, window, cx)));
    app.cx.run_until_parked();
    (review, lab)
}

#[test]
fn the_review_switches_views_and_its_menus_set_the_state_and_the_width() {
    use crate::design_lab::chrome::Mode;
    use crate::design_lab::Width;
    let mut app = mount("app-review", true);
    let (review, lab) = lab_on(&mut app, "segmented-control", "chosen");
    assert!(app.find(Role::RadioGroup, "View"));
    assert!(app.find(Role::Toolbar, "Review"));
    assert!(app.find(Role::Button, "State: Chosen"));
    assert!(app.find(Role::Button, "Width: Fit"));
    assert!(app.find(Role::Button, "This preview, Follows app"));

    // State: the menu opens on the state shown, Down and Return pick the next, and focus returns to State.
    let opener = app.cx.update(|_, cx| review.read(cx).focus_of_state());
    app.cx.update(|window, cx| window.focus(&opener, cx));
    app.press();
    assert!(app.find(Role::Menu, "State"));
    app.keys("down");
    app.press();
    assert_eq!(app.cx.update(|_, cx| lab.read(cx).pick.state), "none");
    assert!(app.cx.update(|window, _| opener.is_focused(window)), "focus returns to State");
    assert!(app.find(Role::Button, "State: None"));

    // Width: Fit fills the canvas; a preset sizes the frame. Reference can't be chosen with no reference.
    let opener = app.cx.update(|_, cx| review.read(cx).focus_of_width());
    app.cx.update(|window, cx| window.focus(&opener, cx));
    app.press();
    assert!(app.find(Role::Menu, "Width"));
    app.keys("down");
    app.press();
    assert_eq!(app.cx.update(|_, cx| lab.read(cx).pick.width), Width::Fixed(1440.));
    assert!(app.find(Role::Button, "Width: 1440 pt"));

    // Compare with no accepted reference says so, and leaving it puts the width back.
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::Compare, window, cx)));
    app.cx.run_until_parked();
    assert!(app.cx.debug_bounds("review.no-reference").is_some());
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::States, window, cx)));
    app.cx.run_until_parked();
    for tile in ["review.tile.chosen", "review.tile.none", "review.tile.focused", "review.tile.disabled"] {
        assert!(app.cx.debug_bounds(tile).is_some(), "{tile}");
    }
    assert_eq!(app.cx.update(|_, cx| lab.read(cx).pick.width), Width::Fixed(1440.));
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::Specification, window, cx)));
    app.cx.run_until_parked();
    assert!(app.cx.debug_bounds("review.frame").is_some());
}

#[test]
fn this_preview_changes_the_lab_alone_and_compare_pins_the_reference_theme() {
    use crate::design_lab::chrome::Mode;
    use crate::theme::{FIELDNOTES, MIDNIGHT};
    let mut app = mount("app-preview", true);
    let (review, lab) = lab_on(&mut app, "block-wrapper", "rest");
    let appearance = |app: &mut Mounted| app.cx.update(|_, cx| lab.read(cx).theme(cx).appearance.manifest.id.clone());
    let app_appearance = app.cx.update(|_, cx| crate::theme::current(cx).appearance.manifest.id.clone());
    assert_eq!(app_appearance, MIDNIGHT);

    // The popover opens with focus on the chosen appearance; Right and Return choose Midnight's neighbour.
    let opener = app.cx.update(|_, cx| review.read(cx).focus_of_preview());
    app.cx.update(|window, cx| window.focus(&opener, cx));
    app.press();
    assert!(app.find(Role::Dialog, "This preview"));
    assert!(app.find(Role::Button, "Settings"), "Settings, inert");
    app.keys("right right");
    app.press();
    assert_eq!(appearance(&mut app), FIELDNOTES);
    assert_eq!(app.cx.update(|_, cx| crate::theme::current(cx).appearance.manifest.id.clone()), MIDNIGHT, "the app's own is untouched");
    assert!(app.find(Role::Button, "This preview, Fieldnotes"));

    // Escape closes it and focus returns to the button.
    app.keys("escape");
    assert!(!app.find(Role::Dialog, "This preview"));
    assert!(app.cx.update(|window, _| opener.is_focused(window)));

    // Block wrapper's rest has a Midnight reference alone, so Compare pins to Midnight and leaving lets go.
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::Compare, window, cx)));
    app.cx.run_until_parked();
    assert_eq!(app.cx.update(|_, cx| review.read(cx).pinned), Some(MIDNIGHT));
    assert_eq!(appearance(&mut app), MIDNIGHT);
    assert!(app.find(Role::Button, "This preview, Pinned to Midnight, the reference's theme"));
    assert!(app.cx.debug_bounds("review.reference").is_some());
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::Preview, window, cx)));
    app.cx.run_until_parked();
    assert_eq!(appearance(&mut app), FIELDNOTES);

    // Clear puts every choice back to the app's.
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.clear(window, cx)));
    app.cx.run_until_parked();
    assert_eq!(appearance(&mut app), MIDNIGHT);
    assert!(app.find(Role::Button, "This preview, Follows app"));
}

#[test]
fn compare_keeps_both_wells_on_the_canvas_however_long_their_captions() {
    use crate::design_lab::chrome::Mode;
    let mut app = mount("app-compare-captions", true);
    let (review, _) = lab_on(&mut app, "shared-states", "offline");
    app.cx.update(|window, cx| review.update(cx, |review, cx| review.set_mode(Mode::Compare, window, cx)));
    for _ in 0..3 {
        app.cx.update(|window, _| window.refresh());
        app.cx.run_until_parked();
    }
    let canvas = app.cx.debug_bounds("review.canvas").expect("the canvas");
    for well in ["review.reference", "review.frame"] {
        let bounds = app.cx.debug_bounds(well).unwrap_or_else(|| panic!("{well}"));
        assert!(bounds.left() >= canvas.left() && bounds.right() <= canvas.right(), "{well} {bounds:?} lies across the canvas {canvas:?}");
    }
}

#[test]
fn tab_past_either_end_of_this_preview_closes_it() {
    let mut app = mount("app-preview-tab", true);
    let (review, _) = lab_on(&mut app, "block-wrapper", "rest");
    let opener = app.cx.update(|_, cx| review.read(cx).focus_of_preview());
    app.cx.update(|window, cx| window.focus(&opener, cx));

    // Shift-Tab from the chosen appearance leaves backwards, onto the button.
    app.press();
    assert!(app.find(Role::Dialog, "This preview"));
    app.keys("shift-tab");
    assert!(!app.find(Role::Dialog, "This preview"));
    assert!(app.cx.update(|window, _| opener.is_focused(window)));

    // Tab through every choice and past the last closes it, and focus moves on past the button.
    app.press();
    assert!(app.find(Role::Dialog, "This preview"));
    let mut tabs = 0;
    while app.find(Role::Dialog, "This preview") && tabs < 20 {
        app.keys("tab");
        tabs += 1;
    }
    assert!(tabs > 1 && tabs < 20, "closed after {tabs} tabs");
    assert!(app.cx.update(|_, cx| review.read(cx).open.is_none()));
    assert!(!app.cx.update(|window, _| opener.is_focused(window)), "focus went on, not back to the button");
}

#[test]
fn this_preview_opens_flush_below_the_toolbar() {
    let mut app = mount("app-preview-below", true);
    let (review, _) = lab_on(&mut app, "block-wrapper", "rest");
    let opener = app.cx.update(|_, cx| review.read(cx).focus_of_preview());
    app.cx.update(|window, cx| window.focus(&opener, cx));
    app.press();
    let toolbar = app.cx.debug_bounds("review.toolbar").expect("the toolbar");
    let popover = app.cx.debug_bounds("review.preview").expect("the popover");
    assert_eq!(popover.top(), toolbar.bottom(), "the popover starts at the toolbar's bottom edge, past its hairline");
}

#[test]
fn fit_centres_a_specimen_of_its_own_size_and_a_page_fills_the_stage() {
    let mut app = mount("app-review-fit", true);
    let (_, lab) = lab_on(&mut app, "segmented-control", "chosen");
    for _ in 0..3 {
        app.cx.update(|window, _| window.refresh());
        app.cx.run_until_parked();
    }
    let (content, padding) = app.cx.update(|_, cx| {
        let lab = lab.read(cx);
        (lab.content_size(), f32::from(lab.theme(cx).layout("document_padding")))
    });
    let (width, height) = content.expect("the segmented control reports its size");
    let frame = app.cx.debug_bounds("review.frame").expect("the frame");
    let canvas = app.cx.debug_bounds("review.canvas").expect("the canvas");
    // The frame holds the control with its mount's padding on every side, and sits in the stage's middle.
    assert_eq!((f32::from(frame.size.width), f32::from(frame.size.height)), (width + 2. * padding, height + 2. * padding));
    assert!(width < 600., "{width} is the control's, not the stage's");
    let off = f32::from(frame.center().x - canvas.center().x).abs();
    assert!(off <= 1., "the frame is {off} pt off the stage's middle");

    // A page reports no size of its own, so the frame fills the stage.
    app.cx.update(|window, cx| lab.update(cx, |lab, cx| lab.show("block-wrapper", "rest", window, cx)));
    for _ in 0..3 {
        app.cx.update(|window, _| window.refresh());
        app.cx.run_until_parked();
    }
    assert_eq!(app.cx.update(|_, cx| lab.read(cx).content_size()), None);
    let frame = app.cx.debug_bounds("review.frame").expect("the frame");
    assert!(f32::from(frame.size.width) > f32::from(canvas.size.width) - 2. * 64., "the page's frame fills the stage");
}

#[test]
fn each_area_of_the_lab_shows_its_glyph_in_the_familys_column() {
    let mut app = mount("app-area-glyphs", true);
    lab_on(&mut app, "segmented-control", "chosen");
    let family = crate::design_lab::catalogue::FAMILIES.iter().find(|family| app.cx.debug_bounds(format!("tree.family.{}", family.name).leak()).is_some())
        .expect("a family is listed");
    let chevron = app.cx.debug_bounds(format!("tree.family.{}.glyph", family.name).leak()).expect("the family's chevron");
    for area in ["Foundations", "Component catalogue", "Application experiences", "Motion Lab", "Specs and reviews"] {
        let shown = app.cx.debug_bounds(format!("tree.area.{area}.glyph").leak()).unwrap_or_else(|| panic!("{area} has no glyph"));
        assert_eq!(shown.left(), chevron.left(), "{area}'s glyph sits in the column its families' chevrons do");
    }
}

#[test]
fn the_comparator_reads_within_tolerance_from_99_percent() {
    use crate::design_lab::review::tolerance;
    assert_eq!(tolerance(99.0).0, "Within tolerance");
    assert_eq!(tolerance(100.0).0, "Within tolerance");
    assert_eq!(tolerance(98.9).0, "Outside tolerance");
}

#[test]
fn full_canvas_puts_the_bar_and_sidebar_away_until_escape() {
    let mut app = mount("app-full-canvas", true);
    let (review, _) = lab_on(&mut app, "segmented-control", "chosen");
    assert!(app.find(Role::Banner, "Top bar"));
    app.keys("shift-cmd-f");
    assert!(app.cx.update(|_, cx| review.read(cx).full_canvas));
    assert!(!app.find(Role::Banner, "Top bar"));
    assert!(app.find(Role::Button, "Exit full canvas"));
    let exit = app.cx.update(|_, cx| review.read(cx).focus_of_exit());
    assert!(app.cx.update(|window, _| exit.is_focused(window)), "focus moves to Exit full canvas");
    app.keys("escape");
    assert!(!app.cx.update(|_, cx| review.read(cx).full_canvas));
    assert!(app.find(Role::Banner, "Top bar"));
    assert!(app.find(Role::Button, "Full canvas"));
}
