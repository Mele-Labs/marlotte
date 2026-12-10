//! The page the host lays blocks out on, and the wrapper every block is drawn in.
//!
//! The wrapper is the host's: the card's header with a drag gutter holding the block's one handle, the title, the
//! plugin as its source and the Host Actions, then the content slot, and a resize strip under the card.
//! The plugin draws only in the content slot, from its render description, and in its custom-view frame, whose
//! gestures are its own. Placement and size go through gestures that land the same from pointer and keyboard, with
//! one undo entry per committed gesture and none for a cancelled one.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use gpui::{
    canvas, div, linear_color_stop, linear_gradient, prelude::*, px, transparent_black, AccessibleAction, AnyElement, AnyView, App, Bounds, Context,
    DispatchPhase, Entity, EntityId, FocusHandle, KeyDownEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    Orientation, Pixels, Point, Role, ScrollHandle, SharedString, Subscription, Toggled, Window,
};
use serde_json::{json, Value};

use super::{field_text, set_enabled, Draw, Plugins, Status, HOST_NS, MISSING_BOUNDS};
use crate::labels::labelled;
use crate::shared_states::{button, chip, ring, state_body, state_chip, Look, Outcome, Run, State, Why};
use crate::theme::{self, ThemeSnapshot};

/// The insertion indicator's thickness, in points: a line, not a control, so not the focus ring's width.
const INSERTION: f32 = 2.;

/// One block: the instance it was loaded from, and the host's state for it. The instance is kept whole whatever the
/// plugin does; only placement and size are the host's to change, and they are written on export.
pub struct Block {
    pub spec: Value,
    pub height: f32,
    /// The shared state a fixture asked for, drawn while the plugin is otherwise able to draw.
    pub outcome: Option<Outcome>,
    pub handle: FocusHandle,
    pub resize: FocusHandle,
    /// The custom-view part's region, which focus enters the content from and returns to.
    pub frame: FocusHandle,
    /// The plugin's content, which tracks this handle.
    pub content: FocusHandle,
    pub inspect: FocusHandle,
    /// The shared state's action that brings the plugin back.
    pub action: FocusHandle,
    /// The shared state's action that reads what the block saved.
    pub read: FocusHandle,
    /// The custom view's sideways scroll, which also measures whether the view is clipped at the bottom.
    pub scroll: ScrollHandle,
    view: Option<Result<AnyView, String>>,
}

impl Block {
    pub fn new(spec: Value, cx: &mut App) -> Self {
        let kind = spec["kind"].as_str().unwrap_or_default().to_owned();
        let (min, max) = bounds(&kind, cx);
        let default = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(&kind)).map_or(min, |found| found.kind.size.default);
        let height = spec["extensions"][HOST_NS]["size"]["height"].as_f64().map_or(default, |height| height as f32);
        // A tab stop is the handle's to say: an element's `tab_stop` only reaches a handle the element makes itself.
        let stop = |cx: &mut App| cx.focus_handle().tab_stop(true);
        Self {
            spec,
            height: height.clamp(min, max),
            outcome: None,
            handle: stop(cx),
            resize: stop(cx),
            frame: stop(cx),
            // Entered from the frame with Enter, not by Tab.
            content: cx.focus_handle(),
            inspect: stop(cx),
            action: stop(cx),
            read: stop(cx),
            scroll: ScrollHandle::new(),
            view: None,
        }
    }

    pub fn kind(&self) -> &str {
        self.spec["kind"].as_str().unwrap_or_default()
    }

    pub fn title(&self) -> SharedString {
        self.spec["label"].as_str().unwrap_or(self.kind()).to_owned().into()
    }

    pub fn evidence(&self) -> Option<SharedString> {
        field_text(&self.spec["fields"], "evidence.summary").map(Into::into)
    }

    /// The plugin's custom view, while it has one.
    pub fn view(&self) -> Option<&AnyView> {
        self.view.as_ref()?.as_ref().ok()
    }

    /// The shared state drawn in place of the block's content, if any.
    pub fn state(&self, cx: &App) -> Option<State> {
        let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(self.kind()));
        match found.map(|found| found.status) {
            None => Some(State::Unavailable(Why::Missing)),
            Some(Status::Disabled) => Some(State::Unavailable(Why::Disabled)),
            Some(Status::Failed(why)) => Some(State::Unavailable(Why::Failed(why.clone()))),
            Some(Status::Enabled) => match &self.view {
                Some(Err(why)) => Some(State::Unavailable(Why::Failed(why.clone()))),
                _ => self.outcome.map(State::from),
            },
        }
    }
}

/// The legal heights of a block of `kind`: the kind's own, or the host's where no plugin registers it.
pub fn bounds(kind: &str, cx: &App) -> (f32, f32) {
    cx.try_global::<Plugins>().and_then(|plugins| plugins.find(kind)).map_or(MISSING_BOUNDS, |found| (found.kind.size.min, found.kind.size.max))
}

/// The ring round a held card: the specimens' `ring-2 ring-primary`, as wide as the focus ring and flush with the card.
/// An absolute child is placed from inside the card's hairline border, so the ring reaches past that too.
fn held_ring(theme: &ThemeSnapshot) -> gpui::Div {
    let out = -(theme.focus_width() + theme.layout("hairline"));
    div().absolute().top(out).left(out).right(out).bottom(out)
        .border(theme.focus_width()).border_color(theme.color("primary"))
        .rounded(theme.length("radius-md") + theme.focus_width())
}

/// The fade over a custom view's bottom edge where the slot cuts it: from clear to the slot's own `window` fill.
fn fade(theme: &ThemeSnapshot) -> gpui::Div {
    let window = theme.color("window");
    div().absolute().left_0().right_0().bottom_0().h(theme.space("6")).rounded_b(theme.length("radius-sm"))
        .bg(linear_gradient(180., linear_color_stop(window.opacity(0.), 0.), linear_color_stop(window, 1.)))
}

