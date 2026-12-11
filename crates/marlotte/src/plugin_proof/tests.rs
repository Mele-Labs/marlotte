use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;

use gpui::{point, Bounds, Modifiers, Pixels, Point, TestAppContext, VisualTestContext, WindowHandle};

use super::*;
use crate::labels::LabelBook;
use crate::plugin_host::page::{Edit, Gesture, Spot, PRESETS};
use crate::toast::HIDE_AFTER;
use crate::shared_states::{State, Why, FIXTURE_CAUSE};
use crate::theme::tests::scratch;

/// A test app that lays text out with Core Text, as the real window does.
fn app() -> TestAppContext {
    TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()))
}

/// The proof's window, drawn once, with both plugins installed.
struct Open {
    proof: Entity<PluginProof>,
    page: Entity<Page>,
    cx: VisualTestContext,
    dir: PathBuf,
}

fn open(name: &str, cx: &mut TestAppContext) -> Open {
    let dir = scratch(name);
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install(cx).unwrap();
    });
    let window: WindowHandle<PluginProof> = cx.add_window(|_, cx| PluginProof::new(cx));
    cx.run_until_parked();
    let page = window.update(cx, |proof, _, _| proof.page.clone()).unwrap();
    let proof = window.entity(cx).unwrap();
    Open { proof, page, cx: VisualTestContext::from_window(window.into(), cx), dir }
}

impl Open {
    fn bounds(&mut self, selector: String) -> Option<Bounds<Pixels>> {
        self.cx.run_until_parked();
        self.cx.debug_bounds(Box::leak(selector.into_boxed_str()))
    }

    fn drawn(&mut self, selector: String) -> Bounds<Pixels> {
        self.bounds(selector.clone()).unwrap_or_else(|| panic!("{selector} is drawn"))
    }

    /// The bounds of the element labelled `name` in `role`, if the last frame drew it.
    fn label(&mut self, role: Role, name: &str) -> Option<Bounds<Pixels>> {
        self.cx.run_until_parked();
        self.cx.update(|window, cx| {
            cx.global::<LabelBook>().find(window.window_handle().window_id(), role, name).map(|drawn| drawn.bounds)
        })
    }

    fn page<R>(&mut self, read: impl FnOnce(&Page, &App) -> R) -> R {
        let page = self.page.clone();
        self.cx.update(|_, cx| read(page.read(cx), cx))
    }

    fn with_page<R>(&mut self, change: impl FnOnce(&mut Page, &mut Window, &mut Context<Page>) -> R) -> R {
        let page = self.page.clone();
        let result = self.cx.update(|window, cx| page.update(cx, |page, cx| change(page, window, cx)));
        self.cx.run_until_parked();
        result
    }

    fn order(&mut self) -> Vec<String> {
        self.page(|page, cx| page.blocks.iter().map(|block| block.read(cx).spec["instance_id"].as_str().unwrap().to_owned()).collect())
    }

    fn heights(&mut self) -> Vec<f32> {
        self.page(|page, cx| page.blocks.iter().map(|block| block.read(cx).height).collect())
    }

    fn export(&mut self) -> Vec<u8> {
        self.page(|page, cx| serde_json::to_vec(&page.export(cx)).unwrap())
    }

    fn undo_len(&mut self) -> usize {
        self.page(|page, _| page.undo.len())
    }

    fn focus(&mut self, handle: impl FnOnce(&Page, &App) -> FocusHandle) {
        let handle = self.page(handle);
        self.cx.update(|window, cx| window.focus(&handle, cx));
        self.cx.run_until_parked();
    }

    fn focused(&mut self, handle: impl FnOnce(&Page, &App) -> FocusHandle) -> bool {
        let handle = self.page(handle);
        self.cx.update(|window, _| handle.is_focused(window))
    }

    /// What has focus, by the host's name for it: `handle-0`, `frame-1`, `inspector-close`, `page`, `tool-2` for the
    /// toolbar's third tool; `none` or `other`.
    fn focused_name(&mut self) -> String {
        let (proof, page) = (self.proof.clone(), self.page.clone());
        self.cx.update(|window, cx| {
            let Some(focused) = window.focused(cx) else { return "none".into() };
            if let Some(place) = proof.read(cx).tools.iter().position(|tool| *tool == focused) {
                return format!("tool-{place}");
            }
            let page = page.read(cx);
            if focused == page.close {
                return "inspector-close".into();
            }
            if focused == page.focus {
                return "page".into();
            }
            for (place, block) in page.blocks.iter().enumerate() {
                let block = block.read(cx);
                let handles = [("handle", &block.handle), ("resize", &block.resize), ("frame", &block.frame),
                    ("content", &block.content), ("inspect", &block.inspect), ("action", &block.action), ("read", &block.read)];
                if let Some((name, _)) = handles.iter().find(|(_, handle)| **handle == focused) {
                    return format!("{name}-{place}");
                }
            }
            "other".into()
        })
    }

    fn keys(&mut self, keys: &str) {
        self.cx.simulate_keystrokes(keys);
        self.cx.run_until_parked();
    }

    /// Presses and lets go of one key, as a control's keyboard click needs.
    fn press_key(&mut self, key: &'static str) {
        self.keys(key);
        self.cx.simulate_event(gpui::KeyUpEvent { keystroke: gpui::Keystroke::parse(key).unwrap() });
        self.cx.run_until_parked();
    }

    /// A left-button drag in steps, so the host sees a stream of moves as a pointer gives it.
    fn drag(&mut self, from: Point<Pixels>, to: Point<Pixels>) {
        self.press(from);
        self.move_to(from, to);
        self.release(to);
    }

    fn press(&mut self, at: Point<Pixels>) {
        self.cx.simulate_mouse_down(at, MouseButton::Left, Modifiers::none());
        self.cx.run_until_parked();
    }

    fn move_to(&mut self, from: Point<Pixels>, to: Point<Pixels>) {
        self.move_holding(from, to, Modifiers::none());
    }

    /// A left-button move in steps with `modifiers` held, Option for a copy.
    fn move_holding(&mut self, from: Point<Pixels>, to: Point<Pixels>, modifiers: Modifiers) {
        for step in 1..=4 {
            let t = step as f32 / 4.;
            let at = point(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
            self.cx.simulate_mouse_move(at, MouseButton::Left, modifiers);
            self.cx.run_until_parked();
        }
    }

    fn release(&mut self, at: Point<Pixels>) {
        self.cx.simulate_mouse_up(at, MouseButton::Left, Modifiers::none());
        self.cx.run_until_parked();
    }

    /// Puts `specs` on the proof's page in place of its own.
    fn reload(&mut self, specs: Vec<Value>) {
        let proof = self.proof.clone();
        self.page = self.cx.update(|_, cx| proof.update(cx, |proof, cx| {
            proof.page = cx.new(|cx| Page::new(specs, cx));
            cx.notify();
            proof.page.clone()
        }));
        self.cx.run_until_parked();
    }

    fn spot(&mut self, instance: &str) -> Spot {
        self.page(|page, cx| {
            let block = page.blocks.iter().find(|block| block.read(cx).spec["instance_id"] == instance).unwrap();
            page.spot(block.entity_id()).unwrap()
        })
    }

    fn announced(&mut self) -> Option<String> {
        self.page(|page, _| page.announced.as_ref().map(ToString::to_string))
    }

    fn toast(&mut self) -> (Option<String>, bool) {
        self.page(|page, cx| {
            let toast = page.toast.read(cx);
            (toast.words().map(ToString::to_string), toast.offers_undo())
        })
    }

    fn click(&mut self, at: Point<Pixels>) {
        self.cx.simulate_click(at, Modifiers::none());
        self.cx.run_until_parked();
    }

    /// The element labelled `name` in `role` as the last frame drew it.
    fn found(&mut self, role: Role, name: &str) -> crate::labels::Drawn {
        self.cx.run_until_parked();
        self.cx.update(|window, cx| cx.global::<LabelBook>().find(window.window_handle().window_id(), role, name).cloned())
            .unwrap_or_else(|| panic!("{name} is drawn"))
    }

    /// The tooltip the pointer resting on `at` shows.
    fn tip(&mut self, at: Point<Pixels>) -> String {
        self.cx.simulate_mouse_move(at, None, Modifiers::none());
        self.cx.executor().advance_clock(std::time::Duration::from_secs(2));
        self.cx.run_until_parked();
        self.cx.update(|window, cx| cx.global::<LabelBook>().drawn(window.window_handle().window_id()).iter()
            .find(|drawn| drawn.role == Role::Tooltip).map(|tip| tip.name.to_string()))
            .expect("resting on it shows the tooltip")
    }

    fn matrix(&mut self) -> Entity<Matrix> {
        self.page(|page, cx| page.blocks[AUDIT].read(cx).view().cloned()).expect("the audit has its view").downcast().unwrap()
    }

    fn close(self) {
        std::fs::remove_dir_all(self.dir).unwrap();
    }
}

fn within(inner: Bounds<Pixels>, outer: Bounds<Pixels>) -> bool {
    inner.left() >= outer.left() && inner.right() <= outer.right() && inner.top() >= outer.top() && inner.bottom() <= outer.bottom()
}

/// A point just past the middle of `bounds`, where a pointer drop lands after that block.
fn past_middle(bounds: Bounds<Pixels>) -> Point<Pixels> {
    point(bounds.center().x, bounds.center().y + px(1.))
}

const PACK_IMPORT: &str = "harbor.checks.pack-import";
const MIDNIGHT_AUDIT: &str = "harbor.audit.midnight-contrast";
const LIVE_SWITCH: &str = "harbor.checks.live-switch";

#[test]
fn the_host_draws_a_registered_kind_from_its_render_description() {
    let mut cx = app();
    let mut open = open("plugin-kind", &mut cx);
    // Fleet registers no view at all: everything in its block is the host's drawing of the kind.
    assert!(open.page(|page, cx| page.blocks[0].read(cx).view().is_none()));
    for place in [0, 2] {
        let slot = open.drawn(format!("slot-{place}"));
        let parts = ["check-run.result", "check-run.name", "check-run.detail", "check-run.evidence"]
            .map(|part| open.drawn(format!("{part}-{place}")));
        assert!(parts.iter().all(|part| within(*part, slot)), "every part in the content slot: {parts:?} in {slot:?}");
        assert!(parts.windows(2).all(|pair| pair[0].bottom() <= pair[1].top()), "in the description's order: {parts:?}");
    }
    // Stitch's kind is drawn the same way, with its one custom view under the described lines.
    let slot = open.drawn(format!("slot-{AUDIT}"));
    let summary = open.drawn(format!("contrast-audit.summary-{AUDIT}"));
    let frame = open.drawn(format!("frame-{AUDIT}"));
    assert!(within(summary, slot) && within(frame, slot) && summary.bottom() <= frame.top());
    open.close();
}

#[test]
fn every_host_control_and_the_custom_view_have_accessible_names() {
    let mut cx = app();
    let mut open = open("plugin-labels", &mut cx);
    for title in ["Pack import checks", "Midnight contrast audit", "Live switch checks"] {
        for (role, name) in [
            (Role::Group, title.to_owned()),
            (Role::Button, format!("Move {title}")),
            (Role::Button, format!("Inspect {title}")),
            (Role::Splitter, format!("Resize {title}")),
        ] {
            let bounds = open.label(role, &name).unwrap_or_else(|| panic!("{role:?} {name:?} is labelled"));
            assert!(bounds.size.width > px(0.) && bounds.size.height > px(0.), "{name} has a size");
        }
    }
    assert!(open.label(Role::Region, "Contrast matrix").is_some(), "the custom view's region takes the manifest's label");
    let cells = open.cx.update(|window, cx| {
        cx.global::<LabelBook>().drawn(window.window_handle().window_id()).iter().filter(|drawn| drawn.role == Role::Cell).count()
    });
    assert_eq!(cells, 3 * 4, "the plugin names its own cells");
    for tool in ["Turn off Stitch Sync", "Fail Stitch Sync", "Next audit fixture", "Undo"] {
        assert!(open.label(Role::Button, tool).is_some(), "{tool}");
    }
    open.close();
}

#[test]
fn pointer_and_keyboard_moves_land_on_the_same_place_with_one_undo_entry_each() {
    let mut cx = app();
    let mut open = open("plugin-move", &mut cx);
    let start = open.order();
    assert_eq!(start, [PACK_IMPORT, MIDNIGHT_AUDIT, LIVE_SWITCH]);

    for (target, down) in [(1, "down"), (2, "down down")] {
        // The pointer: the first block's handle, past the middle of the block at `target`.
        let handle = open.drawn("handle-0".into()).center();
        let over = past_middle(open.drawn(format!("block-{target}")));
        open.drag(handle, over);
        let by_pointer = open.order();
        assert_eq!(by_pointer[target], PACK_IMPORT);
        assert_eq!(open.page(|page, _| page.undo.clone()).len(), 1, "one entry for the whole drag");
        open.keys("cmd-z");
        assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));

