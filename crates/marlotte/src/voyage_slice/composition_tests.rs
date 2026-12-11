//! 10B as the workspace window draws it, and what a theme switch keeps of what the person made of it.

use std::path::PathBuf;
use std::sync::Arc;

use gpui::{div, point, px, size, Context, Entity, Role, TestAppContext, VisualTestContext, Window};

use super::*;
use crate::labels::{label_root, LabelBook};
use crate::shared_states::tab_root;
use crate::theme::tests::scratch;
use crate::theme::{PackRef, Picks, Selection, FIELDNOTES, MIDNIGHT};
use crate::voyage_row_fixture::load_fonts;
use crate::voyage_slice::at_mark;

struct Root(Entity<Workspace10b>);

impl Render for Root {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        label_root(tab_root(div().size_full().child(self.0.clone())))
    }
}

struct Mounted {
    cx: VisualTestContext,
    workspace: Entity<Workspace10b>,
    dir: PathBuf,
}

/// The workspace at the script's mark `mark`, in a window `width` by `height` points.
fn mount(name: &str, mark: &str, width: f32, height: f32) -> Mounted {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch(name);
    cx.update(|cx| {
        theme::init(&dir, cx).unwrap();
        load_fonts(cx).unwrap();
        install(cx).unwrap();
    });
    let slice = at_mark(mark);
    let window = cx.add_window(move |_, cx| Root(cx.new(|cx| Workspace10b::new(slice, width, cx))));
    let workspace = window.read_with(&cx, |root, _| root.0.clone()).unwrap();
    let cx = VisualTestContext::from_window(window.into(), &cx);
    cx.simulate_resize(size(px(width), px(height)));
    cx.run_until_parked();
    Mounted { cx, workspace, dir }
}

impl Mounted {
    fn find(&mut self, role: Role, name: &str) -> bool {
        self.cx.update(|window, cx| cx.global::<LabelBook>().find(window.window_handle().window_id(), role, name).is_some())
    }

    fn view_state(&mut self) -> ViewState {
        let workspace = self.workspace.clone();
        self.cx.update(|window, cx| ViewState::capture(workspace.read(cx), window, cx))
    }

    fn switch(&mut self, appearance: &str) {
        self.cx.update(|_, cx| {
            let selection = Selection {
                explicit: Picks { appearance: Some(PackRef::new(appearance, theme::BUILT_IN_VERSION)), ..Default::default() },
                ..Default::default()
            };
            theme::select(selection, cx).unwrap();
        });
        self.next_frame();
    }

    /// Runs until parked, then draws the frame a switch asks for to give the view state back.
    fn next_frame(&mut self) {
        self.cx.run_until_parked();
        self.cx.update(|window, cx| window.simulate_next_frame(cx));
        self.cx.run_until_parked();
    }
}

impl Drop for Mounted {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.dir).ok();
    }
}

#[test]
fn the_workspace_draws_every_block_from_the_slice() {
    let mut ws = mount("composition-blocks", "rest", 1440., 900.);
    assert!(ws.find(Role::List, "Plan steps"));
    assert!(ws.find(Role::List, "Linked resources"));
    assert!(ws.find(Role::Region, "Live verification"), "the check run draws the live output while it runs");
    assert!(ws.find(Role::Button, "Approve Step 2"), "the crew note draws the action card");
    let kinds = ws.cx.update(|_, cx| {
        let page = ws.workspace.read(cx).page.read(cx);
        page.blocks.iter().map(|block| block.read(cx).spec["instance_id"].as_str().unwrap().to_owned()).collect::<Vec<_>>()
    });
    assert_eq!(kinds, ["b_plan", "b_resources", "b_checks", "b_note"], "the fixture's blocks, column by column");
}

/// Decision 1: the composition places no `voyage.atmosphere` slot, though the default packs ship its art.
#[test]
fn no_atmosphere_is_drawn_with_the_default_packs() {
    let mut ws = mount("composition-atmosphere", "rest", 1440., 900.);
    let shipped = ws.cx.update(|_, cx| theme::current(cx).illustration("voyage.atmosphere").is_some());
    assert!(shipped, "the default packs ship the atmosphere, so a slot placed here would draw it");
    // An illustration slot is drawn only through `theme_proof::illustration`, which the composition never calls.
    let source = include_str!("composition.rs");
    assert!(!source.contains("illustration("), "the composition places an illustration slot");
    assert!(!source.contains("\"voyage.atmosphere\""), "the composition names the atmosphere slot");
}