/// A gesture in progress. `Move` carries the place the block would land on if dropped now.
#[derive(Clone, Debug, PartialEq)]
pub enum Gesture {
    Move { block: EntityId, from: usize, to: usize, pointer: bool },
    /// `start` is where the pointer went down; a keyboard resize commits each step and is never in progress.
    Resize { block: EntityId, from: f32, start: Pixels },
}

/// One undo entry.
#[derive(Clone, Debug, PartialEq)]
pub enum Edit {
    Move { block: EntityId, from: usize, to: usize },
    Resize { block: EntityId, from: f32, to: f32 },
}

pub struct Page {
    pub blocks: Vec<Entity<Block>>,
    pub undo: Vec<Edit>,
    pub gesture: Option<Gesture>,
    pub selected: Option<EntityId>,
    pub inspecting: Option<Entity<Block>>,
    /// The inspector's close button, which focus moves to when it opens.
    pub close: FocusHandle,
    pub focus: FocusHandle,
    /// Each block's bounds as last laid out, in place order: what a pointer drag aims at.
    laid_out: Rc<RefCell<Vec<Bounds<Pixels>>>>,
    /// What each block's handle and resize strip losing focus does, made in the first frame, which has the window.
    watching: Vec<Subscription>,
    /// The block whose keyboard resize steps are still being gathered into the last undo entry.
    stepping: Option<EntityId>,
    /// What the last landed move did, in words, kept in a status for a screen reader to read.
    pub announced: Option<SharedString>,
    /// The page's width as last laid out, which says whether the inspector sits beside the blocks or replaces them.
    width: Rc<Cell<Option<Pixels>>>,
    /// The blocks' scroll, kept while a sheet inspector draws in their place.
    scroll: ScrollHandle,
}

impl Page {
    pub fn new(specs: Vec<Value>, cx: &mut Context<Self>) -> Self {
        let blocks: Vec<_> = specs.into_iter().map(|spec| cx.new(|cx| Block::new(spec, cx))).collect();
        for block in &blocks {
            cx.observe(block, |_, _, cx| cx.notify()).detach();
        }
        Self {
            blocks,
            undo: Vec::new(),
            gesture: None,
            selected: None,
            inspecting: None,
            close: cx.focus_handle().tab_stop(true),
            focus: cx.focus_handle(),
            laid_out: Rc::default(),
            watching: Vec::new(),
            stepping: None,
            announced: None,
            width: Rc::default(),
            scroll: ScrollHandle::new(),
        }
    }

    pub fn place(&self, block: EntityId) -> Option<usize> {
        self.blocks.iter().position(|known| known.entity_id() == block)
    }

    /// The block at `place` where the last frame laid it out, in window coordinates.
    pub fn laid_out(&self, place: usize) -> Option<Bounds<Pixels>> {
        self.laid_out.borrow().get(place).copied()
    }

    /// Every instance as it stands, with its place and size under the host's extension. Nothing about the plugin's
    /// state is written, so a disabled or failed plugin exports the same instance, and a block nobody moved or
    /// resized exports as it was loaded: a whole height is written as a whole number.
    pub fn export(&self, cx: &App) -> Vec<Value> {
        self.blocks.iter().enumerate().map(|(index, block)| {
            let block = block.read(cx);
            let mut spec = block.spec.clone();
            let height = if block.height.fract() == 0. { json!(block.height as i64) } else { json!(block.height) };
            spec["extensions"][HOST_NS] = json!({ "placement": { "column": "main", "index": index }, "size": { "height": height } });
            spec
        }).collect()
    }

    /// Shows a shared state in place of a block's content, where its kind's fixtures name it. `None` clears it.
    pub fn set_outcome(&mut self, place: usize, outcome: Option<Outcome>, cx: &mut Context<Self>) -> bool {
        let block = self.blocks[place].clone();
        let named = outcome.is_none_or(|outcome| {
            cx.try_global::<Plugins>().and_then(|plugins| plugins.find(block.read(cx).kind()))
                .is_some_and(|found| found.kind.fixtures.contains(&outcome))
        });
        if named {
            block.update(cx, |block, cx| {
                block.outcome = outcome;
                cx.notify();
            });
        }
        named
    }

    /// Picks a block up, from the pointer or the keyboard.
    pub fn grab(&mut self, block: EntityId, pointer: bool, cx: &mut Context<Self>) {
        if let Some(from) = self.place(block) {
            self.gesture = Some(Gesture::Move { block, from, to: from, pointer });
            self.selected = Some(block);
            self.stepping = None;
            self.announced = None;
            cx.notify();
        }
    }

    /// Moves the held block's landing place, kept to the page.
    pub fn aim(&mut self, place: usize, cx: &mut Context<Self>) {
        let last = self.blocks.len() - 1;
        if let Some(Gesture::Move { to, .. }) = &mut self.gesture {
            *to = place.min(last);
            cx.notify();
        }
    }

    /// Lands the held block, with one undo entry if it moved. The block is found by its identity, not the place it
    /// was picked up from.
    pub fn drop_block(&mut self, cx: &mut Context<Self>) {
        if let Some(Gesture::Move { block, to, .. }) = self.gesture.take() {
            let Some(from) = self.place(block) else { return };
            if from != to {
                let moved = self.blocks.remove(from);
                let title = moved.read(cx).title();
                self.blocks.insert(to, moved);
                self.undo.push(Edit::Move { block, from, to });
                self.announced = Some(format!("Moved {title} to position {} of {}", to + 1, self.blocks.len()).into());
            }
            cx.notify();
        }
    }

