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