        // The keyboard: Space picks it up, the arrows aim, Space lands it.
        open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
        open.keys(&format!("space {down} space"));
        assert_eq!(open.order(), by_pointer, "the keyboard lands where the pointer did");
        let block = open.page(|page, _| page.blocks[target].entity_id());
        assert_eq!(open.page(|page, _| page.undo.clone()), [Edit::Move { block, from: Spot::new(0, 0), to: Spot::new(0, target) }]);
        open.keys("cmd-z");
        assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));
    }

    // And up: the last block, before the middle of the block at `target`.
    for (target, up) in [(1, "up"), (0, "up up")] {
        let handle = open.drawn("handle-2".into()).center();
        let over = open.drawn(format!("block-{target}")).center() - point(px(0.), px(1.));
        open.drag(handle, over);
        let by_pointer = open.order();
        assert_eq!(by_pointer[target], LIVE_SWITCH);
        assert_eq!(open.undo_len(), 1, "one entry for the whole drag");
        open.keys("cmd-z");
        assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));

        open.focus(|page, cx| page.blocks[2].read(cx).handle.clone());
        open.keys(&format!("space {up} space"));
        assert_eq!(open.order(), by_pointer, "the keyboard lands where the pointer did");
        let block = open.page(|page, _| page.blocks[target].entity_id());
        assert_eq!(open.page(|page, _| page.undo.clone()), [Edit::Move { block, from: Spot::new(0, 2), to: Spot::new(0, target) }]);
        open.keys("cmd-z");
        assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));
    }

    // Escape puts a held block back with no entry, from the keyboard and mid-drag from the pointer.
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down down escape");
    assert_eq!((open.order(), open.undo_len(), open.page(|page, _| page.gesture.clone())), (start.clone(), 0, None));
    let handle = open.drawn("handle-0".into()).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.press(handle);
    open.move_to(handle, over);
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { to: Spot { index: 2, .. }, pointer: true, .. })));
    open.keys("escape");
    open.release(over);
    assert_eq!((open.order(), open.undo_len(), open.page(|page, _| page.gesture.clone())), (start, 0, None));

    // Between columns: the pointer over the right column, past the middle of its block, and the keyboard's Right then
    // Down land the block in the same place, each in one entry.
    open.reload(column_specs());
    let start = open.order();
    let handle = open.drawn("handle-0".into()).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.drag(handle, over);
    let by_pointer = open.order();
    assert_eq!((open.spot(PACK_IMPORT), open.undo_len()), (Spot::new(1, 1), 1));
    open.keys("cmd-z");
    assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space right");
    assert_eq!(open.announced().as_deref(), Some("Column Right, position 1 of 2"));
    open.keys("down");
    assert_eq!(open.announced().as_deref(), Some("Column Right, position 2 of 2"));
    open.keys("space");
    assert_eq!(open.order(), by_pointer, "the keyboard lands where the pointer did");
    let block = open.page(|page, cx| page.blocks.iter().find(|block| block.read(cx).spec["instance_id"] == PACK_IMPORT).unwrap().entity_id());
    assert_eq!(open.page(|page, _| page.undo.clone()), [Edit::Move { block, from: Spot::new(0, 0), to: Spot::new(1, 1) }]);
    open.keys("cmd-z");
    assert_eq!((open.order(), open.undo_len()), (start, 0));

    // The column split: the divider dragged to the grid's fifth column, and Option-Left twice, land on 5/7.
    let (left, right) = (open.drawn("column-0".into()), open.drawn("column-1".into()));
    let divider = open.drawn("column-divider".into()).center();
    let fifth = left.left() + (right.right() - left.left()) * (5. / 12.);
    open.drag(divider, point(fifth, divider.y));
    assert_eq!(open.page(|page, _| (page.split, page.undo.clone())), (5, vec![Edit::Split { from: 7, to: 5 }]));
    assert_eq!(open.announced().as_deref(), Some("Column Left, 5 of 12"), "the drop says the split");
    open.keys("cmd-z");
    assert_eq!(open.page(|page, _| (page.split, page.undo.len())), (7, 0));
    assert_eq!(open.announced().as_deref(), Some("Column Left, 7 of 12"), "so does its undoing");
    open.focus(|page, _| page.divider.clone());
    // Its focus ring stands clear of both columns' cards by a whole spacing step.
    let (reach, clear) = open.cx.update(|_, cx| {
        let theme = theme::current(cx);
        (theme.focus_offset() + theme.focus_width(), theme.space("2"))
    });
    let (left, hit, right) = (open.drawn("column-0".into()), open.drawn("column-divider".into()), open.drawn("column-1".into()));
    assert!(hit.left() - reach - left.right() >= clear && right.left() - (hit.right() + reach) >= clear, "{left:?} {hit:?} {right:?}");
    open.keys("alt-left");
    assert_eq!(open.announced().as_deref(), Some("Column Left, 6 of 12"), "and each step");
    open.keys("alt-left");
    assert_eq!(open.page(|page, _| (page.split, page.undo.len())), (5, 2), "one entry for each step");
    open.keys("alt-left alt-left");
    assert_eq!(open.page(|page, _| (page.split, page.undo.len())), (4, 3), "kept to 4/8");
    let narrow = open.drawn("column-0".into()).size.width / open.drawn("column-1".into()).size.width;
    assert!((narrow - 0.5).abs() < 0.01, "4/8 of the grid: {narrow}");
    open.close();
}

#[test]
fn resize_is_continuous_kept_to_the_kinds_bounds_and_one_entry_per_drag() {
    let mut cx = app();
    let mut open = open("plugin-resize", &mut cx);
    let (min, max) = open.cx.update(|_, cx| plugin_host::page::bounds("contrast-audit", cx));
    let hit = open.cx.update(|_, cx| f32::from(theme::current(cx).layout("resize_hit_min")));
    assert_eq!(open.heights()[AUDIT], 340.);

    // Continuous: the height follows the pointer by a fraction of a point.
    let strip = open.drawn(format!("resize-{AUDIT}")).center();
    let by = point(strip.x, strip.y + px(37.5));
    open.drag(strip, by);
    assert_eq!(open.heights()[AUDIT], 377.5);
    assert_eq!(open.drawn(format!("block-{AUDIT}")).size.height, px(377.5 + hit), "the wrapper is drawn at that height");
    let block = open.page(|page, _| page.blocks[AUDIT].entity_id());
    assert_eq!(open.page(|page, _| page.undo.clone()), [Edit::Resize { block, from: 340., to: 377.5, fitted: false }]);

    // Kept to the kind's bounds however far the pointer goes, and still one entry for the drag.
    let strip = open.drawn(format!("resize-{AUDIT}")).center();
    open.press(strip);
    open.move_to(strip, point(strip.x, strip.y - px(1000.)));
    assert_eq!(open.heights()[AUDIT], min);
    open.move_to(point(strip.x, strip.y - px(1000.)), point(strip.x, strip.y + px(2000.)));
    assert_eq!(open.heights()[AUDIT], max);
    open.release(point(strip.x, strip.y + px(2000.)));
    assert_eq!(open.undo_len(), 2);

    // Escape mid-drag puts the height back with no entry.
    let strip = open.drawn(format!("resize-{AUDIT}")).center();
    open.press(strip);
    open.move_to(strip, point(strip.x, strip.y - px(90.25)));
    assert_eq!(open.heights()[AUDIT], max - 90.25);
    open.keys("escape");
    open.release(point(strip.x, strip.y - px(90.25)));
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (max, 2));

    // From the keyboard an arrow steps the focused strip by 4 pt, Option and an arrow is the same step, and Home and End
    // go to the kind's bounds. Steps in a row on one strip are one entry, which a run back to where it began removes.
    open.cx.update(|window, _| window.activate_window());
    let last = |open: &mut Open| open.page(|page, _| page.undo.last().cloned());
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).resize.clone());
    open.keys("up up alt-up");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (max - 12., 3));
    open.keys("down home");
    assert_eq!((open.heights()[AUDIT], last(&mut open)), (min, Some(Edit::Resize { block, from: max, to: min, fitted: false })));
    open.keys("end");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (max, 2));

    // Another action ends the entry: a step after an undo is its own, not part of the drag's before it.
    open.keys("up cmd-z");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (max, 2));
    open.keys("up");
    assert_eq!(last(&mut open), Some(Edit::Resize { block, from: max, to: max - 4., fitted: false }));

    // So does the strip losing focus.
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).handle.clone());
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).resize.clone());
    open.keys("up");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (max - 8., 4));
    open.keys("cmd-z cmd-z cmd-z cmd-z");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (340., 0));
    open.close();
}