    pub fn start_resize(&mut self, block: EntityId, start: Pixels, cx: &mut Context<Self>) {
        if let Some(place) = self.place(block) {
            let from = self.blocks[place].read(cx).height;
            self.gesture = Some(Gesture::Resize { block, from, start });
            self.selected = Some(block);
            self.stepping = None;
            cx.notify();
        }
    }

    /// Sets a block's height, continuously, kept to its kind's legal bounds.
    fn set_height(&mut self, block: EntityId, height: f32, cx: &mut Context<Self>) -> Option<f32> {
        let block = self.blocks[self.place(block)?].clone();
        let (min, max) = bounds(block.read(cx).kind(), cx);
        Some(block.update(cx, |block, cx| {
            block.height = height.clamp(min, max);
            cx.notify();
            block.height
        }))
    }

    fn finish_resize(&mut self, cx: &mut Context<Self>) {
        if let Some(Gesture::Resize { block, from, .. }) = self.gesture.take() {
            let to = self.place(block).map_or(from, |place| self.blocks[place].read(cx).height);
            if to != from {
                self.undo.push(Edit::Resize { block, from, to });
            }
            cx.notify();
        }
    }

    /// One keyboard resize step. Steps in a row on one block are one undo entry, which ends when its strip loses focus
    /// or another action is taken; a run that comes back to where it began leaves no entry.
    pub fn step_resize(&mut self, block: EntityId, by: f32, cx: &mut Context<Self>) {
        let Some(now) = self.place(block).map(|place| self.blocks[place].read(cx).height) else { return };
        let Some(to) = self.set_height(block, now + by, cx) else { return };
        let open = self.stepping.take() == Some(block);
        match self.undo.last_mut() {
            Some(Edit::Resize { block: last, from, to: end }) if open && *last == block => {
                if *from == to {
                    self.undo.pop();
                    return;
                }
                *end = to;
            }
            _ if to == now => return,
            _ => self.undo.push(Edit::Resize { block, from: now, to }),
        }
        self.stepping = Some(block);
    }

    /// Puts back whatever the gesture in progress changed, with no undo entry.
    pub fn cancel(&mut self, cx: &mut Context<Self>) {
        if let Some(Gesture::Resize { block, from, .. }) = self.gesture.take() {
            self.set_height(block, from, cx);
        }
        cx.notify();
    }

    /// Walks back the last entry. It waits for a gesture in progress to land or be cancelled, so it never moves blocks
    /// out from under a held one.
    pub fn undo(&mut self, cx: &mut Context<Self>) {
        if self.gesture.is_some() {
            return;
        }
        self.stepping = None;
        match self.undo.pop() {
            Some(Edit::Move { block, from, .. }) => {
                if let Some(place) = self.place(block) {
                    let moved = self.blocks.remove(place);
                    self.blocks.insert(from, moved);
                }
            }
            Some(Edit::Resize { block, from, .. }) => {
                self.set_height(block, from, cx);
            }
            None => return,
        }
        cx.notify();
    }

    /// The place a pointer at `y` would drop the held block on: past every other block whose middle is above it.
    fn destination(&self, held: usize, y: Pixels) -> usize {
        self.laid_out.borrow().iter().enumerate()
            .filter(|(place, bounds)| *place != held && bounds.center().y < y)
            .count()
    }

    /// Follows the pointer for a pointer gesture. True when the host took the move. A gesture the pointer moves with
    /// no left button down lost its release, to another window or app, and finishes where the button was last down: a
    /// resize at the height it reached, a move on the place it was aimed at, which is no entry where that is its own.
    fn pointer_moved(&mut self, y: Pixels, left: bool, cx: &mut Context<Self>) -> bool {
        match self.gesture.clone() {
            Some(Gesture::Move { pointer: true, .. }) if !left => self.drop_block(cx),
            Some(Gesture::Move { from, pointer: true, .. }) => self.aim(self.destination(from, y), cx),
            Some(Gesture::Resize { .. }) if !left => self.finish_resize(cx),
            Some(Gesture::Resize { block, from, start }) => {
                self.set_height(block, from + f32::from(y - start), cx);
            }
            _ => return false,
        }
        true
    }

    /// A press anywhere outside a block held from the keyboard puts it back, with no entry. A press inside it keeps
    /// the grab, and focus on its handle: nothing under the press takes focus from it.
    fn pointer_down(&mut self, at: Point<Pixels>, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(Gesture::Move { from, pointer: false, .. }) = self.gesture {
            let inside = self.laid_out.borrow().get(from).is_some_and(|held| held.contains(&at));
            match inside {
                true => window.prevent_default(),
                false => self.cancel(cx),
            }
        }
    }

    /// A block held from the keyboard is put back, with no entry, when its handle loses focus to something else in
    /// the window. The window going inactive takes focus from nothing, so the block stays held.
    fn handle_blurred(&mut self, block: EntityId, window: &Window, cx: &mut Context<Self>) {
        if window.is_window_active()
            && matches!(self.gesture, Some(Gesture::Move { block: held, pointer: false, .. }) if held == block)
        {
            self.cancel(cx);
        }
    }

    fn watch(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.watching.is_empty() {
            return;
        }
        for block in self.blocks.clone() {
            let id = block.entity_id();
            let [handle, resize, frame] = [&block.read(cx).handle, &block.read(cx).resize, &block.read(cx).frame].map(Clone::clone);
            self.watching.push(cx.on_blur(&handle, window, move |page, window, cx| page.handle_blurred(id, window, cx)));
            self.watching.push(cx.on_blur(&resize, window, move |page, _, _| page.stepping = None));
            // Focus entering the block's handle or its view selects it, as a press on it does.
            self.watching.push(cx.on_focus(&handle, window, move |page, _, cx| page.select(id, cx)));
            self.watching.push(cx.on_focus_in(&frame, window, move |page, _, cx| page.select(id, cx)));
        }
    }

