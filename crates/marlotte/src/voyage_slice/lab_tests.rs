//! The slice's shell as the Lab mounts it, driven as a person drives it: at a width, by pointer and by keyboard.

use std::cell::Cell;
use std::fs;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use gpui::{div, font, point, px, size, AnyView, Bounds, Context, Entity, FocusHandle, Font, FontWeight, Hsla, Modifiers, Pixels, Role, TestAppContext, TextRun, VisualTestContext, Window};

use super::*;
use crate::design_lab::LabScope;
use crate::labels::{label_root, Drawn, LabelBook};
use crate::shared_states::{open_floating, tab_root, Run};
use crate::theme::registry::registry;
use crate::theme::tests::scratch;
use crate::voyage_row_fixture::load_fonts;

struct Root(AnyView);

impl Render for Root {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        label_root(tab_root(div().size_full().child(self.0.clone())))
    }
}

struct Mounted {
    cx: VisualTestContext,
    specimen: Entity<ShellSpecimen>,
    dir: PathBuf,
}

/// The shell specimen in `state`, in a window `width` points wide.
fn mount(name: &str, body: bool, state: &str, width: f32) -> Mounted {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch(name);
    cx.update(|cx| {
        theme::init(&dir, cx).unwrap();
        load_fonts(cx).unwrap();
    });
    let state = state.to_owned();
    let window = cx.add_window(move |window, cx| Root(ShellSpecimen::mount(&state, &LabScope::app(), body, None, window, cx)));
    let specimen = window.read_with(&cx, |root, _| root.0.clone().downcast::<ShellSpecimen>().ok().unwrap()).unwrap();
    let cx = VisualTestContext::from_window(window.into(), &cx);
    cx.simulate_resize(size(px(width), px(800.)));
    cx.run_until_parked();
    Mounted { cx, specimen, dir }
}

impl Mounted {
    fn drawn(&mut self) -> Vec<Drawn> {
        self.cx.update(|window, cx| cx.global::<LabelBook>().drawn(window.window_handle().window_id()).to_vec())
    }

    fn find(&mut self, role: Role, name: &str) -> Option<Drawn> {
        self.drawn().into_iter().find(|drawn| drawn.role == role && drawn.name == name)
    }

    fn focused(&mut self) -> Option<FocusHandle> {
        self.cx.update(|window, cx| window.focused(cx))
    }

    fn shell<R>(&mut self, read: impl FnOnce(&SidebarShell) -> R) -> R {
        let specimen = self.specimen.clone();
        self.cx.update(|_, cx| read(specimen.read(cx).shell.read(cx)))
    }

    fn top_bar(&mut self) -> FocusHandles {
        let specimen = self.specimen.clone();
        self.cx.update(|_, cx| {
            let focus = &specimen.read(cx).focus;
            FocusHandles { toggle: focus.toggle.clone(), customise: focus.customise.clone() }
        })
    }

    fn press(&mut self, key: &str) {
        self.cx.simulate_keystrokes(key);
        self.cx.run_until_parked();
    }

    fn click(&mut self, at: Bounds<Pixels>) {
        self.cx.simulate_click(at.center(), Modifiers::none());
        self.cx.run_until_parked();
    }
}