#[test]
fn the_custom_view_owns_its_gestures_and_the_handle_sits_outside_it() {
    let mut cx = app();
    let mut open = open("plugin-view", &mut cx);
    let (gutter, padding) = open.cx.update(|_, cx| {
        let theme = theme::current(cx);
        (theme.layout("drag_gutter"), theme.space("4"))
    });
    let (handle, frame, card) = (
        open.drawn(format!("handle-{AUDIT}")),
        open.drawn(format!("frame-{AUDIT}")),
        open.drawn(format!("card-{AUDIT}")),
    );
    // The handle is in the gutter reserved at the card's leading edge, inside the card and outside the custom content.
    assert!(card.contains(&handle.origin) && card.contains(&handle.bottom_right()), "the handle is in the card: {handle:?} {card:?}");
    assert!(handle.right() <= card.left() + padding + gutter, "the handle is in the gutter: {handle:?} {card:?}");
    assert!(handle.bottom() <= frame.top() && !handle.intersects(&frame), "the handle is outside the custom view: {handle:?} {frame:?}");

    // A pointer sweep across the matrix is the plugin's: the block neither moves nor resizes, and nothing is undoable.
    let (order, heights) = (open.order(), open.heights());
    let (from, to) = (open.drawn("cell-0-0".into()).center(), open.drawn("cell-2-3".into()).center());
    open.drag(from, to);
    let matrix = open.matrix();
    assert_eq!(open.cx.update(|_, cx| matrix.read(cx).sweep), Some(((0, 0), (2, 3))));
    assert_eq!((open.order(), open.heights(), open.undo_len()), (order.clone(), heights.clone(), 0));
    assert_eq!(open.page(|page, _| page.gesture.clone()), None);

    // So are its arrow keys, once focus is inside it.
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).frame.clone());
    open.keys("enter right down");
    assert_eq!(open.cx.update(|_, cx| matrix.read(cx).cursor), (1, 1));
    assert_eq!((open.order(), open.heights(), open.undo_len()), (order, heights, 0));
    open.close();
}

/// The owner's ruling 3: the whole drag gutter is reserved whatever the handle is doing, so the title and the content
/// slot keep their x and width with the handle hidden, hovered, focused, held from the keyboard or the pointer, and
/// shown on a selected block whose handle has lost focus.
#[test]
fn the_title_and_content_keep_their_place_in_every_handle_state() {
    let mut cx = app();
    let mut open = open("plugin-gutter", &mut cx);
    let (gutter, padding) = open.cx.update(|_, cx| {
        let theme = theme::current(cx);
        (theme.layout("drag_gutter"), theme.space("4"))
    });
    let place = |open: &mut Open| {
        let (title, slot) = (open.drawn(format!("title-{AUDIT}")), open.drawn(format!("slot-{AUDIT}")));
        (title.left(), slot.left(), slot.size.width)
    };
    let hidden = place(&mut open);
    let card = open.drawn(format!("card-{AUDIT}"));
    assert!(hidden.0 >= card.left() + padding + gutter, "the title starts past the whole gutter: {hidden:?} {card:?}");

    let title = open.drawn(format!("title-{AUDIT}"));
    open.cx.simulate_mouse_move(title.center(), None, Modifiers::none());
    let mut states = vec![("hovered", place(&mut open))];
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).handle.clone());
    states.push(("focused", place(&mut open)));
    open.press_key("space");
    assert!(open.page(|page, _| page.gesture.is_some()), "held from the keyboard");
    states.push(("held from the keyboard", place(&mut open)));
    open.press_key("space");
    open.press_key("tab");
    let selected = open.page(|page, _| page.selected == Some(page.blocks[AUDIT].entity_id()));
    assert!(selected && !open.focused(|page, cx| page.blocks[AUDIT].read(cx).handle.clone()), "selected, its handle shown without focus");
    states.push(("shown", place(&mut open)));
    let handle = open.drawn(format!("handle-{AUDIT}")).center();
    open.press(handle);
    assert!(open.page(|page, _| page.gesture.is_some()), "held by the pointer");
    states.push(("held by the pointer", place(&mut open)));
    open.release(handle);
    for (state, at) in states {
        assert_eq!(at, hidden, "{state}: the title and content slot are where they are with the handle hidden");
    }
    open.close();
}

#[test]
fn focus_enters_and_leaves_the_custom_view_and_returns_to_the_control_that_opened_the_inspector() {
    let mut cx = app();
    let mut open = open("plugin-focus", &mut cx);
    let frame = |page: &Page, cx: &App| page.blocks[AUDIT].read(cx).frame.clone();
    let content = |page: &Page, cx: &App| page.blocks[AUDIT].read(cx).content.clone();
    let inspect = |page: &Page, cx: &App| page.blocks[AUDIT].read(cx).inspect.clone();

    open.focus(frame);
    open.keys("enter");
    assert!(open.focused(content), "Enter on the frame moves focus into the content");
    open.keys("escape");
    assert!(open.focused(frame), "Escape in the content gives focus back to the frame");

    // Opened by pointer: focus goes to the inspector and, on Escape, back to the Inspect button.
    let button = open.drawn(format!("inspect-{AUDIT}")).center();
    open.click(button);
    assert!(open.focused(|page, _| page.close.clone()));
    assert!(open.label(Role::Region, "Inspector: Midnight contrast audit").is_some());
    assert!(open.label(Role::Button, "Close inspector").is_some());
    open.keys("escape");
    assert!(open.page(|page, _| page.inspecting.is_none()));
    assert!(open.focused(inspect), "Escape returns focus to the Inspect button");
    assert!(open.label(Role::Region, "Inspector: Midnight contrast audit").is_none());

    // Opened from the keyboard and closed by its Close button: the same return.
    open.press_key("enter");
    assert!(open.focused(|page, _| page.close.clone()));
    let close = open.label(Role::Button, "Close inspector").unwrap().center();
    open.click(close);
    assert!(open.page(|page, _| page.inspecting.is_none()));
    assert!(open.focused(inspect));
    open.close();
}

/// Opened from a shared state's read button, the inspector gives focus back to that button, by Escape or by Close.
#[test]
fn an_inspector_opened_from_a_read_button_returns_focus_to_it() {
    let mut cx = app();
    let mut open = open("plugin-read-return", &mut cx);
    assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(Outcome::Offline), cx)));
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).read.clone());
    open.press_key("enter");
    assert!(open.focused(|page, _| page.close.clone()), "View cached opens the inspector");
    open.keys("escape");
    assert_eq!(open.focused_name(), format!("read-{AUDIT}"), "Escape returns focus to View cached");

    let cached = open.label(Role::Button, "View cached").unwrap().center();
    open.click(cached);
    let close = open.label(Role::Button, "Close inspector").unwrap().center();
    open.click(close);
    assert_eq!(open.focused_name(), format!("read-{AUDIT}"), "Close returns focus to View cached");
    open.close();
}

#[test]
fn below_the_width_both_need_the_inspector_is_a_sheet_in_place_of_the_blocks_with_close_at_its_top_left() {
    let mut cx = app();
    let mut open = open("plugin-sheet", &mut cx);
    let inspect = |page: &Page, cx: &App| page.blocks[AUDIT].read(cx).inspect.clone();
    open.cx.simulate_resize(gpui::size(px(400.), px(800.)));
    open.cx.run_until_parked();

    let button = open.drawn(format!("inspect-{AUDIT}")).center();
    open.click(button);
    let sheet = open.drawn("inspector".into());
    let page = open.drawn("plugin-page".into());
    assert_eq!((sheet.left(), sheet.right()), (page.left(), page.right()), "the sheet takes the page's whole width");
    assert!(open.bounds(format!("card-{AUDIT}")).is_none(), "the sheet replaces the blocks");
    let close = open.label(Role::Button, "Close inspector").unwrap();
    let heading = open.label(Role::Region, "Inspector: Midnight contrast audit").unwrap();
    assert!(close.left() - heading.left() < px(20.) && close.top() - heading.top() < px(20.), "Close is at the sheet's top left");

    open.keys("escape");
    assert!(open.focused(inspect), "closing the sheet returns focus to the Inspect button");
    assert!(open.bounds(format!("card-{AUDIT}")).is_some(), "the blocks are back");

    // Wide enough for both, the inspector sits beside the blocks.
    open.cx.simulate_resize(gpui::size(px(1200.), px(800.)));
    open.press_key("enter");
    let panel = open.drawn("inspector".into());
    assert!(open.drawn(format!("card-{AUDIT}")).right() <= panel.left());
    // Beside, the title has a line to itself under the eyebrow, as 10B stacks them.
    let title = open.label(Role::Heading, "Midnight contrast audit").unwrap();
    let close = open.label(Role::Button, "Close inspector").unwrap();
    assert!(title.size.height < close.size.height, "the title sits on one line: {title:?}");
    assert!(title.top() > panel.top() + px(24.), "the title is under the eyebrow: {title:?} in {panel:?}");
    open.close();
}