    fn select(&mut self, block: EntityId, cx: &mut Context<Self>) {
        self.selected = Some(block);
        cx.notify();
    }

    fn pointer_up(&mut self, cx: &mut Context<Self>) -> bool {
        match self.gesture {
            Some(Gesture::Move { pointer: true, .. }) => self.drop_block(cx),
            Some(Gesture::Resize { .. }) => self.finish_resize(cx),
            _ => return false,
        }
        true
    }

    pub fn inspect(&mut self, block: Entity<Block>, window: &mut Window, cx: &mut Context<Self>) {
        self.selected = Some(block.entity_id());
        self.inspecting = Some(block);
        window.focus(&self.close, cx);
        cx.notify();
    }

    /// Closes the inspector and gives focus back to the Inspect button that opened it.
    pub fn close_inspector(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(block) = self.inspecting.take() {
            let inspect = block.read(cx).inspect.clone();
            window.focus(&inspect, cx);
            cx.notify();
        }
    }

    /// A press on a block's handle with no pointer, from Space or an assistive tool: picks the block up, or places it
    /// where it is aimed while it is held.
    pub fn press_handle(&mut self, block: EntityId, cx: &mut Context<Self>) {
        match self.gesture {
            Some(Gesture::Move { block: moving, .. }) if moving == block => self.drop_block(cx),
            _ => self.grab(block, false, cx),
        }
    }

    fn on_handle_key(&mut self, block: EntityId, event: &KeyDownEvent, cx: &mut Context<Self>) {
        let held = match self.gesture {
            Some(Gesture::Move { block: moving, to, .. }) if moving == block => Some(to),
            _ => None,
        };
        match (event.keystroke.key.as_str(), held) {
            ("space", _) => self.press_handle(block, cx),
            ("enter", Some(_)) => self.drop_block(cx),
            ("up", Some(to)) => self.aim(to.saturating_sub(1), cx),
            ("down", Some(to)) => self.aim(to + 1, cx),
            _ => return,
        }
        cx.stop_propagation();
    }

    fn on_key(&mut self, event: &KeyDownEvent, _: &mut Window, cx: &mut Context<Self>) {
        let keystroke = &event.keystroke;
        if keystroke.key == "escape" && self.gesture.is_some() {
            self.cancel(cx);
            cx.stop_propagation();
        } else if keystroke.key == "z" && keystroke.modifiers.platform && !keystroke.modifiers.shift {
            self.undo(cx);
            cx.stop_propagation();
        }
    }

    /// Makes each enabled block's custom view once, and lets go of a view whose plugin can no longer draw it.
    fn make_views(&mut self, cx: &mut Context<Self>) {
        for block in self.blocks.clone() {
            let (enabled, make) = match cx.try_global::<Plugins>().and_then(|plugins| plugins.find(block.read(cx).kind())) {
                Some(found) => (*found.status == Status::Enabled, found.view),
                None => (false, None),
            };
            block.update(cx, |block, cx| match make {
                Some(make) if enabled && block.view.is_none() => {
                    block.view = Some(make(&block.spec["fields"], block.content.clone(), cx));
                }
                _ if !enabled => block.view = None,
                _ => {}
            });
        }
    }

    /// Focus in a block's custom view or its frame has nowhere to stay once a shared state is drawn in their place:
    /// it moves to the state's action, then to its read action, or to the block's handle where the state has neither.
    fn rehome_focus(&self, window: &mut Window, cx: &mut Context<Self>) {
        for block in &self.blocks {
            let block = block.read(cx);
            let Some(state) = block.state(cx) else { continue };
            if block.frame.contains_focused(window, cx) || block.content.is_focused(window) {
                let to = match (state.recover(), state.read()) {
                    (Some(_), _) => block.action.clone(),
                    (None, Some(_)) => block.read.clone(),
                    (None, None) => block.handle.clone(),
                };
                window.focus(&to, cx);
                return;
            }
        }
    }

    /// The block at `place` in its wrapper.
    fn wrapper(&self, place: usize, block: &Entity<Block>, theme: &ThemeSnapshot, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let id = block.entity_id();
        let data = block.read(cx);
        let title = data.title();
        let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(data.kind()));
        let plugin: SharedString = found.as_ref().map_or_else(|| data.kind().to_owned(), |found| found.plugin.name.clone()).into();
        let plugin_id = found.as_ref().map(|found| found.plugin.id.clone());
        let state = data.state(cx);
        let lines: Vec<AnyElement> = found.as_ref().map(|found| found.kind.draw.iter().filter_map(|draw| match draw {
            Draw::Text { part, field, text, color } => field_text(&data.spec["fields"], field)
                .map(|value| theme.text(text).apply(div()).debug_selector(|| format!("{part}-{place}"))
                    .text_color(theme.color(color)).child(value).into_any_element()),
            Draw::Chip { part, field, tones } => field_text(&data.spec["fields"], field)
                .and_then(|value| tones.get(&value).map(|tone| div().debug_selector(|| format!("{part}-{place}")).flex()
                    .child(chip(value.clone(), tone, theme)).into_any_element())),
        }).collect()).unwrap_or_default();
        let custom = found.as_ref().and_then(|found| found.kind.custom_view.as_ref().map(|part| SharedString::from(part.label.clone())));
        let view = match &data.view {
            Some(Ok(view)) => Some(view.clone()),
            _ => None,
        };
        let (height, saved) = (data.height, data.evidence());
        let [handle, resize, frame, content, inspect, action, read] =
            [&data.handle, &data.resize, &data.frame, &data.content, &data.inspect, &data.action, &data.read].map(Clone::clone);
        let scroll = data.scroll.clone();