#[test]
fn the_columns_stack_below_the_threshold() {
    let mut ws = mount("composition-stacked", "rest", 900., 900.);
    assert!(ws.cx.update(|_, cx| ws.workspace.read(cx).page.read(cx).stacked));
    ws.cx.simulate_resize(size(px(1440.), px(900.)));
    ws.cx.run_until_parked();
    assert!(!ws.cx.update(|_, cx| ws.workspace.read(cx).page.read(cx).stacked));
}

/// A theme switch lays everything out again; what the person made of the view comes through it, there and back.
#[test]
fn a_theme_switch_keeps_the_view_state() {
    let mut ws = mount("composition-view-state", "rest", 1440., 520.);
    let workspace = ws.workspace.clone();
    ws.cx.update(|window, cx| {
        let (page, live, shell) = {
            let workspace = workspace.read(cx);
            (workspace.page.clone(), workspace.live.clone(), workspace.shell.clone())
        };
        page.update(cx, |page, cx| {
            page.selected = Some(page.blocks[2].entity_id());
            page.split = 7;
            let block = page.blocks[0].clone();
            block.update(cx, |block, _| (block.height, block.fits) = (280., false));
            cx.notify();
        });
        live.update(cx, |live, cx| {
            live.step = Some("st_2".into());
            live.follow.pause(3);
            live.slice.press_approve();
            cx.notify();
        });
        shell.update(cx, |shell, cx| shell.set_width(280., cx));
        let focus = live.read(cx).resource.clone();
        window.focus(&focus, cx);
    });
    ws.cx.run_until_parked();
    // The page and the log are read partway down.
    ws.cx.update(|window, cx| {
        window.refresh();
        let workspace = workspace.read(cx);
        let page = workspace.page.read(cx).scroll().clone();
        assert!(page.max_offset().y > px(120.), "the page is taller than the window");
        page.set_offset(point(px(0.), px(-120.)));
        let log = workspace.live.read(cx).follow.scroll().clone();
        log.set_offset(point(px(0.), -log.max_offset().y / 2.));
    });
    ws.cx.run_until_parked();
    let before = ws.view_state();
    assert_eq!((before.selected, before.split, before.sidebar), (Some(2), 7, (280., true)));
    assert_eq!(before.approval, "pressed");
    assert!(before.paused_at.is_some() && before.page.is_some_and(|place| place.item > 0 || place.at < px(0.)));

    ws.switch(FIELDNOTES);
    assert_eq!(ws.view_state(), before, "Midnight to Fieldnotes");
    ws.switch(MIDNIGHT);
    assert_eq!(ws.view_state(), before, "and back");
}


/// The two built-in packs share their type and spacing, so a switch between them moves no block. Here the switch also
/// lays the block above the reading position out taller, as a pack with other metrics would: the place the person was
/// reading stays where it was drawn.
#[test]
fn the_reading_position_holds_when_a_switch_moves_the_blocks_above_it() {
    let mut ws = mount("composition-reading-position", "rest", 900., 400.);
    let workspace = ws.workspace.clone();
    let page = ws.cx.update(|_, cx| workspace.read(cx).page.clone());
    assert!(ws.cx.update(|_, cx| page.read(cx).stacked), "the columns stack, so the blocks read top to bottom");
    ws.cx.update(|window, cx| {
        window.refresh();
        page.read(cx).scroll().set_offset(point(px(0.), px(-500.)));
    });
    ws.cx.run_until_parked();
    let before = ws.view_state().page.expect("the page is drawn");
    assert_eq!(before.item, 1, "the second block is at the top, the first scrolled past");

    ws.cx.update(|_, cx| {
        page.update(cx, |page, cx| {
            let first = page.blocks[0].clone();
            first.update(cx, |block, _| (block.height, block.fits) = (380., false));
        });
        let selection = Selection {
            explicit: Picks { appearance: Some(PackRef::new(FIELDNOTES, theme::BUILT_IN_VERSION)), ..Default::default() },
            ..Default::default()
        };
        theme::select(selection, cx).unwrap();
    });
    ws.next_frame();
    let tops = ws.cx.update(|_, cx| page.read(cx).drawn());
    assert!(tops[1].top() - tops[0].top() > px(328.), "the first block is drawn taller than before the switch");
    assert_eq!(ws.view_state().page, Some(before), "the second block is drawn where it was");
}