#[test]
fn a_narrow_header_wraps_under_the_title_and_a_wide_view_scrolls_sideways_and_fades_where_it_is_cut() {
    let mut cx = app();
    let mut open = open("plugin-narrow", &mut cx);
    let scroll = |open: &mut Open| open.page(|page, cx| page.blocks[AUDIT].read(cx).scroll.max_offset());
    open.cx.simulate_resize(gpui::size(px(360.), px(800.)));
    open.cx.run_until_parked();

    let (title, source) = (open.drawn(format!("title-{AUDIT}")), open.drawn(format!("source-{AUDIT}")));
    assert!(source.top() >= title.bottom(), "at 360 the source wraps onto its own line");
    assert_eq!(source.left(), title.left(), "and starts under the title, past the gutter");
    let cut = scroll(&mut open);
    assert!(cut.x > px(0.), "the matrix keeps its columns and scrolls sideways");
    assert!(cut.y > px(0.), "the slot cuts the matrix at the bottom");
    let (fade, frame) = (open.drawn(format!("fade-{AUDIT}")), open.drawn(format!("frame-{AUDIT}")));
    assert_eq!(fade.bottom(), frame.bottom(), "the fade sits on the frame's bottom edge");

    open.cx.simulate_resize(gpui::size(px(1200.), px(800.)));
    open.cx.run_until_parked();
    assert_eq!(scroll(&mut open), Point::default(), "wide, the whole matrix shows");
    assert!(open.bounds(format!("fade-{AUDIT}")).is_none(), "and nothing fades");
    open.close();
}

#[test]
fn tab_walks_the_page_in_reading_order_and_shift_tab_walks_it_back() {
    let mut cx = app();
    let mut open = open("plugin-tab", &mut cx);
    let order = ["handle-0", "inspect-0", "resize-0", "handle-1", "inspect-1", "frame-1", "resize-1", "handle-2", "inspect-2", "resize-2"];
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    let mut seen = vec![open.focused_name()];
    for _ in 1..order.len() {
        open.keys("tab");
        seen.push(open.focused_name());
    }
    assert_eq!(seen, order);
    let mut back = vec![open.focused_name()];
    for _ in 1..order.len() {
        open.keys("shift-tab");
        back.push(open.focused_name());
    }
    assert_eq!(back, order.iter().rev().copied().collect::<Vec<_>>());
    open.close();
}

#[test]
fn the_toolbar_tools_take_focus_before_the_page_and_press_from_the_keyboard() {
    let mut cx = app();
    let mut open = open("plugin-tools", &mut cx);
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    let mut back = vec![];
    for _ in 0..4 {
        open.keys("shift-tab");
        back.push(open.focused_name());
    }
    assert_eq!(back, ["tool-3", "tool-2", "tool-1", "tool-0"], "the toolbar reads before the page");
    // Each tool is a labelled button that draws its ring while focused.
    for name in ["Turn off Stitch Sync", "Fail Stitch Sync", "Next audit fixture", "Undo"] {
        assert!(open.label(Role::Button, name).is_some(), "{name} is a labelled button");
    }
    assert!(open.bounds("tool-ring".into()).is_some(), "the focused tool draws its ring");

    // Tab to Fail and press it with Enter, then Space on the toggle turns the plugin back on.
    open.keys("tab");
    assert_eq!(open.focused_name(), "tool-1");
    open.press_key("enter");
    let status = |open: &mut Open| open.cx.update(|_, cx| cx.global::<Plugins>().status(STITCH).cloned());
    assert!(matches!(status(&mut open), Some(Status::Failed(_))), "Enter on Fail fails Stitch Sync");
    open.keys("shift-tab");
    open.press_key("space");
    assert_eq!(status(&mut open), Some(Status::Enabled), "Space on the toggle turns it back on");
    open.close();
}

#[test]
fn a_pointer_move_with_no_button_down_finishes_the_resize_a_lost_release_left_open() {
    let mut cx = app();
    let mut open = open("plugin-resize-lost-up", &mut cx);
    let strip = open.drawn(format!("resize-{AUDIT}")).center();
    let by = point(strip.x, strip.y + px(20.));
    open.press(strip);
    open.move_to(strip, by);
    assert_eq!(open.heights()[AUDIT], 360.);
    // The release went to another window; the next move comes with no button down.
    let past = point(strip.x, strip.y + px(80.));
    open.cx.simulate_mouse_move(past, None, Modifiers::none());
    open.cx.run_until_parked();
    assert_eq!(open.page(|page, _| page.gesture.clone()), None, "the drag is over");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (360., 1), "where the button was last down, with one entry");
    open.cx.simulate_mouse_move(point(strip.x, strip.y + px(120.)), None, Modifiers::none());
    open.cx.run_until_parked();
    assert_eq!(open.heights()[AUDIT], 360., "and the pointer no longer moves it");
    open.close();
}

#[test]
fn a_keyboard_grab_is_cancelled_when_focus_leaves_the_handle_or_the_pointer_goes_down_elsewhere() {
    let mut cx = app();
    let mut open = open("plugin-grab-cancel", &mut cx);
    // A window tells its views focus moved only while it is the active one.
    open.cx.update(|window, _| window.activate_window());
    open.cx.run_until_parked();
    let start = open.order();
    // Tab away while held: cancelled, nothing moved, no entry.
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down");
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { to: Spot { index: 1, .. }, pointer: false, .. })));
    open.keys("tab");
    assert_eq!((open.order(), open.undo_len(), open.page(|page, _| page.gesture.clone())), (start.clone(), 0, None));

    // A press outside the held block, on the toolbar, which takes no focus: cancelled the same way.
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down down");
    let toolbar = point(px(4.), px(4.));
    open.press(toolbar);
    open.release(toolbar);
    assert_eq!(open.focused_name(), "handle-0", "the press moved no focus");
    assert_eq!((open.order(), open.undo_len(), open.page(|page, _| page.gesture.clone())), (start.clone(), 0, None));
    open.close();
}

#[test]
fn a_pointer_move_with_no_button_down_lands_the_move_a_lost_release_left_open_where_it_was_aimed() {
    let mut cx = app();
    let mut open = open("plugin-move-lost-up", &mut cx);
    let start = open.order();

    // Aimed past the last block when the release went to another window: it lands there, with one entry.
    let handle = open.drawn("handle-0".into()).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.press(handle);
    open.move_to(handle, over);
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { to: Spot { index: 2, .. }, pointer: true, .. })));
    open.cx.simulate_mouse_move(handle, None, Modifiers::none());
    open.cx.run_until_parked();
    assert_eq!(open.page(|page, _| page.gesture.clone()), None, "the drag is over");
    assert_eq!(open.order(), [MIDNIGHT_AUDIT, LIVE_SWITCH, PACK_IMPORT], "where it was aimed, not where the pointer went after");
    assert_eq!(open.undo_len(), 1);
    open.keys("cmd-z");

    // Aimed at its own place: put back, with no entry.
    let handle = open.drawn("handle-0".into()).center();
    open.press(handle);
    open.move_to(handle, point(handle.x, handle.y + px(4.)));
    let away = past_middle(open.drawn("block-2".into()));
    open.cx.simulate_mouse_move(away, None, Modifiers::none());
    open.cx.run_until_parked();
    assert_eq!((open.order(), open.undo_len(), open.page(|page, _| page.gesture.clone())), (start, 0, None));
    open.close();
}

#[test]
fn a_press_inside_the_held_block_keeps_a_keyboard_grab() {
    let mut cx = app();
    let mut open = open("plugin-grab-press-inside", &mut cx);
    open.cx.update(|window, _| window.activate_window());
    open.cx.run_until_parked();
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down");
    let inside = open.drawn("slot-0".into()).center();
    open.press(inside);
    open.release(inside);
    assert_eq!(open.focused_name(), "handle-0", "the press left focus on the handle");
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { to: Spot { index: 1, .. }, pointer: false, .. })));
    open.keys("space");
    assert_eq!(open.order(), [MIDNIGHT_AUDIT, PACK_IMPORT, LIVE_SWITCH]);
    open.close();
}

#[test]
fn a_keyboard_grab_outlasts_the_window_going_inactive() {
    let mut cx = app();
    let mut open = open("plugin-grab-deactivate", &mut cx);
    open.cx.update(|window, _| window.activate_window());
    open.cx.run_until_parked();
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down");
    open.cx.deactivate_window();
    open.cx.run_until_parked();
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { to: Spot { index: 1, .. }, pointer: false, .. })), "still held");
    open.cx.update(|window, _| window.activate_window());
    open.cx.run_until_parked();
    assert_eq!(open.focused_name(), "handle-0");
    open.keys("space");
    assert_eq!(open.order(), [MIDNIGHT_AUDIT, PACK_IMPORT, LIVE_SWITCH]);
    open.close();
}

#[test]
fn focus_entering_a_blocks_handle_or_its_view_selects_the_block() {
    let mut cx = app();
    let mut open = open("plugin-select-on-focus", &mut cx);
    open.cx.update(|window, _| window.activate_window());
    open.cx.run_until_parked();
    let ids = open.page(|page, _| page.blocks.iter().map(|block| block.entity_id()).collect::<Vec<_>>());
    assert_eq!(open.page(|page, _| page.selected), None);
    let undo = open.proof.read_with(&open.cx, |proof, _| proof.tools[3].clone());
    open.cx.update(|window, cx| window.focus(&undo, cx));
    open.keys("tab");
    assert_eq!(open.focused_name(), "handle-0");
    assert_eq!(open.page(|page, _| page.selected), Some(ids[0]), "tabbing to a handle selects its block");
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).frame.clone());
    assert_eq!(open.page(|page, _| page.selected), Some(ids[AUDIT]), "focus on the custom view's frame selects its block");
    open.focus(|page, cx| page.blocks[2].read(cx).handle.clone());
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).content.clone());
    assert_eq!(open.page(|page, _| page.selected), Some(ids[AUDIT]), "so does focus inside the view");
    open.close();
}