        let gutter = theme.layout("drag_gutter");
        let hairline = theme.layout("hairline");
        let group = SharedString::from(format!("block-{id}"));
        let moving = matches!(self.gesture, Some(Gesture::Move { block, .. }) if block == id);
        let resizing = matches!(self.gesture, Some(Gesture::Resize { block, .. }) if block == id);
        let selected = self.selected == Some(id);
        let handle_focused = handle.is_focused(window);

        // The handle: hidden at rest, shown on hover, focus, selection and while held.
        let shown = moving || handle_focused || selected;
        let dot_color = theme.color(if moving || handle_focused { "primary" } else { "ink-muted" });
        let dot = || {
            let dot = div().size(theme.space("0.5")).rounded_full();
            match shown {
                true => dot.bg(dot_color),
                false => dot.bg(transparent_black()).group_hover(group.clone(), |style| style.bg(dot_color)),
            }
        };
        let grip = div().flex().flex_col().gap(theme.space("0.5"))
            .children((0..3).map(|_| div().flex().gap(theme.space("0.5")).child(dot()).child(dot())));
        let grab_focus = handle.clone();
        let (pressed, press_focus) = (cx.entity().downgrade(), handle.clone());
        let handle_el = div().id(SharedString::from(format!("handle-{id}"))).debug_selector(|| format!("handle-{place}"))
            .track_focus(&handle).tab_stop(true)
            .aria_description("Space picks the block up. Up and Down Arrow aim it, Space or Return places it, Escape puts it back.")
            .aria_keyshortcuts("Space")
            .aria_position_in_set(place + 1).aria_size_of_set(self.blocks.len())
            .aria_toggled(Toggled::from(moving)).aria_selected(selected)
            .on_a11y_action(AccessibleAction::Click, move |_, window, cx| {
                window.focus(&press_focus, cx);
                pressed.update(cx, |page, cx| page.press_handle(id, cx)).ok();
            })
            .relative().flex().items_center().justify_center()
            .w(gutter - theme.space("1")).h(theme.space("6")).rounded(theme.length("radius-xs"))
            .when(moving || handle_focused, |el| el.bg(theme.color("selection")))
            .cursor_grab()
            .on_mouse_down(MouseButton::Left, cx.listener(move |page, _: &MouseDownEvent, window, cx| {
                page.grab(id, true, cx);
                window.focus(&grab_focus, cx);
                cx.stop_propagation();
            }))
            .on_key_down(cx.listener(move |page, event: &KeyDownEvent, _, cx| page.on_handle_key(id, event, cx)))
            .child(grip)
            // Held, the card's primary ring is the one ring.
            .children((handle_focused && !moving).then(|| ring(theme)));
        // The gutter is reserved inside the card whether the handle shows or not, so the title never moves.
        let gutter_el = div().w(gutter).flex_none().flex().justify_center()
            .child(labelled(handle_el, Role::Button, format!("Move {title}")));

        // The header: title and source, then the state's chip and the Host Actions pushed right, as A2 draws them.
        let inspected = block.clone();
        // Inspect keeps a divider edge, so it still reads as a button on a held card's elevated fill, and takes the
        // selection fill while its inspector is open.
        let open = self.inspecting.as_ref() == Some(block);
        let look = if open { Look::Open } else { Look::Quiet };
        let inspect_el = button(SharedString::from(format!("inspect-{id}")), "Inspect", &inspect, look, window, theme)
            .debug_selector(|| format!("inspect-{place}"))
            .border(hairline).border_color(theme.color("divider"))
            .on_click(cx.listener(move |page, _, window, cx| page.inspect(inspected.clone(), window, cx)));
        let source = theme.text("caption-md").apply(div()).flex_none().px(theme.space("2")).rounded(theme.length("radius-xs"))
            .bg(theme.color("window")).text_color(theme.color("primary"))
            .child(format!("Plugin: {plugin}"));
        // The keyboard specs' hint under the title, while the handle has focus: what the arrows do, and once grabbed
        // from the keyboard, that they aim it.
        let keyboard_grab = matches!(self.gesture, Some(Gesture::Move { block, pointer: false, .. }) if block == id);
        let hint = match (handle_focused, moving) {
            (true, false) => Some("Arrow keys reorder"),
            (true, true) if keyboard_grab => Some("Grabbed · Press ↑↓"),
            _ => None,
        };
        // The keyboard spec's size readout, while the block is being resized: its height in points. The spec names
        // Compact, Standard and Tall heights but gives them no values, so the readout gives the number.
        let readout = (resizing || resize.is_focused(window)).then(|| {
            theme.text("caption-md").apply(div()).debug_selector(|| format!("readout-{place}")).flex_none()
                .px(theme.space("2")).rounded(theme.length("radius-xs"))
                .bg(theme.color("selection")).text_color(theme.color("primary"))
                .child(format!("{} pt", height.round()))
        });
        // The header's strip, behind it out to the card's border and down to the middle of the gap under it, ruled off
        // in the card's border: validation 02 draws the Fieldnotes header in a sidebar tint. It is placed absolutely,
        // so nothing moves, and it follows the card's own fill on hover, focus and hold; Midnight binds neither, so
        // its card stays one fill.
        let (pad, radius) = (theme.space("4"), theme.length("radius-md") - hairline);
        let strip = div().absolute().top(-pad).left(-pad).right(-pad).bottom(-theme.space("3") / 2.).rounded_t(radius)
            .border_b(hairline).border_color(theme.color("card-border"))
            .bg(theme.color(if moving { "elevated" } else if handle_focused { "hover" } else { "card-header" }))
            .when(!moving, |el| el.group_hover(group.clone(), |style| style.bg(theme.color("hover"))));
        // At a narrow width the header wraps rather than pushing the card past the page, and its wrapped lines start
        // under the title, past the gutter.
        let header = div().relative().flex().flex_none().items_center().gap(theme.space("2"))
            .child(strip)
            .child(gutter_el)
            .child(div().flex_1().min_w_0().flex().flex_wrap().items_center().gap(theme.space("2"))
                .child(div().min_w_0().flex().flex_col()
                    .child(theme.text("label-md").apply(div()).debug_selector(|| format!("title-{place}"))
                        .text_color(theme.color("ink-primary")).child(title.clone()))
                    .children(hint.map(|hint| theme.text("caption-md").apply(div()).debug_selector(|| format!("hint-{place}"))
                        .text_color(theme.color("ink-secondary")).child(hint))))
                .child(source.debug_selector(|| format!("source-{place}")))
                .child(div().ml_auto().flex().items_center().gap(theme.space("2"))
                    .children(state.as_ref().map(|state| state_chip(state, theme).debug_selector(|| format!("state-chip-{place}"))))
                    .children(readout)
                    .child(labelled(inspect_el, Role::Button, format!("Inspect {title}")))));