impl Drop for Mounted {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

struct FocusHandles {
    toggle: FocusHandle,
    customise: FocusHandle,
}

#[test]
fn the_top_bars_controls_never_overlap_and_the_sidebar_toggle_stays_first() {
    for width in [360., 768.] {
        let mut lab = mount("top-bar-fit", false, "rest", width);
        let bar = lab.find(Role::Banner, "Top bar").expect("the top bar is drawn");
        let children: Vec<Drawn> = lab.drawn().into_iter().filter(|drawn| drawn.path.last().map(|name| name.as_ref()) == Some("Top bar")).collect();
        let names: Vec<&str> = children.iter().map(|drawn| drawn.name.as_ref()).collect();
        assert!(children.len() >= 4, "at {width}: the bar's controls are labelled: {names:?}");
        for (at, one) in children.iter().enumerate() {
            let inside = one.bounds.left() >= bar.bounds.left() && one.bounds.right() <= bar.bounds.right();
            assert!(inside, "at {width}: {} is inside the bar: {:?} in {:?}", one.name, one.bounds, bar.bounds);
            for other in &children[at + 1..] {
                assert!(!one.bounds.intersects(&other.bounds), "at {width}: {} and {} overlap", one.name, other.name);
            }
        }
        let toggle = children.iter().find(|drawn| drawn.name.as_ref() == "Sidebar").expect("☰ is drawn");
        assert!(children.iter().all(|drawn| drawn.bounds.left() >= toggle.bounds.left()), "at {width}: ☰ is first");
        assert_eq!(toggle.shown, toggle.bounds, "at {width}: ☰ is whole");
        // Below `top_bar_compact_below` the right controls fold into More; at it they stand in the bar.
        let compact = width < registry().host.layout["top_bar_compact_below"];
        let more = names.contains(&"More");
        assert_eq!(more, compact, "at {width}: More stands in for Customize blocks and Delegate Step: {names:?}");
        assert_eq!(names.contains(&"Customize blocks"), !more, "at {width}");

        // The compact bar drops the project crumb, so the Voyage, the current place, reads.
        let crumbs = lab.cx.debug_bounds("top-bar.crumbs").expect("the crumbs are drawn");
        let voyage = lab.cx.debug_bounds("top-bar.crumb.voyage").expect("the Voyage crumb is drawn");
        let project = lab.cx.debug_bounds("top-bar.crumb.project");
        assert_eq!(project.is_none(), compact, "at {width}: the project crumb shows only in the full bar");
        if compact {
            let shown = voyage.intersect(&crumbs).size.width;
            let least = lab.cx.update(|window, cx| {
                let text = theme::current(cx).text("body-md");
                let run = |len| TextRun { len, font: Font { weight: text.weight, ..font(text.family.clone()) }, color: Hsla::default(), background_color: None, underline: None, strikethrough: None };
                let six = "Voyage…";
                window.text_system().shape_line(six.into(), text.size, &[run(six.len())], None).width
            });
            assert!(shown >= least, "at {width}: the Voyage crumb shows at least six characters: {shown:?} of {least:?}");
            // Marlotte gives way whole, with its "/": shown entire or not at all, never a stub.
            let app = lab.cx.debug_bounds("top-bar.crumb.app").expect("Marlotte is laid out");
            let seen = app.intersect(&crumbs).size;
            assert!(seen == app.size || seen.width <= px(0.) || seen.height <= px(0.), "at {width}: Marlotte is whole or gone: {app:?} in {crumbs:?}");
        }
    }
}

#[test]
fn more_opens_the_shared_menu_and_a_press_outside_closes_it() {
    let mut lab = mount("top-bar-more", false, "rest", 360.);
    let more = lab.find(Role::Button, "More").expect("More is drawn at 360").bounds;
    lab.click(more);
    let menu = lab.find(Role::Menu, "More").expect("More opens its menu");
    let delegate = lab.find(Role::MenuItem, "Delegate Step").expect("Delegate Step is in the menu");
    assert!(delegate.disabled, "Delegate Step is marked disabled in the menu");
    assert!(lab.find(Role::MenuItemCheckBox, "Customize blocks").is_some(), "Customize blocks is a toggle in the menu");
    assert!(lab.cx.debug_bounds("menu").is_some_and(|drawn| drawn == menu.bounds));
    lab.cx.simulate_click(point(menu.bounds.left() - px(20.), menu.bounds.bottom() + px(100.)), Modifiers::none());
    lab.cx.run_until_parked();
    assert!(lab.find(Role::Menu, "More").is_none(), "a press outside closes the menu");
    let more_focus = lab.cx.update(|_, cx| lab.specimen.read(cx).focus.more.clone());
    assert_eq!(lab.focused(), Some(more_focus), "focus returns to More");
}

#[test]
fn only_one_menu_or_popover_is_open_at_a_time() {
    let mut lab = mount("one-floating", false, "rest", 360.);
    let more = lab.find(Role::Button, "More").expect("More is drawn at 360").bounds;
    lab.click(more);
    assert!(lab.find(Role::Menu, "More").is_some());

    // Another popover opens: More's menu closes and focus goes to the new one.
    let other = lab.cx.update(|_, cx| cx.focus_handle());
    let other_open = Rc::new(Cell::new(false));
    let close: Run = Rc::new({
        let other_open = other_open.clone();
        move |_, _| other_open.set(false)
    });
    lab.cx.update(|window, cx| {
        open_floating("lab.other", close, window, cx);
        other_open.set(true);
        window.focus(&other, cx);
    });
    lab.cx.run_until_parked();
    assert!(lab.find(Role::Menu, "More").is_none(), "opening another closes More's menu");
    assert_eq!(lab.focused(), Some(other), "focus goes to the one that opened");

    // More opens again: the other closes and focus moves into More's menu.
    lab.click(more);
    assert!(!other_open.get(), "opening More closes the other");
    assert!(lab.find(Role::Menu, "More").is_some());
    let first_item = lab.cx.update(|_, cx| lab.specimen.read(cx).focus.menu_customise.clone());
    assert_eq!(lab.focused(), Some(first_item));
}

#[test]
fn the_overlay_sidebar_takes_focus_and_gives_it_back() {
    let mut lab = mount("shell-overlay", true, "rest", 768.);
    assert!(lab.find(Role::Navigation, "Sidebar").is_none(), "at 768 the sidebar starts closed, as an overlay");
    let FocusHandles { toggle, customise } = lab.top_bar();
    let toggle_at = lab.find(Role::Button, "Sidebar").unwrap().bounds;

    // ☰ opens it with focus on the selected place.
    lab.click(toggle_at);
    let selected = lab.shell(|shell| shell.selected_row().cloned()).unwrap();
    assert_eq!(lab.focused(), Some(selected.clone()), "opening focuses the selected place");
    assert!(lab.find(Role::Navigation, "Sidebar").is_some());

    // Escape closes it and returns focus to ☰.
    lab.press("escape");
    assert!(lab.find(Role::Navigation, "Sidebar").is_none(), "Escape closes the overlay");
    assert_eq!(lab.focused(), Some(toggle.clone()), "focus returns to ☰");

    // A press on the content closes it too.
    lab.click(toggle_at);
    let sidebar = lab.find(Role::Navigation, "Sidebar").unwrap().bounds;
    lab.cx.simulate_click(point(sidebar.right() + px(100.), sidebar.center().y), Modifiers::none());
    lab.cx.run_until_parked();
    assert!(lab.find(Role::Navigation, "Sidebar").is_none(), "a press on the content closes the overlay");
    assert_eq!(lab.focused(), Some(toggle.clone()));

    // In tab order the places follow the top bar's controls, before anything in the content.
    lab.click(toggle_at);
    lab.cx.update(|window, cx| window.focus(&toggle, cx));
    lab.press("tab");
    assert_eq!(lab.focused(), Some(customise), "☰, then Customize blocks");
    // Voyages is the one place the slice has, so it is the overlay's first stop.
    lab.press("tab");
    assert_eq!(lab.focused(), Some(selected), "then the places");
    let edge = lab.shell(|shell| shell.edge().clone());
    lab.press("tab");
    assert_eq!(lab.focused(), Some(edge), "then the sidebar's edge");
}

#[test]
fn every_disabled_control_is_marked_disabled_and_shows_its_reason_on_hover() {
    let mut lab = mount("shell-disabled", true, "rest", 1440.);
    for (role, name) in [(Role::ListItem, "Skiffs, 4"), (Role::SearchInput, "Search & commands"), (Role::Button, "Delegate Step")] {
        let drawn = lab.find(role, name).unwrap_or_else(|| panic!("{name} is drawn"));
        assert!(drawn.disabled, "{name} is marked disabled");
    }
    assert!(!lab.find(Role::Button, "Customize blocks").unwrap().disabled);

    let delegate = lab.find(Role::Button, "Delegate Step").unwrap().bounds;
    lab.cx.simulate_mouse_move(delegate.center(), None, Modifiers::none());
    lab.cx.executor().advance_clock(Duration::from_secs(2));
    lab.cx.run_until_parked();
    let tip = lab.drawn().into_iter().find(|drawn| drawn.role == Role::Tooltip).expect("hovering shows the tooltip");
    assert_eq!(tip.name.as_ref(), "Delegating isn't in this build.");
}

#[test]
fn a_selected_rows_title_is_semibold() {
    let cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch("row-title");
    cx.update(|cx| theme::init(&dir, cx).unwrap());
    let weight = |selected: bool| cx.update(|cx| {
        let theme = theme::current(cx);
        super::super::rows::row_title("Run the checks", selected, theme.color("ink-primary"), &theme).style().text.font_weight
    });
    assert_eq!(weight(true), Some(FontWeight::SEMIBOLD));
    assert_ne!(weight(false), Some(FontWeight::SEMIBOLD));
    fs::remove_dir_all(dir).unwrap();
}

/// The inspector-panel specimen in `state`, in a window `width` points wide, with the plugins its page draws.
fn mount_inspector(name: &str, state: &str, width: f32) -> Mounted {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch(name);
    cx.update(|cx| {
        theme::init(&dir, cx).unwrap();
        load_fonts(cx).unwrap();
        crate::plugin_proof::install(cx).unwrap();
    });
    let state = state.to_owned();
    let window = cx.add_window(move |window, cx| Root(inspector_panel_specimen(&state, &LabScope::app(), window, cx)));
    let specimen = window.read_with(&cx, |root, _| root.0.clone().downcast::<ShellSpecimen>().ok().unwrap()).unwrap();
    let cx = VisualTestContext::from_window(window.into(), &cx);
    cx.simulate_resize(size(px(width), px(800.)));
    cx.run_until_parked();
    Mounted { cx, specimen, dir }
}

/// The columns stack by the width the page leaves them, not by the window's: with the inspector beside at 1100 and 1280
/// and 1440 and the 240 sidebar, they stack, and no block is drawn narrower than `narrow_min_width`. At 1600 they stand
/// side by side beside it, and closing the inspector gives them its width.
#[test]
fn the_columns_stack_where_the_inspector_leaves_them_too_little_width() {
    let narrow = px(registry().host.layout["narrow_min_width"]);
    for (width, stacked) in [(1100., true), (1280., true), (1440., true), (1600., false)] {
        let mut lab = mount_inspector(&format!("inspector-columns-at-{width}"), "open", width);
        let page = lab.cx.update(|_, cx| lab.specimen.read(cx).page.clone().unwrap());
        lab.cx.run_until_parked();
        let (beside, drawn) = lab.cx.update(|_, cx| (page.read(cx).inspecting.is_some(), page.read(cx).drawn()));
        assert!(beside && lab.cx.debug_bounds("inspector").unwrap().size.width < lab.cx.debug_bounds("plugin-page").unwrap().size.width);
        assert_eq!(lab.cx.update(|_, cx| page.read(cx).stacked), stacked, "at {width}");
        let words = lab.cx.update(|_, cx| {
            let page = page.read(cx);
            page.width_words(page.inspecting.as_ref().unwrap().entity_id())
        });
        assert_eq!(words, if stacked { "Full width" } else { "7 of 12 columns" }, "stacked, a block takes the page's width");
        assert!(drawn.iter().all(|block| block.size.width >= narrow), "at {width}: {drawn:?}");
        if !stacked {
            lab.cx.update(|window, cx| page.update(cx, |page, cx| page.close_inspector(window, cx)));
            lab.cx.run_until_parked();
            assert!(!lab.cx.update(|_, cx| page.read(cx).stacked));
            let drawn = lab.cx.update(|_, cx| page.read(cx).drawn());
            assert!(drawn.iter().all(|block| block.size.width >= narrow), "with the inspector closed at {width}: {drawn:?}");
        }
        fs::remove_dir_all(&lab.dir).unwrap();
    }
}

/// Beside the blocks where the window holds an inline sidebar, the content's least width and the inspector, and a
/// sheet in their place below that, as `layout_at` says: at the widest sidebar the line is at 1180. Narrowing the
/// window and widening it again keeps the sidebar's width.
#[test]
fn the_inspector_is_beside_the_blocks_or_a_sheet_where_layout_at_says() {
    for width in [1440., 1180., 1179., 1024., 768.] {
        let mut lab = mount_inspector(&format!("inspector-at-{width}"), "custom-height", width);
        let shell = lab.cx.update(|_, cx| lab.specimen.read(cx).shell.clone());
        lab.cx.update(|_, cx| shell.update(cx, |shell, cx| shell.set_width(400., cx)));
        lab.cx.run_until_parked();
        let sidebar = lab.shell(SidebarShell::width);
        assert_eq!(sidebar, 320., "kept to the widest");
        let (panel, page) = (lab.cx.debug_bounds("inspector").unwrap(), lab.cx.debug_bounds("plugin-page").unwrap());
        let sheet = panel.size.width == page.size.width;
        assert_eq!(sheet, super::super::shell::layout_at(width, sidebar).inspector == super::super::shell::Inspector::Sheet, "at {width}: panel {panel:?}, page {page:?}");
        if width == 1440. {
            lab.cx.simulate_resize(size(px(768.), px(800.)));
            lab.cx.run_until_parked();
            lab.cx.simulate_resize(size(px(1440.), px(800.)));
            lab.cx.run_until_parked();
            assert_eq!(lab.shell(SidebarShell::width), 320.);
            assert!(lab.cx.debug_bounds("inspector").unwrap().size.width < lab.cx.debug_bounds("plugin-page").unwrap().size.width);
        }
        fs::remove_dir_all(&lab.dir).unwrap();
    }
}

/// A strip of `height` points another crate hands the sidebar, such as a build strip.
struct Strip(&'static str, f32);

impl Render for Strip {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let selector = self.0;
        div().debug_selector(move || selector.into()).w_full().h(px(self.1))
    }
}

/// The foot accessory sits under the presence card in Above Deck, and stays at the foot when another context's list
/// takes the places' room.
#[test]
fn the_foot_accessory_sits_under_the_presence_card_in_every_context() {
    let mut lab = mount("sidebar-foot", true, "rest", 1440.);
    let shell = lab.cx.update(|_, cx| lab.specimen.read(cx).shell.clone());
    lab.cx.update(|_, cx| {
        let foot = cx.new(|_| Strip("foot", 32.));
        shell.update(cx, |shell, cx| {
            shell.foot = Some(foot.into());
            cx.notify();
        });
    });
    lab.cx.run_until_parked();
    let (sidebar, card, foot) = (
        lab.cx.debug_bounds("sidebar-shell").unwrap(),
        lab.cx.debug_bounds("presence-card").unwrap(),
        lab.cx.debug_bounds("foot").expect("the foot is drawn"),
    );
    assert!(foot.top() >= card.bottom() && foot.bottom() <= sidebar.bottom(), "foot {foot:?} under card {card:?}");
    assert_eq!(foot.size.height, px(32.));

    lab.cx.update(|_, cx| {
        let list = cx.new(|_| Strip("other-list", 40.));
        shell.update(cx, |shell, cx| {
            shell.content = Some(list.into());
            cx.notify();
        });
    });
    lab.cx.run_until_parked();
    assert!(lab.cx.debug_bounds("presence-card").is_none() && lab.find(Role::List, "Places").is_none(), "the other list replaces Above Deck's");
    let (list, foot) = (lab.cx.debug_bounds("other-list").unwrap(), lab.cx.debug_bounds("foot").unwrap());
    assert!(foot.top() >= list.bottom());
    assert!(lab.cx.debug_bounds("sidebar-shell").unwrap().bottom() - foot.bottom() < px(16.), "the foot stays at the foot");
}