#[test]
fn a_landed_move_is_announced_and_the_handles_press_picks_up_and_places() {
    let mut cx = app();
    let mut open = open("plugin-announce", &mut cx);
    let title = "Pack import checks";
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down space");
    let said = format!("Moved {title} to position 2 of 3");
    assert!(open.label(Role::Status, &said).is_some(), "{said:?} is in a status");

    // The press an assistive tool sends the handle, with no key: it picks the block up, then places it.
    let block = open.page(|page, _| page.blocks[1].entity_id());
    open.with_page(|page, _, cx| page.press_handle(block, cx));
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { from: Spot { index: 1, .. }, to: Spot { index: 1, .. }, pointer: false, .. })));
    open.with_page(|page, _, cx| {
        page.aim(2, cx);
        page.press_handle(block, cx);
    });
    assert_eq!((open.page(|page, _| page.gesture.clone()), open.undo_len()), (None, 2));
    assert!(open.label(Role::Status, &format!("Moved {title} to position 3 of 3")).is_some());
    open.close();
}

#[test]
fn undo_while_a_block_is_held_leaves_the_held_block_to_land_where_it_was_aimed() {
    let mut cx = app();
    let mut open = open("plugin-undo-held", &mut cx);
    // One committed move, so undo has something to do: the first block to the end.
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down down space");
    let moved = open.order();
    assert_eq!(moved, [MIDNIGHT_AUDIT, LIVE_SWITCH, PACK_IMPORT]);

    // Pick up the block at place 1 and aim it one down; Cmd-Z mid-gesture changes nothing.
    open.focus(|page, cx| page.blocks[1].read(cx).handle.clone());
    open.keys("space down cmd-z");
    assert_eq!((open.order(), open.undo_len()), (moved, 1));
    assert!(matches!(open.page(|page, _| page.gesture.clone()), Some(Gesture::Move { from: Spot { index: 1, .. }, to: Spot { index: 2, .. }, .. })));
    open.keys("space");
    assert_eq!(open.order(), [MIDNIGHT_AUDIT, PACK_IMPORT, LIVE_SWITCH], "the held block lands where it was aimed");
    assert_eq!(open.undo_len(), 2);
    open.close();
}

/// What a plugin's state must leave alone: the block, its place and size, its instance and its export.
#[derive(Debug, PartialEq)]
struct Kept {
    ids: Vec<gpui::EntityId>,
    order: Vec<String>,
    heights: Vec<f32>,
    block: Bounds<Pixels>,
    slot: Bounds<Pixels>,
    specs: Vec<Value>,
    export: Vec<u8>,
}

fn kept(open: &mut Open) -> Kept {
    Kept {
        ids: open.page(|page, _| page.blocks.iter().map(|block| block.entity_id()).collect()),
        order: open.order(),
        heights: open.heights(),
        block: open.drawn(format!("block-{AUDIT}")),
        slot: open.drawn(format!("slot-{AUDIT}")),
        specs: open.page(|page, cx| page.blocks.iter().map(|block| block.read(cx).spec.clone()).collect()),
        export: open.export(),
    }
}

#[test]
fn turning_off_or_failing_a_plugin_keeps_the_block_and_draws_it_unavailable_in_place() {
    let mut cx = app();
    let mut open = open("plugin-disable", &mut cx);
    let before = kept(&mut open);

    for (off, headline, action) in [
        (None, "Stitch Sync is turned off for this project", "Enable plugin"),
        (Some("Worker exited after a 30 s timeout"), "Stitch Sync failed", "Retry"),
    ] {
        open.cx.update(|_, cx| match off {
            None => plugin_host::set_enabled(STITCH, false, cx),
            Some(why) => plugin_host::fail(STITCH, why, cx),
        });
        let state = open.label(Role::Status, headline).unwrap_or_else(|| panic!("{headline} is drawn"));
        assert_eq!(kept(&mut open), before, "{headline}: the block keeps its identity, place, size, instance and export");
        assert!(within(state, before.slot), "{headline}: drawn in the content slot");
        assert!(open.label(Role::Region, "Contrast matrix").is_none(), "the plugin's view is gone");
        assert!(open.page(|page, cx| page.blocks[AUDIT].read(cx).view().is_none()));
        assert!(open.bounds("check-run.name-0".into()).is_some(), "Fleet's blocks draw on");

        // The state's one action turns the plugin back on, and its view returns in the same frame.
        let button = open.label(Role::Button, action).unwrap_or_else(|| panic!("{action} is drawn")).center();
        open.click(button);
        assert_eq!(open.cx.update(|_, cx| cx.global::<Plugins>().status(STITCH).cloned()), Some(Status::Enabled));
        assert!(open.label(Role::Region, "Contrast matrix").is_some());
        assert_eq!(open.focused_name(), "frame-1", "{action}: focus goes to the view that came back, not nowhere");
        assert_eq!(kept(&mut open), before);
    }
    open.close();
}

#[test]
fn a_state_action_pressed_from_the_keyboard_leaves_focus_on_the_block_it_brought_back() {
    let mut cx = app();
    let mut open = open("plugin-action-focus", &mut cx);
    let action = |page: &Page, cx: &App| page.blocks[AUDIT].read(cx).action.clone();
    // Enable and Retry bring the plugin's view back; Retry on an error fixture clears it. Each lands on the frame.
    for off in [0, 1, 2] {
        open.cx.update(|_, cx| match off {
            0 => plugin_host::set_enabled(STITCH, false, cx),
            1 => plugin_host::fail(STITCH, "Worker exited", cx),
            _ => {}
        });
        if off == 2 {
            assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(Outcome::Error), cx)));
        }
        open.cx.run_until_parked();
        open.focus(action);
        assert_eq!(open.focused_name(), "action-1");
        open.press_key("enter");
        assert!(open.label(Role::Region, "Contrast matrix").is_some(), "case {off}: the view is back");
        assert_eq!(open.focused_name(), "frame-1", "case {off}: focus is on the frame the action brought back");
    }
    open.close();
}

#[test]
fn turning_off_or_failing_a_plugin_while_its_view_has_focus_moves_focus_to_the_state_action() {
    let mut cx = app();
    let mut open = open("plugin-off-focus", &mut cx);
    for (inside, off) in [("content", false), ("frame", false), ("content", true), ("frame", true)] {
        open.cx.update(|_, cx| plugin_host::set_enabled(STITCH, true, cx));
        open.cx.run_until_parked();
        open.focus(|page, cx| {
            let block = page.blocks[AUDIT].read(cx);
            if inside == "content" { block.content.clone() } else { block.frame.clone() }
        });
        assert_eq!(open.focused_name(), format!("{inside}-1"));
        open.cx.update(|_, cx| match off {
            false => plugin_host::set_enabled(STITCH, false, cx),
            true => plugin_host::fail(STITCH, "Worker exited", cx),
        });
        open.cx.run_until_parked();
        assert_eq!(open.focused_name(), "action-1", "from the {inside}, failed {off}: focus moves to the state's action");
    }

    // A fixture's state with no action, over the view, sends focus to the block's handle.
    open.cx.update(|_, cx| plugin_host::set_enabled(STITCH, true, cx));
    open.cx.run_until_parked();
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).frame.clone());
    assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(Outcome::Loading), cx)));
    assert_eq!(open.focused_name(), "handle-1");
    open.close();
}

#[test]
fn each_shared_state_a_fixture_names_draws_in_the_blocks_content_slot() {
    let mut cx = app();
    let mut open = open("plugin-states", &mut cx);
    let before = kept(&mut open);
    for outcome in OUTCOMES {
        assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(outcome), cx)));
        let state = State::from(outcome);
        let (headline, _) = state.words("Stitch Sync");
        let role = if state == State::Loading { Role::ProgressIndicator } else { Role::Status };
        let drawn = open.label(role, &headline).unwrap_or_else(|| panic!("{outcome:?}: {headline} is drawn"));
        assert!(within(drawn, before.slot), "{outcome:?} draws in the content slot: {drawn:?} in {:?}", before.slot);
        assert_eq!(kept(&mut open), before, "{outcome:?} keeps the block");
        assert!(open.label(Role::Region, "Contrast matrix").is_none());
    }
    assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, None, cx)));
    assert!(open.label(Role::Region, "Contrast matrix").is_some());

    // A kind names the states its fixtures can show; it cannot ask for one it does not name.
    assert!(!open.with_page(|page, _, cx| page.set_outcome(0, Some(Outcome::Repair), cx)));
    assert_eq!(open.page(|page, cx| page.blocks[0].read(cx).outcome), None);
    assert!(open.with_page(|page, _, cx| page.set_outcome(0, Some(Outcome::Offline), cx)));
    let offline = open.label(Role::Status, "Provider unreachable").expect("Fleet's block shows the same shared state");
    assert!(within(offline, open.drawn("slot-0".into())));
    open.close();
}

#[test]
fn each_shared_state_draws_a2s_quiet_chip_beside_inspect_and_a2s_buttons() {
    let mut cx = app();
    let mut open = open("plugin-a2", &mut cx);
    let block = open.drawn(format!("block-{AUDIT}"));
    for (outcome, buttons) in [
        (Outcome::Unavailable, &["Read saved summary"][..]),
        (Outcome::Disabled, &["Enable plugin", "Saved receipt"]),
        (Outcome::Offline, &["View cached", "Sync"]),
        (Outcome::Repair, &["Repair and reconnect"]),
        (Outcome::Error, &["Retry", "View log"]),
    ] {
        assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(outcome), cx)));
        let (chip, inspect) = (open.drawn(format!("state-chip-{AUDIT}")), open.drawn(format!("inspect-{AUDIT}")));
        assert!(chip.right() <= inspect.left() && chip.left() > block.center().x, "{outcome:?}: the chip sits right, before Inspect");
        for words in buttons {
            assert!(open.label(Role::Button, words).is_some(), "{outcome:?}: {words} is drawn");
        }
    }
    assert!(open.label(Role::Status, FIXTURE_CAUSE).is_some(), "the error names its cause");
    assert_eq!(State::from(Outcome::Disabled).chip(), ("Disabled", "ink-secondary", "window"));
    // A failure reads in failure ink on the failure tint; every other state stays quiet on the window tint.
    assert_eq!(State::from(Outcome::Error).chip(), ("Error", "failure", "failure-surface"));
    assert_eq!(State::Unavailable(Why::Failed("Exited".into())).chip(), ("Failed", "failure", "failure-surface"));
    for outcome in OUTCOMES.into_iter().filter(|&outcome| outcome != Outcome::Error) {
        let (_, ink, ground) = State::from(outcome).chip();
        assert!(["attention", "primary", "ink-secondary"].contains(&ink) && ground == "window", "{outcome:?}");
    }

    // A read action opens the block's inspector; Enable plugin brings the view back.
    assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(Outcome::Offline), cx)));
    let cached = open.label(Role::Button, "View cached").unwrap().center();
    open.click(cached);
    assert!(open.bounds("inspector".into()).is_some(), "View cached opens the inspector");
    open.press_key("escape");
    assert!(open.with_page(|page, _, cx| page.set_outcome(AUDIT, Some(Outcome::Disabled), cx)));
    let enable = open.label(Role::Button, "Enable plugin").unwrap().center();
    open.click(enable);
    assert!(open.label(Role::Region, "Contrast matrix").is_some(), "Enable plugin brings the view back");
    open.close();
}