        // The content slot, a window-coloured panel as studies A1 and A2 draw it: the shared state in place of the
        // content, or the host-drawn lines and the custom view.
        let slot = div().id(SharedString::from(format!("slot-{id}"))).debug_selector(|| format!("slot-{place}"))
            .flex_1().min_h(px(0.)).flex().flex_col().gap(theme.space("2"))
            .p(theme.space("3")).rounded(theme.length("radius-md")).bg(theme.color("window")).overflow_hidden();
        let slot = match &state {
            Some(state) => {
                // The action takes its own button away, so focus goes first to what it brings back: the custom
                // view's frame, or the block's handle where the kind has none.
                let back = if custom.is_some() { frame.clone() } else { handle.clone() };
                let run: Option<Run> = match state {
                    State::Unavailable(Why::Disabled | Why::Failed(_)) => plugin_id.map(|plugin| {
                        let block = block.clone();
                        Rc::new(move |window: &mut Window, cx: &mut App| {
                            window.focus(&back, cx);
                            block.update(cx, |block, _| {
                                block.view = None;
                                block.outcome = None;
                            });
                            set_enabled(&plugin, true, cx);
                        }) as Run
                    }),
                    State::Repair | State::Error(_) => {
                        let block = block.clone();
                        Some(Rc::new(move |window: &mut Window, cx: &mut App| {
                            window.focus(&back, cx);
                            block.update(cx, |block, cx| {
                                block.outcome = None;
                                cx.notify();
                            });
                        }) as Run)
                    }
                    _ => None,
                };
                let (page, inspected) = (cx.entity().downgrade(), block.clone());
                let open: Run = Rc::new(move |window: &mut Window, cx: &mut App| {
                    page.update(cx, |page, cx| page.inspect(inspected.clone(), window, cx)).ok();
                });
                let (recover, read) = (run.map(|run| (&action, run)), Some((&read, open)));
                let body = state_body(format!("state-{id}").into(), state, &plugin, saved, recover, read, window, theme);
                slot.child(body)
            }
            None => {
                let frame_el = custom.zip(view).map(|(label, view)| {
                    let (enter, exit) = (frame.clone(), frame.clone());
                    let (inner, held) = (content.clone(), content.clone());
                    let focused = frame.is_focused(window);
                    let (clipped, measured) = (scroll.max_offset().y > px(0.), scroll.clone());
                    let region = div().id(SharedString::from(format!("frame-{id}"))).debug_selector(|| format!("frame-{place}"))
                        .track_focus(&frame).tab_stop(true)
                        .relative().flex_1().min_h(px(0.)).rounded(theme.length("radius-sm"))
                        .on_key_down(move |event: &KeyDownEvent, window, cx| {
                            if event.keystroke.key == "enter" && enter.is_focused(window) {
                                window.focus(&inner, cx);
                                cx.stop_propagation();
                            }
                        })
                        .capture_key_down(move |event: &KeyDownEvent, window, cx| {
                            if event.keystroke.key == "escape" && held.contains_focused(window, cx) {
                                window.focus(&exit, cx);
                                cx.stop_propagation();
                            }
                        })
                        // A view wider than the slot scrolls sideways rather than squeezing its columns, and one
                        // taller than the slot fades out at the bottom edge where it is cut.
                        .child(div().id(SharedString::from(format!("view-{id}"))).track_scroll(&scroll).size_full().flex().items_start()
                            .overflow_hidden().overflow_x_scroll().rounded(theme.length("radius-sm"))
                            .child(div().flex().flex_none().min_w_full().min_h_full().child(view)))
                        .children(clipped.then(|| fade(theme).debug_selector(|| format!("fade-{place}"))))
                        // The clip is measured in layout, after this frame was built; a frame that finds it changed
                        // draws again once it is done, as a refresh while drawing is dropped.
                        .child(canvas(move |_, window, cx| {
                            if (measured.max_offset().y > px(0.)) != clipped {
                                window.defer(cx, |window, _| window.refresh());
                            }
                        }, |_, _, _, _| {}).absolute().size_full())
                        .children(focused.then(|| ring(theme)));
                    labelled(region, Role::Region, label)
                });
                slot.children(lines).children(frame_el)
            }
        };