#[test]
fn the_resize_strip_holds_a_centred_48_by_8_grip_and_a_height_readout_shows_while_it_has_focus() {
    let mut cx = app();
    let mut open = open("plugin-grip", &mut cx);
    let (strip, grip) = (open.drawn(format!("resize-{AUDIT}")), open.drawn(format!("grip-{AUDIT}")));
    assert_eq!((grip.size.width, grip.size.height), (px(48.), px(8.)), "the keyboard spec's 48 by 8 grip");
    assert!((grip.center().x - strip.center().x).abs() < px(1.) && (grip.center().y - strip.center().y).abs() < px(1.));
    assert!(open.bounds(format!("readout-{AUDIT}")).is_none(), "no readout at rest");

    open.focus(|page, cx| page.blocks[AUDIT].read(cx).resize.clone());
    let readout = open.drawn(format!("readout-{AUDIT}"));
    assert!(readout.right() <= open.drawn(format!("inspect-{AUDIT}")).left(), "the readout sits in the header, before Inspect");
    open.press_key("down");
    assert_eq!(open.focused_name(), format!("resize-{AUDIT}"));
    assert!(open.bounds(format!("readout-{AUDIT}")).is_some(), "the readout stays while the height steps");
    open.close();
}

#[test]
fn a_focused_or_keyboard_grabbed_handle_shows_its_hint_under_the_title() {
    let mut cx = app();
    let mut open = open("plugin-hint", &mut cx);
    assert!(open.bounds(format!("hint-{AUDIT}")).is_none(), "no hint at rest");
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).handle.clone());
    for step in ["focused", "grabbed"] {
        let (title, hint) = (open.drawn(format!("title-{AUDIT}")), open.drawn(format!("hint-{AUDIT}")));
        assert!(hint.top() >= title.bottom() && hint.left() == title.left(), "{step}: the hint sits under the title");
        open.press_key("space");
    }
    // Placed, the handle keeps focus and its hint goes back to what the arrows do.
    assert!(open.page(|page, _| page.gesture.is_none()));
    assert!(open.bounds(format!("hint-{AUDIT}")).is_some());
    open.press_key("tab");
    assert!(open.bounds(format!("hint-{AUDIT}")).is_none(), "gone once focus leaves the handle");
    open.close();
}

#[test]
fn an_aimed_block_shows_the_specimens_landing_line_with_its_end_dots_and_insert_here() {
    let mut cx = app();
    let mut open = open("plugin-landing", &mut cx);
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).handle.clone());
    open.press_key("space");
    assert!(open.bounds("landing".into()).is_none(), "held in place, there is nowhere new to land");
    open.press_key("up");
    let (row, words) = (open.drawn("landing".into()), open.drawn("insert-here".into()));
    assert_eq!(row.size.height, px(8.), "the end dots are the specimen's w-2 h-2");
    let (middle, centre) = (row.center().x, words.center().x);
    assert!((middle - centre).abs() < px(1.), "Insert here sits at the line's middle: {middle:?} and {centre:?}");
    assert!((row.center().y - words.center().y).abs() < px(1.));
    open.close();
}

/// A page on its own, for a set of plugins other than the proof's.
struct Alone(Entity<Page>);

impl Render for Alone {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        label_root(div().size_full().child(self.0.clone()))
    }
}

#[test]
fn a_block_whose_plugin_is_missing_or_cannot_draw_keeps_its_instance() {
    let mut cx = app();
    let dir = scratch("plugin-missing");
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        register(Plugin { manifest: manifest(FLEET_MANIFEST).unwrap(), view: None }, cx).unwrap();
    });
    let mut broken = page_specs();
    broken[AUDIT]["fields"]["inks"] = serde_json::json!([]);
    let mut pages = Vec::new();
    for specs in [page_specs(), broken] {
        let window = cx.add_window(|_, cx| Alone(cx.new(|cx| Page::new(specs, cx))));
        pages.push((window, window.update(&mut cx, |alone, _, _| alone.0.clone()).unwrap()));
    }
    cx.run_until_parked();
    let (window, page) = pages[0].clone();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let found = visual.update(|window, cx| {
        cx.global::<LabelBook>().find(window.window_handle().window_id(), Role::Status, "No installed plugin draws contrast-audit").is_some()
    });
    assert!(found, "the host draws a block no plugin registers");
    // Nobody moved or resized anything, so the export is the instance as loaded, byte for byte.
    let exported = cx.update(|cx| page.read(cx).export(cx));
    assert_eq!(serde_json::to_vec(&exported).unwrap(), serde_json::to_vec(&page_specs()).unwrap());

    // Stitch installed after all, but its view cannot be made from these fields: failed, in place.
    cx.update(|cx| register(Plugin { manifest: manifest(STITCH_MANIFEST).unwrap(), view: Some(matrix) }, cx).unwrap());
    cx.update(|cx| cx.refresh_windows());
    cx.run_until_parked();
    let (window, page) = pages[1].clone();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let found = visual.update(|window, cx| {
        cx.global::<LabelBook>().find(window.window_handle().window_id(), Role::Status, "Stitch Sync failed").is_some()
    });
    assert!(found);
    assert_eq!(cx.update(|cx| cx.global::<Plugins>().status(STITCH).cloned()), Some(Status::Enabled), "one block failing fails only it");
    let exported = cx.update(|cx| page.read(cx).export(cx));
    assert_eq!(exported[AUDIT]["fields"]["inks"], serde_json::json!([]));
    assert_eq!(exported[AUDIT]["extensions"], page_specs()[AUDIT]["extensions"]);
    std::fs::remove_dir_all(dir).unwrap();
}

fn check(spec: &Value) -> (bool, Value) {
    let path = std::env::temp_dir().join(format!("marlotte-plugin-check-{}.json", std::process::id()));
    std::fs::write(&path, serde_json::to_vec(spec).unwrap()).unwrap();
    let output = Command::new("python3")
        .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/interchange/check.py"))
        .arg(&path).args(["--operation", "contrast-audit.inspect-pair"]).output().unwrap();
    std::fs::remove_file(path).unwrap();
    (output.status.success(), serde_json::from_slice(&output.stdout).expect("check.py reports JSON"))
}

#[test]
fn the_exported_instances_pass_the_interchange_checker_after_a_move_and_a_resize() {
    let mut cx = app();
    let mut open = open("plugin-check", &mut cx);
    let handle = open.drawn(format!("handle-{AUDIT}")).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.drag(handle, over);
    let strip = open.drawn("resize-2".into()).center();
    open.drag(strip, point(strip.x, strip.y + px(12.5)));
    let exported = open.page(|page, cx| page.export(cx));
    assert_eq!(exported[2]["instance_id"], MIDNIGHT_AUDIT);
    assert_eq!(exported[2]["extensions"]["marlotte.host"], serde_json::json!({ "placement": { "column": "main", "index": 2 }, "size": { "height": 352.5 } }));
    for spec in &exported {
        let (passed, report) = check(spec);
        assert!(passed && report["issues"] == serde_json::json!([]), "{report}");
    }
    open.close();
}

#[test]
fn the_toasts_undo_and_command_z_reverse_the_same_edit_once() {
    let mut cx = app();
    let mut open = open("plugin-toast-undo", &mut cx);
    let start = open.order();
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down space");
    assert_eq!(open.toast(), (Some("Moved “Pack import checks” to position 2 of 3".into()), true));
    assert_eq!(open.announced().as_deref(), Some("Moved Pack import checks to position 2 of 3"));

    // The toast's Undo: the move goes back once, the status says so, and focus goes to the block it moved.
    let undo = open.drawn("toast-undo".into()).center();
    open.click(undo);
    assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));
    assert_eq!(open.announced().as_deref(), Some("Moved “Pack import checks” back to position 1 of 3"));
    assert_eq!(open.toast(), (Some("Moved “Pack import checks” back to position 1 of 3".into()), false), "nothing left to undo");
    assert!(open.bounds("toast-undo".into()).is_none());
    assert_eq!(open.focused_name(), "handle-0");

    // Command-Z is the same single edit: the toast stops offering it, and a second Command-Z walks back nothing more.
    open.keys("space down space");
    let moved = open.order();
    open.keys("down space down space");
    assert_eq!(open.undo_len(), 2);
    open.keys("cmd-z");
    assert_eq!((open.order(), open.undo_len()), (moved, 1));
    assert!(!open.toast().1, "the toast's edit is undone");
    open.keys("cmd-z");
    assert_eq!((open.order(), open.undo_len()), (start.clone(), 0));

    // A toast whose edit is no longer the last one goes, so its Undo can never undo another edit.
    open.keys("space down space");
    assert!(open.toast().1);
    let strip = open.drawn("resize-0".into()).center();
    open.drag(strip, point(strip.x, strip.y + px(8.)));
    assert_eq!((open.toast().0, open.undo_len()), (None, 2));
    open.close();
}

#[test]
fn the_toast_hides_after_five_seconds_and_stays_while_hovered_or_its_undo_has_focus() {
    let mut cx = app();
    let mut open = open("plugin-toast-timer", &mut cx);
    // Focus is only said to move in an active window.
    open.cx.update(|window, _| window.activate_window());
    let wait = |open: &mut Open, ms: u64| {
        open.cx.executor().advance_clock(std::time::Duration::from_millis(ms));
        open.cx.run_until_parked();
    };
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down space");
    wait(&mut open, HIDE_AFTER.as_millis() as u64 - 100);
    assert!(open.toast().0.is_some());
    wait(&mut open, 200);
    assert_eq!(open.toast(), (None, false));

    // Hovered, it stays; let go, it has the time it had left.
    open.keys("space up space");
    wait(&mut open, 1_000);
    let toast = open.drawn("toast".into()).center();
    open.cx.simulate_mouse_move(toast, None, Modifiers::none());
    open.cx.run_until_parked();
    wait(&mut open, 20_000);
    assert!(open.toast().0.is_some(), "held while hovered");
    open.cx.simulate_mouse_move(point(toast.x, px(1.)), None, Modifiers::none());
    open.cx.run_until_parked();
    wait(&mut open, HIDE_AFTER.as_millis() as u64 - 1_100);
    assert!(open.toast().0.is_some());
    wait(&mut open, 200);
    assert!(open.toast().0.is_none());

    // Its Undo focused, it stays.
    open.keys("space down space");
    open.focus(|page, cx| page.toast.read(cx).undo.clone());
    wait(&mut open, 20_000);
    assert!(open.toast().1, "held while its Undo has focus");
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    wait(&mut open, HIDE_AFTER.as_millis() as u64 + 100);
    assert!(open.toast().0.is_none());

    // Taken away while hovered, by an edit after it, it holds nothing: the next toast hides on time.
    open.keys("space down space");
    open.cx.simulate_mouse_move(toast, None, Modifiers::none());
    open.cx.run_until_parked();
    wait(&mut open, HIDE_AFTER.as_millis() as u64 + 100);
    assert!(open.toast().0.is_some(), "held while hovered");
    open.focus(|page, cx| page.blocks[AUDIT].read(cx).resize.clone());
    open.keys("up");
    assert!(open.toast().0.is_none(), "the resize takes it away");
    open.cx.simulate_mouse_move(point(toast.x, px(1.)), None, Modifiers::none());
    open.cx.run_until_parked();
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down space");
    wait(&mut open, HIDE_AFTER.as_millis() as u64 + 100);
    assert!(open.toast().0.is_none(), "not held by the toast before it");

    // Command-Z from its focused Undo is the Undo: focus goes to the block, and the toast that says so hides on time.
    let (start, entries) = (open.order(), open.undo_len());
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("space down space");
    open.focus(|page, cx| page.toast.read(cx).undo.clone());
    open.keys("cmd-z");
    assert_eq!((open.order(), open.undo_len()), (start, entries));
    assert_eq!(open.focused_name(), "handle-0");
    assert!(open.toast().0.is_some_and(|words| words.contains("back")));
    wait(&mut open, HIDE_AFTER.as_millis() as u64 + 100);
    assert!(open.toast().0.is_none());
    open.close();
}

#[test]
fn a_copy_by_pointer_and_by_keyboard_adds_one_undo_entry_each_and_undo_removes_only_the_copy() {
    let mut cx = app();
    let mut open = open("plugin-copy", &mut cx);
    let start = open.order();
    let source = open.page(|page, _| page.blocks[0].entity_id());
    let exported = open.export();

    // The pointer with Option held: a second view past the last block, the source where it was.
    let handle = open.drawn("handle-0".into()).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.press(handle);
    open.move_holding(handle, over, Modifiers { alt: true, ..Modifiers::none() });
    assert!(open.drawn("drag-badge".into()).size.width > px(0.), "the badge says Copy");
    open.release(over);
    let by_pointer = open.order();
    assert_eq!(by_pointer, [PACK_IMPORT, MIDNIGHT_AUDIT, LIVE_SWITCH, "harbor.checks.pack-import.view-1"]);
    let view = open.page(|page, _| page.blocks[3].entity_id());
    assert_ne!(view, source, "a new identity");
    assert_eq!(open.page(|page, _| page.undo.clone()), [Edit::Copy { block: view, source, to: Spot::new(0, 3) }]);
    assert_eq!(open.toast().0.as_deref(), Some("Copied “Pack import checks” to position 4 of 4"));
    // Its size is its own from here on.
    open.with_page(|page, _, cx| page.step_resize(view, 40., cx));
    assert_eq!(open.heights(), [210., 340., 210., 250.]);
    let fields = open.page(|page, cx| (page.blocks[0].read(cx).spec["fields"].clone(), page.blocks[3].read(cx).spec["fields"].clone()));
    assert_eq!(fields.0, fields.1, "the same instance's fields, nothing run again");
    open.keys("cmd-z cmd-z");
    assert_eq!((open.order(), open.export(), open.undo_len()), (start.clone(), exported.clone(), 0), "the source untouched");
    assert_eq!(open.page(|page, _| page.blocks[0].entity_id()), source);

    // The keyboard: Option-Space picks up a copy aimed under the source, Down aims on, Space lands it.
    open.focus(|page, cx| page.blocks[0].read(cx).handle.clone());
    open.keys("alt-space");
    assert!(open.bounds("drag-badge".into()).is_some(), "the keyboard's copy says Copy too");
    open.keys("down down space");
    assert_eq!(open.order(), by_pointer, "the keyboard lands where the pointer did");
    assert_eq!(open.undo_len(), 1);
    open.keys("cmd-z");
    assert_eq!((open.order(), open.export(), open.undo_len()), (start, exported, 0));
    open.close();
}

#[test]
fn a_copy_its_kind_refuses_shows_unavailable_before_the_drop_and_changes_nothing() {
    let mut cx = app();
    let mut open = open("plugin-copy-refused", &mut cx);
    let (start, exported) = (open.order(), open.export());

    open.focus(|page, cx| page.blocks[AUDIT].read(cx).handle.clone());
    open.keys("alt-space");
    assert_eq!(open.announced().as_deref(), Some("Copying is unavailable for Midnight contrast audit"));
    assert!(open.bounds("drag-badge".into()).is_some(), "said on the block before the drop");
    open.keys("down");
    assert!(open.bounds("landing".into()).is_none(), "nowhere to land");
    open.keys("space");
    assert_eq!((open.order(), open.export(), open.undo_len()), (start.clone(), exported.clone(), 0));

    let handle = open.drawn(format!("handle-{AUDIT}")).center();
    let over = past_middle(open.drawn("block-2".into()));
    open.press(handle);
    open.move_holding(handle, over, Modifiers { alt: true, ..Modifiers::none() });
    assert!(open.bounds("drag-badge".into()).is_some() && open.bounds("landing".into()).is_none());
    open.release(over);
    assert_eq!((open.order(), open.export(), open.undo_len()), (start, exported, 0));
    assert_eq!(open.toast().0, None);
    open.close();
}

#[test]
fn a_lifted_block_leaves_a_dashed_placeholder_and_its_preview_follows_the_pointer_until_escape() {
    let mut cx = app();
    let mut open = open("plugin-lift", &mut cx);
    let card = open.drawn("card-0".into());
    let handle = open.drawn("handle-0".into()).center();
    let to = point(handle.x + px(40.), handle.y + px(120.));
    open.press(handle);
    open.move_to(handle, to);
    let placeholder = open.drawn("placeholder-0".into());
    assert_eq!(placeholder, card, "the placeholder keeps the block's place and size");
    // The preview follows from the first move, locked to the pointer.
    let first = point(handle.x + px(10.), handle.y + px(30.));
    let preview = open.drawn("card-0".into());
    assert_eq!(preview.origin - card.origin, to - first);
    // The badge sits clear above the preview's top-right corner, its right edge on the preview's.
    let badge = open.drawn("drag-badge".into());
    let gap = open.cx.update(|_, cx| theme::current(cx).space("1"));
    assert_eq!((badge.right(), badge.bottom() + gap), (preview.right(), preview.top()));
    open.keys("escape");
    assert!(open.bounds("placeholder-0".into()).is_none());
    assert_eq!(open.drawn("card-0".into()), card);
    open.release(to);
    assert_eq!(open.undo_len(), 0);
    open.close();
}

#[test]
fn a_preset_is_one_undo_entry_and_one_outside_the_kinds_bounds_is_refused_with_why() {
    let mut cx = app();
    let mut open = open("plugin-presets", &mut cx);
    assert_eq!(PRESETS.map(|(name, height)| (name, height as u32)), [("Compact", 160), ("Standard", 280), ("Tall", 440)]);
    let (check, audit) = open.page(|page, _| (page.blocks[0].entity_id(), page.blocks[AUDIT].entity_id()));
    let set = |open: &mut Open, block, name: &'static str| open.with_page(|page, _, cx| page.set_preset(block, name, cx));

    assert_eq!(set(&mut open, check, "Compact"), Err("This block's shortest is 200".into()));
    assert_eq!(set(&mut open, check, "Tall"), Err("This block's tallest is 400".into()));
    assert_eq!(open.undo_len(), 0, "a refused preset leaves no entry");
    assert_eq!(set(&mut open, check, "Standard"), Ok(()));
    assert_eq!(set(&mut open, audit, "Tall"), Ok(()));
    assert_eq!(set(&mut open, audit, "Tall"), Ok(()));
    assert_eq!(set(&mut open, audit, "Compact"), Err("This block's shortest is 280".into()));
    assert_eq!((open.heights(), open.undo_len()), (vec![280., 440., 210.], 2), "one entry each, none for no change");
    // Continuous resizing stays: a drag lands between the presets.
    let strip = open.drawn("resize-0".into()).center();
    open.drag(strip, point(strip.x, strip.y + px(13.)));
    assert_eq!(open.heights()[0], 293.);
    open.keys("cmd-z cmd-z cmd-z");
    assert_eq!((open.heights(), open.undo_len()), (vec![210., 340., 210.], 0));
    open.close();
}