        let card = div().id(SharedString::from(format!("card-{id}"))).debug_selector(|| format!("card-{place}")).min_w_0().flex().flex_col().h(px(height))
            .p(theme.space("4")).gap(theme.space("3"))
            .rounded(theme.length("radius-md")).border(hairline)
            // The card's own border, or selection's: studies A1 and A2 draw the Midnight card by its fill alone, and
            // Midnight binds its card border to none; Fieldnotes binds an elevated card in a divider border, as
            // validation 02 draws it. A held card's ring is its own.
            .border_color(theme.color(if selected && !moving { "primary" } else { "card-border" }))
            // As the spatial specimens draw a row: revealed as on hover while its handle has focus, and elevated in a
            // primary ring while it is held.
            .relative()
            .bg(theme.color(if moving { "elevated" } else if handle_focused { "hover" } else { "card" }))
            .when(!moving, |el| el.group_hover(group.clone(), |style| style.bg(theme.color("hover"))))
            .when(moving, |el| el.child(held_ring(theme)))
            .capture_any_mouse_down(cx.listener(move |page, _, _, cx| page.select(id, cx)))
            .child(header)
            .child(slot);

        // The resize strip: a hit target the registry sizes, holding the keyboard spec's 48 × 8 primary grip at its
        // centre, shown on hover, focus and while resizing. The focus ring wraps the grip alone.
        let hit = theme.layout("resize_hit_min");
        let strip_group = SharedString::from(format!("resize-{id}"));
        let strip_focused = resize.is_focused(window);
        let strip_focus = resize.clone();
        let step = f32::from(theme.space("1"));
        let (min, max) = bounds(data.kind(), cx);
        let grip = div().debug_selector(|| format!("grip-{place}")).relative().w(theme.space("12")).h(theme.space("2")).rounded_full()
            .map(|grip| match resizing || strip_focused {
                true => grip.bg(theme.color("primary")),
                false => grip.group_hover(group.clone(), |style| style.bg(theme.color("primary"))),
            })
            .children(strip_focused.then(|| ring(theme).rounded_full()));
        let (grown, shrunk) = (cx.entity().downgrade(), cx.entity().downgrade());
        let strip = div().id(strip_group.clone()).debug_selector(|| format!("resize-{place}")).group(strip_group)
            .track_focus(&resize).tab_stop(true)
            .aria_orientation(Orientation::Horizontal)
            .aria_numeric_value(height.into()).aria_min_numeric_value(min.into()).aria_max_numeric_value(max.into())
            .aria_numeric_value_step(step.into())
            .aria_description("Up and Down Arrow resize the block by 4 points. Home and End make it its least and most height.")
            .on_a11y_action(AccessibleAction::Increment, move |_, _, cx| {
                grown.update(cx, |page, cx| page.step_resize(id, step, cx)).ok();
            })
            .on_a11y_action(AccessibleAction::Decrement, move |_, _, cx| {
                shrunk.update(cx, |page, cx| page.step_resize(id, -step, cx)).ok();
            })
            .relative().h(hit).w_full().flex().justify_center().items_center().cursor_row_resize()
            .on_mouse_down(MouseButton::Left, cx.listener(move |page, event: &MouseDownEvent, window, cx| {
                page.start_resize(id, event.position.y, cx);
                window.focus(&strip_focus, cx);
                cx.stop_propagation();
            }))
            .on_key_down(cx.listener(move |page, event: &KeyDownEvent, _, cx| {
                // Home and End step without limit, which the kind's bounds stop at its least and most. The specimen
                // names snap heights for Option and an arrow but gives them no values, so that is a plain step.
                let by = match event.keystroke.key.as_str() {
                    "up" => -step,
                    "down" => step,
                    "home" => f32::NEG_INFINITY,
                    "end" => f32::INFINITY,
                    _ => return,
                };
                page.step_resize(id, by, cx);
                cx.stop_propagation();
            }))
            .child(grip);

        // Where the held block would land: a line in the gap above this block, or below the last.
        let gap = theme.space("2");
        let landing = match self.gesture {
            Some(Gesture::Move { from, to, .. }) if to < from => Some(to),
            Some(Gesture::Move { from, to, .. }) if to > from => Some(to + 1),
            _ => None,
        };
        // As the spatial specimen draws it: a dot at each end, the line, and the words at its middle.
        let marker = |top: bool| {
            let end = theme.space("2");
            let at = -(gap + end) / 2.;
            let dot = || div().flex_none().size(end).rounded_full().bg(theme.color("primary"));
            let line = || div().flex_1().h(px(INSERTION)).bg(theme.color("primary"));
            let words = theme.text("caption-md").apply(div()).debug_selector(|| "insert-here".into()).flex_none()
                .px(theme.space("2")).rounded(theme.length("radius-xs"))
                .bg(theme.color("selection")).text_color(theme.color("primary")).child("Insert here");
            let row = div().debug_selector(|| "landing".into()).absolute().left_0().right_0().h(end)
                .flex().items_center().gap(theme.space("2"))
                .child(dot()).child(line()).child(words).child(line()).child(dot());
            if top { row.top(at) } else { row.bottom(at) }
        };
        let last = self.blocks.len() - 1;