#[test]
fn a_block_with_no_saved_height_starts_at_its_content_height_and_a_custom_view_at_its_default() {
    let mut cx = app();
    let mut open = open("plugin-fits", &mut cx);
    let mut specs = page_specs();
    for spec in &mut specs {
        spec["extensions"]["marlotte.host"].as_object_mut().unwrap().remove("size");
    }
    open.reload(specs);
    let (card, fits) = (open.drawn("card-0".into()).size.height, open.page(|page, cx| page.blocks[0].read(cx).fits));
    let shown = open.page(|page, cx| page.blocks[0].read(cx).shown_height());
    assert!(fits && card >= px(200.) && card <= px(400.), "kept to check-run's bounds: {card:?}");
    assert_eq!(px(shown), card, "the readout and inspector say the height it is drawn at");
    let content = open.drawn("check-run.evidence-0".into()).bottom() - open.drawn("card-0".into()).top();
    assert!(card - content <= px(40.), "no taller than its content and padding: {card:?} for {content:?}");
    assert_eq!(open.drawn(format!("card-{AUDIT}")).size.height, px(340.), "the audit's declared default");

    // A block that fits exports no height until it is sized.
    let exported = open.page(|page, cx| page.export(cx));
    assert!(exported[0]["extensions"]["marlotte.host"].get("size").is_none());
    let strip = open.drawn("resize-0".into()).center();
    open.drag(strip, point(strip.x, strip.y + px(20.)));
    assert_eq!(open.heights()[0], f32::from(card) + 20.);
    assert_eq!(open.page(|page, cx| page.export(cx))[0]["extensions"]["marlotte.host"]["size"]["height"], f32::from(card) + 20.);

    // Undo gives back exactly what was there: a block that fitted its content fits it again, and exports no height.
    // So do a keyboard run back to where it began and an undone preset.
    let fitted = |open: &mut Open| {
        let (fits, export) = open.page(|page, cx| (page.blocks[0].read(cx).fits, page.export(cx)));
        fits && export[0]["extensions"]["marlotte.host"].get("size").is_none() && open.drawn("card-0".into()).size.height == card
    };
    open.keys("cmd-z");
    assert!(fitted(&mut open), "the drag undone");
    open.focus(|page, cx| page.blocks[0].read(cx).resize.clone());
    open.keys("down up");
    assert!(fitted(&mut open) && open.undo_len() == 0, "a run back to its start");
    open.keys("down cmd-z");
    assert!(fitted(&mut open), "a step undone");
    let block = open.page(|page, _| page.blocks[0].entity_id());
    open.with_page(|page, _, cx| page.set_preset(block, "Standard", cx)).unwrap();
    open.keys("cmd-z");
    assert!(fitted(&mut open), "a preset undone");
    open.close();
}

/// The inspector's Layout & Placement offers the presets as a segmented control. One outside the kind's bounds can't
/// be chosen and says why, none shows chosen while the height matches none, and a press and a drag each add one undo
/// entry. From the keyboard, Left and Right move among the presets that can be chosen and Space or Return chooses.
#[test]
fn the_inspector_offers_height_presets_where_a_press_and_a_drag_are_one_undo_entry_each() {
    let mut cx = app();
    let mut open = open("plugin-inspector-presets", &mut cx);
    open.cx.simulate_resize(gpui::size(px(1440.), px(900.)));
    let button = open.drawn("inspect-0".into()).center();
    open.click(button);
    assert!(open.label(Role::Group, "Layout & Placement").is_some());
    assert!(open.label(Role::RadioGroup, "Height").is_some());
    assert!(open.found(Role::RadioButton, "Compact").disabled && open.found(Role::RadioButton, "Tall").disabled, "outside 200 to 400");
    assert!(!open.found(Role::RadioButton, "Standard").disabled);
    let tall = open.found(Role::RadioButton, "Tall").bounds.center();
    assert_eq!(open.tip(tall), "This block's tallest is 400");
    assert!(open.bounds("height.chosen".into()).is_none(), "210 matches no preset, so none shows chosen");

    let standard = open.found(Role::RadioButton, "Standard").bounds;
    open.click(standard.center());
    assert_eq!((open.heights()[0], open.undo_len()), (280., 1), "a press is one entry");
    assert!(within(open.drawn("height.chosen".into()), standard), "Standard shows chosen");
    let strip = open.drawn("resize-0".into()).center();
    open.drag(strip, point(strip.x, strip.y + px(13.)));
    assert_eq!((open.heights()[0], open.undo_len()), (293., 2), "a drag is one entry");
    assert!(open.bounds("height.chosen".into()).is_none());
    open.keys("cmd-z");
    assert_eq!(open.heights()[0], 280.);
    assert!(open.bounds("height.chosen".into()).is_some());

    // The audit takes 280 to 560: Compact can't be chosen, and the arrows pass it by.
    let button = open.drawn(format!("inspect-{AUDIT}")).center();
    open.click(button);
    let compact = open.found(Role::RadioButton, "Compact");
    assert!(compact.disabled);
    assert_eq!(open.tip(compact.bounds.center()), "This block's shortest is 280");
    let presets = |at: usize| move |page: &Page, _: &App| page.presets[at].clone();
    open.focus(presets(1));
    open.keys("right");
    assert!(open.focused(presets(2)), "Right moves to Tall");
    open.press_key("space");
    assert_eq!(open.heights()[AUDIT], 440.);
    open.keys("right");
    assert!(open.focused(presets(1)), "Right from the last wraps past Compact to Standard");
    open.press_key("enter");
    assert_eq!((open.heights()[AUDIT], open.undo_len()), (280., 3));
    open.keys("down");
    assert!(open.focused(presets(2)), "Down moves as Right does");
    open.keys("up");
    assert!(open.focused(presets(1)), "and Up as Left");

    // The control is one tab stop, the chosen choice: Tab leaves it, and Shift-Tab comes back to Standard.
    open.keys("tab");
    assert!(!(0..PRESETS.len()).any(|at| open.focused(presets(at))), "Tab leaves the control");
    open.keys("shift-tab");
    assert!(open.focused(presets(1)), "Shift-Tab returns to the chosen choice");
    open.keys("shift-tab");
    assert!(!open.focused(presets(0)) && !open.focused(presets(2)), "and the next goes before the control");

    // The choices' words line up with the field names above them: the group sits out by a choice's padding.
    let (group, section) = (open.drawn("height".into()), open.drawn("inspector.layout".into()));
    assert!((group.left() - section.left()).abs() <= px(1.), "the group starts at the section's edge: {group:?} in {section:?}");
    open.close();
}

/// A height the person set is the block's, not the theme's: switching appearance keeps it and its preset.
#[test]
fn a_set_height_and_its_preset_survive_a_theme_switch() {
    let mut cx = app();
    let mut open = open("plugin-inspector-theme", &mut cx);
    open.cx.simulate_resize(gpui::size(px(1440.), px(900.)));
    let button = open.drawn(format!("inspect-{AUDIT}")).center();
    open.click(button);
    let tall = open.found(Role::RadioButton, "Tall").bounds;
    open.click(tall.center());
    let card = open.drawn(format!("card-{AUDIT}")).size.height;
    open.cx.update(|_, cx| {
        let selection = theme::Selection {
            explicit: theme::Picks { appearance: Some(theme::PackRef::new(theme::FIELDNOTES, theme::BUILT_IN_VERSION)), ..Default::default() },
            ..Default::default()
        };
        theme::select(selection, cx).unwrap();
    });
    open.cx.run_until_parked();
    assert_eq!(theme::FIELDNOTES, open.cx.update(|_, cx| theme::current(cx).appearance.manifest.id.clone()));
    assert_eq!((open.heights()[AUDIT], open.drawn(format!("card-{AUDIT}")).size.height), (440., card));
    assert!(within(open.drawn("height.chosen".into()), open.found(Role::RadioButton, "Tall").bounds), "Tall still shows chosen");
    open.close();
}

/// A second view and the block it was made from each name the other in Source binding (ledger v16 D4); a block
/// with no other view has no Source binding.
#[test]
fn a_second_view_and_its_source_each_name_the_other_in_the_inspector() {
    let mut cx = app();
    let mut open = open("plugin-inspector-source", &mut cx);
    open.cx.simulate_resize(gpui::size(px(1440.), px(900.)));
    let source = open.page(|page, _| page.blocks[0].entity_id());
    open.with_page(|page, _, cx| {
        page.pick_up(source, false, true, cx);
        page.aim_at(Spot::new(0, 3), cx);
        page.drop_block(cx);
    });
    let view = open.page(|page, _| page.blocks[3].entity_id());
    assert_eq!(open.page(|page, cx| page.shared_with(view, cx)), ["position 1 of 4"]);
    assert_eq!(open.page(|page, cx| page.shared_with(source, cx)), ["position 4 of 4"]);
    // The copy lands under the fold, so it is inspected as its Inspect button does.
    open.with_page(|page, window, cx| page.inspect(page.blocks[3].clone(), None, window, cx));
    assert!(open.label(Role::Group, "Source binding").is_some());
    let button = open.drawn("inspect-2".into()).center();
    open.click(button);
    assert!(open.label(Role::Group, "Layout & Placement").is_some());
    assert!(open.label(Role::Group, "Source binding").is_none(), "Live switch checks has no other view");
    open.close();
}

/// A block that names its `source` shows the URI and its update rule in Source binding, shared or not; a second view
/// carries the same source, with the shared-source lines under it.
#[test]
fn a_block_source_and_its_update_rule_show_in_source_binding() {
    let mut cx = app();
    let mut open = open("plugin-inspector-bound", &mut cx);
    open.cx.simulate_resize(gpui::size(px(1440.), px(900.)));
    let (first, checks) = open.page(|page, _| (page.blocks[0].entity_id(), page.blocks[2].entity_id()));
    open.with_page(|page, _, cx| page.blocks[0].update(cx, |block, _| {
        block.spec["source"] = serde_json::json!({"uri": "voyage://v-04/plan", "updates": "on-sitting-completion"});
    }));
    let rule = "Auto-updates on Sitting completion".to_owned();
    assert_eq!(open.page(|page, cx| page.binding_words(first, cx)), Some(("voyage://v-04/plan".into(), vec![rule.clone()])));
    assert_eq!(open.page(|page, cx| page.binding_words(checks, cx)), None, "no source and no other view");
    let button = open.drawn("inspect-0".into()).center();
    open.click(button);
    assert!(open.label(Role::Group, "Source binding").is_some(), "drawn with no other view");

    open.with_page(|page, _, cx| {
        page.pick_up(first, false, true, cx);
        page.aim_at(Spot::new(0, 3), cx);
        page.drop_block(cx);
    });
    let view = open.page(|page, _| page.blocks[3].entity_id());
    let shared = vec![rule, "Also shown: position 1 of 4".into(), "Each view keeps its own place and height".into()];
    assert_eq!(open.page(|page, cx| page.binding_words(view, cx)), Some(("voyage://v-04/plan".into(), shared)));
    open.close();
}