        let wrapper = div().id(SharedString::from(format!("block-{id}"))).debug_selector(|| format!("block-{place}"))
            .group(group).relative().min_w_0().flex().flex_col()
            .child(card)
            .child(labelled(strip, Role::Splitter, format!("Resize {title}")))
            .children((landing == Some(place)).then(|| marker(true)))
            .children((place == last && landing == Some(last + 1)).then(|| marker(false)))
            .aria_selected(selected);
        labelled(wrapper, Role::Group, title).into_any_element()
    }

    /// The inspector for `block`: a panel beside the blocks, or, as a `sheet`, the whole page with Close at its top left.
    fn inspector(&self, block: &Entity<Block>, sheet: bool, theme: &ThemeSnapshot, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let data = block.read(cx);
        let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(data.kind()));
        let plugin = found.as_ref().map_or("Not installed".into(), |found| format!("{} {}", found.plugin.name, found.plugin.version));
        let status = match found.as_ref().map(|found| found.status) {
            None => "Not installed".into(),
            Some(Status::Enabled) => "Enabled".into(),
            Some(Status::Disabled) => "Disabled".into(),
            Some(Status::Failed(why)) => format!("Failed: {why}"),
        };
        let place = self.place(block.entity_id()).map_or(String::new(), |place| format!("{} of {}", place + 1, self.blocks.len()));
        let fields = &data.spec["fields"];
        let rows = [
            ("Kind", data.kind().to_owned()),
            ("Plugin", plugin),
            ("Status", status),
            ("Instance", data.spec["instance_id"].as_str().unwrap_or_default().to_owned()),
            ("Place", place),
            ("Height", format!("{:.0} pt", data.height)),
            ("Evidence", field_text(fields, "evidence.summary").unwrap_or_default()),
            ("Resource", field_text(fields, "evidence.resource").unwrap_or_default()),
        ];
        let title = data.title();
        let close = button("inspector-close", "Close", &self.close, Look::Quiet, window, theme)
            .on_click(cx.listener(|page, _, window, cx| page.close_inspector(window, cx)));
        let close = labelled(close, Role::Button, "Close inspector");
        let heading = theme.text("title-md").apply(div()).min_w_0().text_color(theme.color("on-sidebar")).child(title.clone());
        let panel = div().id("inspector").debug_selector(|| "inspector".into())
            .flex_none().h_full().flex().flex_col().gap(theme.space("3")).p(theme.space("4")).overflow_y_scroll()
            .bg(theme.color("sidebar"))
            .map(|panel| match sheet {
                true => panel.w_full(),
                false => panel.w(theme.layout("inspector_width")).border_l(theme.layout("hairline")).border_color(theme.color("divider")),
            })
            .on_key_down(cx.listener(|page, event: &KeyDownEvent, window, cx| {
                if event.keystroke.key == "escape" {
                    page.close_inspector(window, cx);
                    cx.stop_propagation();
                }
            }))
            .child(match sheet {
                true => div().flex().flex_col().items_start().gap(theme.space("3")).child(close).child(heading),
                false => div().flex().items_center().gap(theme.space("2")).child(heading).child(div().ml_auto().child(close)),
            })
            .children(rows.into_iter().map(|(name, value)| div().flex().flex_col()
                .child(theme.text("caption-md").apply(div()).text_color(theme.color("ink-muted")).child(name))
                .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-primary")).child(value))));
        labelled(panel, Role::Region, format!("Inspector: {title}")).into_any_element()
    }
}

impl Render for Page {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.make_views(cx);
        self.rehome_focus(window, cx);
        self.watch(window, cx);
        let theme = theme::current(cx);
        let wrappers: Vec<_> = self.blocks.clone().iter().enumerate()
            .map(|(place, block)| self.wrapper(place, block, &theme, window, cx))
            .collect();
        // Below the width the blocks and the inspector both need, the inspector is a sheet that replaces the blocks.
        let least = theme.layout("inspector_width") + theme.layout("narrow_min_width");
        let narrow = self.width.get().is_some_and(|width| width < least);
        let sheet = narrow && self.inspecting.is_some();
        let inspector = self.inspecting.clone().map(|block| self.inspector(&block, sheet, &theme, window, cx));
        let laid_out = self.laid_out.clone();
        let list = div().flex().flex_col().gap(theme.space("2"))
            .on_children_prepainted(move |bounds, _, _| *laid_out.borrow_mut() = bounds)
            .children(wrappers);

        // A pointer gesture follows the pointer anywhere in the window, over a plugin's content too, which does not
        // see the moves the host takes.
        let (page, width) = (cx.entity().downgrade(), self.width.clone());
        let follow = canvas(move |bounds, window, _| {
            // The first frame lays out wide; one that finds the page on the other side of the line draws again.
            if width.replace(Some(bounds.size.width)).is_some_and(|was| was < least) != (bounds.size.width < least) {
                window.refresh();
            }
        }, move |_, _, window, _| {
            let moved = page.clone();
            window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
                let left = event.pressed_button == Some(MouseButton::Left);
                if phase == DispatchPhase::Capture && moved.update(cx, |page, cx| page.pointer_moved(event.position.y, left, cx)).unwrap_or(false) {
                    cx.stop_propagation();
                }
            });
            let pressed = page.clone();
            window.on_mouse_event(move |event: &MouseDownEvent, phase, window, cx| {
                if phase == DispatchPhase::Capture {
                    pressed.update(cx, |page, cx| page.pointer_down(event.position, window, cx)).ok();
                }
            });
            let released = page.clone();
            window.on_mouse_event(move |event: &MouseUpEvent, phase, _, cx| {
                if phase == DispatchPhase::Capture && event.button == MouseButton::Left
                    && released.update(cx, |page, cx| page.pointer_up(cx)).unwrap_or(false)
                {
                    cx.stop_propagation();
                }
            });
        }).absolute().size_full();

        div().id("plugin-page").debug_selector(|| "plugin-page".into()).track_focus(&self.focus).size_full().relative().flex()
            .bg(theme.color("window")).text_color(theme.color("on-window")).font_family(theme.family("body"))
            .on_key_down(cx.listener(Self::on_key))
            .when(!sheet, |page| page.child(div().id("plugin-page-scroll").flex_1().min_w_0().h_full().overflow_y_scroll()
                .track_scroll(&self.scroll).p(theme.layout("document_padding")).child(list)))
            .children(inspector)
            .children(self.announced.clone().map(|said| labelled(
                div().id("announced").absolute().size_0().overflow_hidden().child(said.clone()), Role::Status, said)))
            .child(follow)
    }
}
