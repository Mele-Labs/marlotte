//! The page the host lays blocks out on, and the wrapper every block is drawn in.
//!
//! The wrapper is the host's: the card's header with a drag gutter holding the block's one handle, the title, the
//! plugin as its source and the Host Actions, then the content slot, and a resize strip under the card.
//! The plugin draws only in the content slot, from its render description, and in its custom-view frame, whose
//! gestures are its own. Placement and size go through gestures that land the same from pointer and keyboard, with
//! one undo entry per committed gesture and none for a cancelled one.
//!
//! Blocks sit in the columns their placement names, side by side on a 12-column grid whose split between two columns
//! moves by whole grid columns. A block moves within and between columns, and Option makes a second view of it
//! where its kind allows one (ledger `voyage-slice-rulings-2026-12-10`, D2 to D4). A landed move or copy shows a
//! toast whose Undo is the same single edit as Command-Z (D1).

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Arc;

use gpui::{
    canvas, deferred, div, linear_color_stop, linear_gradient, prelude::*, px, transparent_black, AccessibleAction, AnyElement, AnyView, App, Bounds,
    Context, DispatchPhase, Entity, EntityId, FocusHandle, KeyDownEvent, ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    Orientation, Pixels, Point, Role, ScrollHandle, SharedString, Subscription, Toggled, WeakEntity, Window,
};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{field_text, set_enabled, Draw, Plugins, Source, Status, HOST_NS, MISSING_BOUNDS};
use crate::inspector::{field_note, field_row, field_stacked, inspector_panel, inspector_section};
use crate::labels::labelled;
use crate::shared_states::{button, chip, ring, ring_around, segmented, state_body, state_chip, Look, Outcome, Run, Segment, State, Why};
use crate::theme::{self, ThemeSnapshot};
use crate::toast::Toast;

/// The insertion indicator's thickness, in points: a line, not a control, so not the focus ring's width.
const INSERTION: f32 = 2.;

/// The grid two columns share, and the splits between them: 4/8 to 8/4, 7/5 until the person moves it.
pub const GRID: u8 = 12;
pub const SPLITS: std::ops::RangeInclusive<u8> = 4..=8;
pub const SPLIT: u8 = 7;

/// The named heights a block can be set to, in points (ledger `block-height-presets`). Resize stays continuous.
pub const PRESETS: [(&str, f32); 3] = [("Compact", 160.), ("Standard", 280.), ("Tall", 440.)];

/// Why a block whose kind takes `bounds` cannot be set to `height`, if it cannot.
pub fn preset_refusal(height: f32, (min, max): (f32, f32)) -> Option<String> {
    match height {
        _ if height < min => Some(format!("This block's shortest is {min}")),
        _ if height > max => Some(format!("This block's tallest is {max}")),
        _ => None,
    }
}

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
    /// Whether the block takes its content's height, kept to its kind's bounds: one with no saved height and no
    /// custom view, until the person sizes it.
    pub fits: bool,
    /// The card's height as last laid out, which a block that fits its content shows.
    measured: Rc<Cell<f32>>,
}

impl Block {
    pub fn new(spec: Value, cx: &mut App) -> Self {
        let kind = spec["kind"].as_str().unwrap_or_default().to_owned();
        let (min, max) = bounds(&kind, cx);
        let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(&kind));
        let default = found.as_ref().map_or(min, |found| found.kind.size.default);
        // A custom view has no content height of its own to take, so its kind's default stands in.
        let custom = found.as_ref().is_some_and(|found| found.kind.custom_view.is_some());
        let saved = spec["extensions"][HOST_NS]["size"]["height"].as_f64();
        let height = saved.map_or(default, |height| height as f32);
        // A tab stop is the handle's to say: an element's `tab_stop` only reaches a handle the element makes itself.
        let stop = |cx: &mut App| cx.focus_handle().tab_stop(true);
        Self {
            spec,
            height: height.clamp(min, max),
            fits: saved.is_none() && !custom,
            measured: Rc::default(),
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

    /// The source the instance names, where it names one it can read.
    pub fn source(&self) -> Option<Source> {
        Source::deserialize(self.spec.get("source")?).ok()
    }

    pub fn evidence(&self) -> Option<SharedString> {
        field_text(&self.spec["fields"], "evidence.summary").map(Into::into)
    }

    /// The height the block shows: its content's, where it fits its content and has been laid out.
    pub fn shown_height(&self) -> f32 {
        match self.measured.get() {
            measured if self.fits && measured > 0. => measured,
            _ => self.height,
        }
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
fn held_ring(color: &str, theme: &ThemeSnapshot) -> gpui::Div {
    let out = -(theme.focus_width() + theme.layout("hairline"));
    div().absolute().top(out).left(out).right(out).bottom(out)
        .border(theme.focus_width()).border_color(theme.color(color))
        .rounded(theme.length("radius-md") + theme.focus_width())
}

/// The fade over a custom view's bottom edge where the slot cuts it: from clear to the slot's own `window` fill.
fn fade(theme: &ThemeSnapshot) -> gpui::Div {
    let window = theme.color("window");
    div().absolute().left_0().right_0().bottom_0().h(theme.space("6")).rounded_b(theme.length("radius-sm"))
        .bg(linear_gradient(180., linear_color_stop(window.opacity(0.), 0.), linear_color_stop(window, 1.)))
}

/// Where the held block would land, as the spatial specimen draws it: a dot at each end, the line, and the words at
/// its middle, in the gap above a block (`top`) or below it.
fn insertion(top: bool, theme: &ThemeSnapshot) -> gpui::Div {
    let end = theme.space("2");
    let at = -(theme.space("2") + end) / 2.;
    let dot = || div().flex_none().size(end).rounded_full().bg(theme.color("primary"));
    let line = || div().flex_1().h(px(INSERTION)).bg(theme.color("primary"));
    let words = theme.text("caption-md").apply(div()).debug_selector(|| "insert-here".into()).flex_none()
        .px(theme.space("2")).rounded(theme.length("radius-xs"))
        .bg(theme.color("selection")).text_color(theme.color("primary")).child("Insert here");
    let row = div().debug_selector(|| "landing".into()).absolute().left_0().right_0().h(end)
        .flex().items_center().gap(theme.space("2"))
        .child(dot()).child(line()).child(words).child(line()).child(dot());
    if top { row.top(at) } else { row.bottom(at) }
}

/// A place on the page: a column, and a place in it from the top.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Spot {
    pub column: usize,
    pub index: usize,
}

impl Spot {
    pub const fn new(column: usize, index: usize) -> Self {
        Self { column, index }
    }
}

/// One of the page's columns: the name its blocks' placement gives it, and how many blocks it holds.
#[derive(Clone, Debug, PartialEq)]
pub struct Column {
    pub id: SharedString,
    pub len: usize,
}

impl Column {
    /// Its name as the page says it: "Column Right" for `right`.
    pub fn name(&self) -> String {
        let mut letters = self.id.chars();
        let id = letters.next().map_or(String::new(), |first| first.to_uppercase().chain(letters).collect());
        format!("Column {id}")
    }
}

/// A pointer move lifted off the page: where the pointer was when it began following, and where it is now. The
/// preview is drawn that far from the block's own place, locked to the pointer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lift {
    pub start: Point<Pixels>,
    pub at: Point<Pixels>,
}

/// A gesture in progress. `Move` carries the place the block, or with `copy` a second view of it, would land on if
/// dropped now; `lift` is the pointer's, once it has moved.
#[derive(Clone, Debug, PartialEq)]
pub enum Gesture {
    Move { block: EntityId, from: Spot, to: Spot, pointer: bool, copy: bool, lift: Option<Lift> },
    /// `start` is where the pointer went down; a keyboard resize commits each step and is never in progress. `fits`
    /// is whether the block fitted its content before, which a cancelled resize gives back.
    Resize { block: EntityId, from: f32, start: Pixels, fits: bool },
    /// The split between two columns, from the pointer.
    Split { from: u8 },
}

/// One undo entry.
#[derive(Clone, Debug, PartialEq)]
pub enum Edit {
    Move { block: EntityId, from: Spot, to: Spot },
    /// A second view of `source`, made at `to`. Undoing it takes the view away and leaves the source alone.
    Copy { block: EntityId, source: EntityId, to: Spot },
    /// `fitted` is whether the block fitted its content before, which undoing it gives back.
    Resize { block: EntityId, from: f32, to: f32, fitted: bool },
    Split { from: u8, to: u8 },
}

/// Where the held block would land, drawn as the insertion line: above or below a block, or in an empty column.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Landing {
    Above(EntityId),
    Below(EntityId),
    Empty(usize),
}

/// What the host draws in a block's content slot, by the block's instance ID, in place of its kind's lines and custom
/// view; `None` leaves the kind's own.
pub type Content = Rc<dyn Fn(&str, &Window, &mut App) -> Option<AnyElement>>;

/// What the page draws above its blocks, inside its scroll.
pub type Above = Rc<dyn Fn(&ThemeSnapshot) -> AnyElement>;

pub struct Page {
    /// Every block, column by column, each column top to bottom.
    pub blocks: Vec<Entity<Block>>,
    pub columns: Vec<Column>,
    /// The first column's share of the grid, where there are two.
    pub split: u8,
    pub undo: Vec<Edit>,
    pub gesture: Option<Gesture>,
    pub selected: Option<EntityId>,
    pub inspecting: Option<Entity<Block>>,
    /// The control that opened the inspector, which focus goes back to when it closes.
    inspected_from: Option<FocusHandle>,
    /// The inspector's close button, which focus moves to when it opens.
    pub close: FocusHandle,
    /// The inspector's height presets, in `PRESETS`' order.
    pub presets: [FocusHandle; 3],
    pub focus: FocusHandle,
    /// The divider between two columns, which moves the split.
    pub divider: FocusHandle,
    pub toast: Entity<Toast>,
    /// The undo stack's length just after the edit the toast offers to undo, while it offers it.
    toasted: Option<usize>,
    /// Each column's blocks' bounds as last laid out: what a pointer drag aims at.
    laid_out: Rc<RefCell<Vec<Vec<Bounds<Pixels>>>>>,
    /// Each column's bounds as last laid out, which say the column a pointer is over and the split it is at.
    columns_laid_out: Rc<RefCell<Vec<Bounds<Pixels>>>>,
    /// What each block's handle and resize strip losing focus does, made in the frame after the block arrives, which
    /// has the window.
    watching: Vec<Subscription>,
    watched: Vec<EntityId>,
    /// The block whose keyboard resize steps are still being gathered into the last undo entry.
    stepping: Option<EntityId>,
    /// What the last landed move did, in words, kept in a status for a screen reader to read.
    pub announced: Option<SharedString>,
    /// The page's width as last laid out, which says whether the inspector sits beside the blocks or replaces them.
    width: Rc<Cell<Option<Pixels>>>,
    /// The blocks' scroll, kept while a sheet inspector draws in their place.
    scroll: ScrollHandle,
    pub content: Option<Content>,
    pub above: Option<Above>,
    /// Customising the page: every block shows its handle.
    pub customising: bool,
    /// Two columns drawn one above the other, the first then the second, where the width the page leaves them, past
    /// its padding and an inspector beside them, is under `columns_stack_below`. Set as the page draws.
    pub stacked: bool,
    /// What the page, its toast and its blocks' custom views draw under.
    scope: theme::Scope,
}

impl Page {
    /// The page for `specs`, each block in the column its placement names, in order of its placement's index. Columns
    /// come in the order their names first appear; a block with no placement is in `main`.
    pub fn new(specs: Vec<Value>, cx: &mut Context<Self>) -> Self {
        let mut columns: Vec<Column> = Vec::new();
        let mut placed: Vec<(usize, usize, Value)> = specs.into_iter().enumerate().map(|(order, spec)| {
            let placement = &spec["extensions"][HOST_NS]["placement"];
            let id = placement["column"].as_str().unwrap_or("main");
            let column = columns.iter().position(|column| column.id == id).unwrap_or_else(|| {
                columns.push(Column { id: id.to_owned().into(), len: 0 });
                columns.len() - 1
            });
            columns[column].len += 1;
            let index = placement["index"].as_u64().map_or(order, |index| index as usize);
            (column, index, spec)
        }).collect();
        placed.sort_by_key(|(column, index, _)| (*column, *index));
        if columns.is_empty() {
            columns.push(Column { id: "main".into(), len: 0 });
        }
        let blocks: Vec<_> = placed.into_iter().map(|(_, _, spec)| cx.new(|cx| Block::new(spec, cx))).collect();
        for block in &blocks {
            cx.observe(block, |_, _, cx| cx.notify()).detach();
        }
        let toast = cx.new(Toast::new);
        cx.observe(&toast, |_, _, cx| cx.notify()).detach();
        Self {
            blocks,
            columns,
            split: SPLIT,
            undo: Vec::new(),
            gesture: None,
            selected: None,
            inspecting: None,
            inspected_from: None,
            close: cx.focus_handle().tab_stop(true),
            presets: std::array::from_fn(|_| cx.focus_handle().tab_stop(true)),
            focus: cx.focus_handle(),
            divider: cx.focus_handle().tab_stop(true),
            toast,
            toasted: None,
            laid_out: Rc::default(),
            columns_laid_out: Rc::default(),
            watching: Vec::new(),
            watched: Vec::new(),
            stepping: None,
            announced: None,
            width: Rc::default(),
            scroll: ScrollHandle::new(),
            content: None,
            above: None,
            customising: false,
            stacked: false,
            scope: theme::Scope::App,
        }
    }

    /// Draws the page, its toast and its blocks' custom views under `scope`. Set it before the first frame, which makes
    /// the custom views.
    pub fn set_scope(&mut self, scope: theme::Scope, cx: &mut Context<Self>) {
        self.toast.update(cx, |toast, _| toast.scope = scope.clone());
        self.scope = scope;
    }

    /// The blocks' scroll.
    pub fn scroll(&self) -> &ScrollHandle {
        &self.scroll
    }

    /// Every block's bounds as last painted, in place order.
    pub fn drawn(&self) -> Vec<Bounds<Pixels>> {
        self.laid_out.borrow().iter().flatten().copied().collect()
    }

    pub fn place(&self, block: EntityId) -> Option<usize> {
        self.blocks.iter().position(|known| known.entity_id() == block)
    }

    /// Where `block` sits: its column, and its place in it.
    pub fn spot(&self, block: EntityId) -> Option<Spot> {
        self.place(block).map(|place| self.spot_at(place))
    }

    fn spot_at(&self, mut place: usize) -> Spot {
        for (column, held) in self.columns.iter().enumerate() {
            if place < held.len {
                return Spot::new(column, place);
            }
            place -= held.len;
        }
        Spot::new(self.columns.len() - 1, self.columns[self.columns.len() - 1].len + place)
    }

    fn place_of(&self, spot: Spot) -> usize {
        self.columns[..spot.column].iter().map(|column| column.len).sum::<usize>() + spot.index
    }

    /// `spot` in words, in a column of `of` blocks: "Column Right, position 2 of 3", or the position alone on a page
    /// of one column.
    fn describe(&self, spot: Spot, of: usize) -> String {
        let at = format!("position {} of {of}", spot.index + 1);
        match self.columns.len() {
            1 => at,
            _ => format!("{}, {at}", self.columns[spot.column].name()),
        }
    }

    /// Where a block went, for the toast: its column, or its position on a page of one column.
    fn toward(&self, spot: Spot) -> String {
        match self.columns.len() {
            1 => self.describe(spot, self.columns[spot.column].len),
            _ => self.columns[spot.column].name(),
        }
    }

    /// The block at `place` where the last frame laid it out, in window coordinates.
    pub fn laid_out(&self, place: usize) -> Option<Bounds<Pixels>> {
        let spot = self.spot_at(place);
        self.laid_out.borrow().get(spot.column)?.get(spot.index).copied()
    }

    /// The column at `column` where the last frame laid it out.
    pub fn column_laid_out(&self, column: usize) -> Option<Bounds<Pixels>> {
        self.columns_laid_out.borrow().get(column).copied()
    }

    /// Every instance as it stands, with its place and size under the host's extension. Nothing about the plugin's
    /// state is written, so a disabled or failed plugin exports the same instance, and a block nobody moved or
    /// resized exports as it was loaded: a whole height is written as a whole number, and a block that fits its
    /// content writes no height.
    pub fn export(&self, cx: &App) -> Vec<Value> {
        self.blocks.iter().enumerate().map(|(place, block)| {
            let spot = self.spot_at(place);
            let block = block.read(cx);
            let mut spec = block.spec.clone();
            let mut host = json!({ "placement": { "column": self.columns[spot.column].id.as_ref(), "index": spot.index } });
            if !block.fits {
                let height = if block.height.fract() == 0. { json!(block.height as i64) } else { json!(block.height) };
                host["size"] = json!({ "height": height });
            }
            spec["extensions"][HOST_NS] = host;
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

    /// Whether a second view of `block` can be made: its kind says it can have one.
    pub fn can_copy(&self, block: EntityId, cx: &App) -> bool {
        self.place(block).is_some_and(|place| {
            cx.try_global::<Plugins>().and_then(|plugins| plugins.find(self.blocks[place].read(cx).kind()))
                .is_some_and(|found| found.kind.multi_view)
        })
    }

    fn unavailable(&self, block: EntityId, cx: &App) -> SharedString {
        let title = self.place(block).map(|place| self.blocks[place].read(cx).title()).unwrap_or_default();
        format!("Copying is unavailable for {title}").into()
    }

    /// Picks a block up, from the pointer or the keyboard.
    pub fn grab(&mut self, block: EntityId, pointer: bool, cx: &mut Context<Self>) {
        self.pick_up(block, pointer, false, cx);
    }

    /// Picks a block up, or with `copy` a second view of it, which is aimed just under it to start.
    pub fn pick_up(&mut self, block: EntityId, pointer: bool, copy: bool, cx: &mut Context<Self>) {
        if let Some(from) = self.spot(block) {
            let to = if copy { Spot::new(from.column, from.index + 1) } else { from };
            self.gesture = Some(Gesture::Move { block, from, to, pointer, copy, lift: None });
            self.selected = Some(block);
            self.stepping = None;
            // A copy that cannot land says so as it is picked up, before any drop.
            self.announced = (copy && !self.can_copy(block, cx)).then(|| self.unavailable(block, cx));
            cx.notify();
        }
    }

    /// The last place in `column` the held block can land on: past every block there, less itself when it moves
    /// within its own column.
    fn last_in(&self, column: usize) -> usize {
        match self.gesture {
            Some(Gesture::Move { from, copy: false, .. }) if from.column == column => self.columns[column].len - 1,
            _ => self.columns[column].len,
        }
    }

    /// Moves the held block's landing place within the column it is aimed at, kept to the column.
    pub fn aim(&mut self, index: usize, cx: &mut Context<Self>) {
        if let Some(Gesture::Move { to, .. }) = self.gesture {
            self.aim_at(Spot::new(to.column, index), cx);
        }
    }

    /// Moves the held block's landing place, kept to the page: a column past the last is the last, and a place past
    /// a column's end is its end.
    pub fn aim_at(&mut self, spot: Spot, cx: &mut Context<Self>) {
        let column = spot.column.min(self.columns.len() - 1);
        let to = Spot::new(column, spot.index.min(self.last_in(column)));
        if let Some(Gesture::Move { to: aimed, .. }) = &mut self.gesture {
            *aimed = to;
            cx.notify();
        }
    }

    /// The held block's landing place in words, as the column will count it once landed.
    fn aimed_words(&self) -> Option<String> {
        let Some(Gesture::Move { from, to, copy, .. }) = self.gesture else { return None };
        let of = self.columns[to.column].len + usize::from(copy || to.column != from.column);
        Some(self.describe(to, of))
    }

    /// Lands the held block, with one undo entry if it moved, or makes its second view, with one entry. The block is
    /// found by its identity, not the place it was picked up from. A copy its kind refuses lands nothing.
    pub fn drop_block(&mut self, cx: &mut Context<Self>) {
        let Some(Gesture::Move { block, to, copy, .. }) = self.gesture.take() else { return };
        let Some(from) = self.spot(block) else { return };
        let Some(title) = self.place(block).map(|place| self.blocks[place].read(cx).title()) else { return };
        if copy && !self.can_copy(block, cx) {
            self.announced = Some(self.unavailable(block, cx));
        } else if copy {
            let view = self.copy_block(block, to, cx);
            self.push(Edit::Copy { block: view, source: block, to }, cx);
            self.landed(format!("Copied {title} to {}", self.describe(to, self.columns[to.column].len)),
                format!("Copied “{title}” to {}", self.toward(to)), cx);
        } else if from != to {
            self.relocate(from, to);
            self.push(Edit::Move { block, from, to }, cx);
            self.landed(format!("Moved {title} to {}", self.describe(to, self.columns[to.column].len)),
                format!("Moved “{title}” to {}", self.toward(to)), cx);
        }
        cx.notify();
    }

    /// Takes the block at `from` out and puts it in at `to`, a place counted without it.
    fn relocate(&mut self, from: Spot, to: Spot) {
        let moved = self.blocks.remove(self.place_of(from));
        self.columns[from.column].len -= 1;
        self.blocks.insert(self.place_of(to), moved);
        self.columns[to.column].len += 1;
    }

    /// Makes a second view of `source` at `to`: the same instance under a new identity, with its own place, size and
    /// state from here on. Nothing runs again and no resource is made; a custom view draws the same fields.
    fn copy_block(&mut self, source: EntityId, to: Spot, cx: &mut Context<Self>) -> EntityId {
        let source = self.blocks[self.place(source).expect("the source is on the page")].clone();
        let (mut spec, height, fits, outcome) = {
            let source = source.read(cx);
            (source.spec.clone(), source.height, source.fits, source.outcome)
        };
        let base = spec["instance_id"].as_str().unwrap_or_default().to_owned();
        let taken: Vec<Value> = self.blocks.iter().map(|block| block.read(cx).spec["instance_id"].clone()).collect();
        let id = (1..).map(|n| format!("{base}.view-{n}")).find(|id| !taken.iter().any(|taken| taken == id.as_str())).unwrap_or(base);
        spec["instance_id"] = id.into();
        let view = cx.new(|cx| Block { height, fits, outcome, ..Block::new(spec, cx) });
        cx.observe(&view, |_, _, cx| cx.notify()).detach();
        let id = view.entity_id();
        self.blocks.insert(self.place_of(to), view);
        self.columns[to.column].len += 1;
        id
    }

    /// Adds an undo entry. Whatever the toast offered to undo is no longer the last edit, so it goes.
    fn push(&mut self, edit: Edit, cx: &mut Context<Self>) {
        self.undo.push(edit);
        if self.toasted.take().is_some() {
            self.toast.update(cx, |toast, cx| toast.dismiss(cx));
        }
    }

    /// Says what a landed move or copy did: once in the status, and in the toast, whose Undo undoes it.
    fn landed(&mut self, said: String, shown: String, cx: &mut Context<Self>) {
        self.announced = Some(said.into());
        self.toasted = Some(self.undo.len());
        let page = cx.entity().downgrade();
        let undo: Run = Rc::new(move |window: &mut Window, cx: &mut App| {
            page.update(cx, |page, cx| page.undo_toasted(window, cx)).ok();
        });
        self.toast.update(cx, |toast, cx| toast.show(shown, Some(undo), cx));
    }

    /// The toast's Undo: the same single edit as Command-Z, while it is still the last one. Its button goes with it,
    /// so focus goes to the block it moved, or the one it copied.
    fn undo_toasted(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.gesture.is_some() || self.toasted != Some(self.undo.len()) {
            return;
        }
        let back = match self.undo.last() {
            Some(Edit::Move { block, .. } | Edit::Copy { source: block, .. }) => *block,
            _ => return,
        };
        self.undo(cx);
        if let Some(place) = self.place(back) {
            let handle = self.blocks[place].read(cx).handle.clone();
            window.focus(&handle, cx);
        }
    }

    pub fn start_resize(&mut self, block: EntityId, start: Pixels, cx: &mut Context<Self>) {
        if let Some(place) = self.place(block) {
            let block_data = self.blocks[place].read(cx);
            let (from, fits) = (block_data.shown_height(), block_data.fits);
            self.gesture = Some(Gesture::Resize { block, from, start, fits });
            self.selected = Some(block);
            self.stepping = None;
            cx.notify();
        }
    }

    /// Sets a block's height, continuously, kept to its kind's legal bounds. A sized block no longer fits its content.
    fn set_height(&mut self, block: EntityId, height: f32, cx: &mut Context<Self>) -> Option<f32> {
        let block = self.blocks[self.place(block)?].clone();
        let (min, max) = bounds(block.read(cx).kind(), cx);
        Some(block.update(cx, |block, cx| {
            block.height = height.clamp(min, max);
            block.fits = false;
            cx.notify();
            block.height
        }))
    }

    /// Gives a block back whether it fits its content, as it was before a resize that is undone or comes to nothing.
    fn set_fits(&mut self, block: EntityId, fits: bool, cx: &mut Context<Self>) {
        if let Some(place) = self.place(block) {
            self.blocks[place].update(cx, |block, _| block.fits = fits);
        }
    }

    /// Sets a block to the preset `name`, with one undo entry, or says why its kind cannot take that height.
    pub fn set_preset(&mut self, block: EntityId, name: &str, cx: &mut Context<Self>) -> Result<(), String> {
        let (_, to) = PRESETS.into_iter().find(|(preset, _)| *preset == name).ok_or_else(|| format!("No preset is called {name}"))?;
        let place = self.place(block).ok_or("The block is not on the page")?;
        if let Some(why) = preset_refusal(to, bounds(self.blocks[place].read(cx).kind(), cx)) {
            return Err(why);
        }
        let (from, fitted) = (self.blocks[place].read(cx).shown_height(), self.blocks[place].read(cx).fits);
        self.stepping = None;
        self.set_height(block, to, cx);
        if from != to {
            self.push(Edit::Resize { block, from, to, fitted }, cx);
        } else {
            self.set_fits(block, fitted, cx);
        }
        Ok(())
    }

    fn finish_resize(&mut self, cx: &mut Context<Self>) {
        if let Some(Gesture::Resize { block, from, fits, .. }) = self.gesture.take() {
            let to = self.place(block).map_or(from, |place| self.blocks[place].read(cx).height);
            match to != from {
                true => self.push(Edit::Resize { block, from, to, fitted: fits }, cx),
                false => self.set_fits(block, fits, cx),
            }
            cx.notify();
        }
    }

    /// One keyboard resize step. Steps in a row on one block are one undo entry, which ends when its strip loses focus
    /// or another action is taken; a run that comes back to where it began leaves no entry.
    pub fn step_resize(&mut self, block: EntityId, by: f32, cx: &mut Context<Self>) {
        let Some((now, fitted)) = self.place(block).map(|place| (self.blocks[place].read(cx).shown_height(), self.blocks[place].read(cx).fits))
        else { return };
        let Some(to) = self.set_height(block, now + by, cx) else { return };
        let open = self.stepping.take() == Some(block);
        match self.undo.last_mut() {
            Some(Edit::Resize { block: last, from, to: end, fitted }) if open && *last == block => {
                if *from == to {
                    let fitted = *fitted;
                    self.undo.pop();
                    self.set_fits(block, fitted, cx);
                    return;
                }
                *end = to;
            }
            _ if to == now => return self.set_fits(block, fitted, cx),
            _ => self.push(Edit::Resize { block, from: now, to, fitted }, cx),
        }
        self.stepping = Some(block);
    }

    /// The split in words, as the divider gives its value and the status says a change: "Column Left, 8 of 12".
    fn split_words(&self) -> String {
        format!("{}, {} of {GRID}", self.columns[0].name(), self.split)
    }

    /// Moves the split by `by` grid columns, kept to 4/8 to 8/4, with one undo entry.
    pub fn step_split(&mut self, by: i8, cx: &mut Context<Self>) {
        let to = (self.split as i8 + by).clamp(*SPLITS.start() as i8, *SPLITS.end() as i8) as u8;
        self.stepping = None;
        if to != self.split {
            self.push(Edit::Split { from: self.split, to }, cx);
            self.split = to;
            self.announced = Some(self.split_words().into());
            cx.notify();
        }
    }

    pub fn start_split(&mut self, cx: &mut Context<Self>) {
        self.gesture = Some(Gesture::Split { from: self.split });
        self.stepping = None;
        cx.notify();
    }

    /// The split a pointer at `x` asks for: the whole grid column nearest it, kept to 4/8 to 8/4.
    fn split_at(&self, x: Pixels) -> u8 {
        let laid_out = self.columns_laid_out.borrow();
        let (Some(first), Some(last)) = (laid_out.first(), laid_out.last()) else { return self.split };
        let share = (x - first.left()) / (last.right() - first.left()) * GRID as f32;
        share.round().clamp(*SPLITS.start() as f32, *SPLITS.end() as f32) as u8
    }

    fn finish_split(&mut self, cx: &mut Context<Self>) {
        if let Some(Gesture::Split { from }) = self.gesture.take() {
            if self.split != from {
                self.push(Edit::Split { from, to: self.split }, cx);
                self.announced = Some(self.split_words().into());
            }
            cx.notify();
        }
    }

    /// Puts back whatever the gesture in progress changed, with no undo entry.
    pub fn cancel(&mut self, cx: &mut Context<Self>) {
        match self.gesture.take() {
            Some(Gesture::Resize { block, from, fits, .. }) => {
                self.set_height(block, from, cx);
                self.set_fits(block, fits, cx);
            }
            Some(Gesture::Split { from }) => self.split = from,
            _ => {}
        }
        cx.notify();
    }

    /// Walks back the last entry. It waits for a gesture in progress to land or be cancelled, so it never moves blocks
    /// out from under a held one. Undoing a move or copy says so once in the status, and in the toast where the toast
    /// offered it.
    pub fn undo(&mut self, cx: &mut Context<Self>) {
        if self.gesture.is_some() {
            return;
        }
        self.stepping = None;
        let toasted = self.toasted.take() == Some(self.undo.len());
        let title = |page: &Self, block: EntityId, cx: &App| page.place(block).map(|place| page.blocks[place].read(cx).title()).unwrap_or_default();
        let undone = match self.undo.pop() {
            Some(Edit::Move { block, from, .. }) => {
                if let Some(now) = self.spot(block) {
                    self.relocate(now, from);
                }
                Some(format!("Moved “{}” back to {}", title(self, block, cx), self.toward(from)))
            }
            Some(Edit::Copy { block, source, .. }) => {
                if let Some(place) = self.place(block) {
                    let column = self.spot_at(place).column;
                    let view = self.blocks.remove(place);
                    self.columns[column].len -= 1;
                    if self.inspecting.as_ref() == Some(&view) {
                        self.inspecting = None;
                    }
                    if self.selected == Some(block) {
                        self.selected = None;
                    }
                }
                Some(format!("Removed the copy of “{}”", title(self, source, cx)))
            }
            Some(Edit::Resize { block, from, fitted, .. }) => {
                self.set_height(block, from, cx);
                self.set_fits(block, fitted, cx);
                None
            }
            Some(Edit::Split { from, .. }) => {
                self.split = from;
                self.announced = Some(self.split_words().into());
                None
            }
            None => return,
        };
        if let Some(undone) = undone {
            self.announced = Some(undone.clone().into());
            if toasted {
                self.toast.update(cx, |toast, cx| toast.show(undone, None, cx));
            }
        }
        cx.notify();
    }

    /// The place a pointer at `at` would drop the held block on: the column it is over, or the nearest, and past
    /// every block there whose middle is above it, the held block aside where it moves.
    fn destination(&self, from: Spot, copy: bool, at: Point<Pixels>) -> Spot {
        let away = |bounds: &Bounds<Pixels>| match at.x {
            x if x < bounds.left() => f32::from(bounds.left() - x),
            x if x > bounds.right() => f32::from(x - bounds.right()),
            _ => 0.,
        };
        let column = self.columns_laid_out.borrow().iter().enumerate()
            .min_by(|(_, one), (_, other)| away(one).total_cmp(&away(other)))
            .map_or(from.column, |(column, _)| column);
        let index = self.laid_out.borrow().get(column).map_or(0, |laid_out| laid_out.iter().enumerate()
            .filter(|(index, bounds)| (copy || Spot::new(column, *index) != from) && bounds.center().y < at.y)
            .count());
        Spot::new(column, index)
    }

    /// Follows the pointer for a pointer gesture. True when the host took the move. A gesture the pointer moves with
    /// no left button down lost its release, to another window or app, and finishes where the button was last down: a
    /// resize at the height it reached, a move on the place it was aimed at, which is no entry where that is its own.
    /// Option held makes a move a copy, and letting it go makes it a move again.
    fn pointer_moved(&mut self, at: Point<Pixels>, left: bool, alt: bool, cx: &mut Context<Self>) -> bool {
        match self.gesture.clone() {
            Some(Gesture::Move { pointer: true, .. }) if !left => self.drop_block(cx),
            Some(Gesture::Move { from, pointer: true, lift, .. }) => {
                let to = self.destination(from, alt, at);
                if let Some(Gesture::Move { to: aimed, copy, lift: lifted, .. }) = &mut self.gesture {
                    (*aimed, *copy) = (to, alt);
                    *lifted = Some(Lift { start: lift.map_or(at, |lift| lift.start), at });
                }
                cx.notify();
            }
            Some(Gesture::Resize { .. }) if !left => self.finish_resize(cx),
            Some(Gesture::Resize { block, from, start, .. }) => {
                self.set_height(block, from + f32::from(at.y - start), cx);
            }
            Some(Gesture::Split { .. }) if !left => self.finish_split(cx),
            Some(Gesture::Split { .. }) => {
                self.split = self.split_at(at.x);
                cx.notify();
            }
            None | Some(Gesture::Move { pointer: false, .. }) => return false,
        }
        true
    }

    /// Option pressed or let go while a pointer move is held turns it into a copy or back, where the pointer is.
    fn modifiers_changed(&mut self, alt: bool, cx: &mut Context<Self>) {
        if let Some(Gesture::Move { from, pointer: true, copy, lift: Some(lift), .. }) = self.gesture.clone() {
            if copy != alt {
                let to = self.destination(from, alt, lift.at);
                if let Some(Gesture::Move { to: aimed, copy, .. }) = &mut self.gesture {
                    (*aimed, *copy) = (to, alt);
                }
                cx.notify();
            }
        }
    }

    /// A press anywhere outside a block held from the keyboard puts it back, with no entry. A press inside it keeps
    /// the grab, and focus on its handle: nothing under the press takes focus from it.
    fn pointer_down(&mut self, at: Point<Pixels>, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(Gesture::Move { from, pointer: false, .. }) = self.gesture {
            let inside = self.laid_out(self.place_of(from)).is_some_and(|held| held.contains(&at));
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

    /// Watches each block's handle, resize strip and frame once, a copy too once it arrives.
    fn watch(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        for block in self.blocks.clone() {
            let id = block.entity_id();
            if self.watched.contains(&id) {
                continue;
            }
            self.watched.push(id);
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
            Some(Gesture::Split { .. }) => self.finish_split(cx),
            _ => return false,
        }
        true
    }

    /// Opens the inspector on `block`, from the control with `from`, which takes focus back on close: the block's
    /// Inspect button where it is `None`.
    pub fn inspect(&mut self, block: Entity<Block>, from: Option<FocusHandle>, window: &mut Window, cx: &mut Context<Self>) {
        self.selected = Some(block.entity_id());
        self.inspected_from = from;
        self.inspecting = Some(block);
        window.focus(&self.close, cx);
        cx.notify();
    }

    /// Closes the inspector and gives focus back to the control that opened it.
    pub fn close_inspector(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(block) = self.inspecting.take() {
            let from = self.inspected_from.take().unwrap_or_else(|| block.read(cx).inspect.clone());
            window.focus(&from, cx);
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

    /// Space picks the block up, and Option with Space a second view of it. Held, Up and Down aim it within its
    /// column, Left and Right aim it at the same place in the next column, and each aim is said in the status.
    fn on_handle_key(&mut self, block: EntityId, event: &KeyDownEvent, cx: &mut Context<Self>) {
        let held = match self.gesture {
            Some(Gesture::Move { block: moving, to, .. }) if moving == block => Some(to),
            _ => None,
        };
        let aim = |page: &mut Self, spot: Spot, cx: &mut Context<Self>| {
            page.aim_at(spot, cx);
            page.announced = page.aimed_words().map(Into::into);
        };
        match (event.keystroke.key.as_str(), held) {
            ("space", None) => self.pick_up(block, false, event.keystroke.modifiers.alt, cx),
            ("space" | "enter", Some(_)) => self.drop_block(cx),
            ("up", Some(to)) => aim(self, Spot::new(to.column, to.index.saturating_sub(1)), cx),
            ("down", Some(to)) => aim(self, Spot::new(to.column, to.index + 1), cx),
            ("left", Some(to)) => aim(self, Spot::new(to.column.saturating_sub(1), to.index), cx),
            ("right", Some(to)) => aim(self, Spot::new(to.column + 1, to.index), cx),
            _ => return,
        }
        cx.stop_propagation();
    }

    fn on_key(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let keystroke = &event.keystroke;
        if keystroke.key == "escape" && self.gesture.is_some() {
            self.cancel(cx);
            cx.stop_propagation();
        } else if keystroke.key == "z" && keystroke.modifiers.platform && !keystroke.modifiers.shift {
            // From the toast's Undo it is that Undo, which takes focus to the block before its button goes.
            match self.toast.read(cx).undo.is_focused(window) && self.toasted == Some(self.undo.len()) {
                true => self.undo_toasted(window, cx),
                false => self.undo(cx),
            }
            cx.stop_propagation();
        }
    }

    /// Where the held block would land, for its insertion line: none where it would land on its own place, or where
    /// it is a copy its kind refuses.
    fn landing(&self, cx: &App) -> Option<Landing> {
        let Some(Gesture::Move { block, from, to, copy, .. }) = self.gesture else { return None };
        if (!copy && from == to) || (copy && !self.can_copy(block, cx)) {
            return None;
        }
        let at = |index: usize| self.blocks[self.place_of(Spot::new(to.column, index))].entity_id();
        let others: Vec<usize> = (0..self.columns[to.column].len).filter(|&index| copy || Spot::new(to.column, index) != from).collect();
        match (others.get(to.index), others.last()) {
            (Some(&index), _) => Some(Landing::Above(at(index))),
            (None, Some(&index)) => Some(Landing::Below(at(index))),
            (None, None) => Some(Landing::Empty(to.column)),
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
                    block.view = Some(make(&block.spec["fields"], block.content.clone(), self.scope.clone(), cx));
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
    fn wrapper(&self, place: usize, block: &Entity<Block>, landing: Option<Landing>, theme: &Arc<ThemeSnapshot>, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let id = block.entity_id();
        let spot = self.spot_at(place);
        let instance = block.read(cx).spec["instance_id"].as_str().unwrap_or_default().to_owned();
        let hosted = self.content.clone().and_then(|content| content(&instance, window, cx));
        let data = block.read(cx);
        let title = data.title();
        let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(data.kind()));
        let plugin: SharedString = found.as_ref().map_or_else(|| data.kind().to_owned(), |found| found.plugin.name.clone()).into();
        let plugin_id = found.as_ref().map(|found| found.plugin.id.clone());
        let host_kind = found.as_ref().is_some_and(|found| found.plugin.host);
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
        let (height, saved, fits) = (data.shown_height(), data.evidence(), data.fits);
        let measured = data.measured.clone();
        let (min, max) = bounds(data.kind(), cx);
        let [handle, resize, frame, content, inspect, action, read] =
            [&data.handle, &data.resize, &data.frame, &data.content, &data.inspect, &data.action, &data.read].map(Clone::clone);
        let scroll = data.scroll.clone();

        let gutter = theme.layout("drag_gutter");
        let hairline = theme.layout("hairline");
        let group = SharedString::from(format!("block-{id}"));
        let (moving, lift, copy) = match self.gesture {
            Some(Gesture::Move { block, lift, copy, .. }) if block == id => (true, lift, copy),
            _ => (false, None, false),
        };
        // Lifted, the pointer carries a preview and a placeholder keeps the block's place; a copy its kind refuses
        // says so before the drop.
        let lift = lift.filter(|lift| lift.at != lift.start);
        let refused = moving && copy && !self.can_copy(id, cx);
        let resizing = matches!(self.gesture, Some(Gesture::Resize { block, .. }) if block == id);
        let selected = self.selected == Some(id);
        let handle_focused = handle.is_focused(window);

        // The handle: hidden at rest, shown on hover, focus, selection and while held.
        let shown = moving || handle_focused || selected || self.customising;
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
            .aria_description("Space picks the block up, and Option-Space a copy of it. Up and Down Arrow aim it, Left and Right \
                Arrow aim it at the next column, Space or Return places it, Escape puts it back.")
            .aria_keyshortcuts("Space Alt+Space")
            .aria_position_in_set(spot.index + 1).aria_size_of_set(self.columns[spot.column].len)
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
            .children((handle_focused && !moving).then(|| ring_around(theme.length("radius-xs"), theme)));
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
            .on_click(cx.listener(move |page, _, window, cx| page.inspect(inspected.clone(), None, window, cx)));
        let source = theme.text("caption-md").apply(div()).flex_none().px(theme.space("2")).rounded(theme.length("radius-xs"))
            .bg(theme.color("window")).text_color(theme.color("primary"))
            .child(format!("Plugin: {plugin}"));
        // The keyboard specs' hint under the title, while the handle has focus: what the arrows do, and once grabbed
        // from the keyboard, that they aim it.
        let keyboard_grab = matches!(self.gesture, Some(Gesture::Move { block, pointer: false, .. }) if block == id);
        let hint = match (handle_focused, moving) {
            (true, false) => Some("Arrow keys reorder"),
            (true, true) if keyboard_grab && self.columns.len() > 1 => Some("Grabbed · Press ↑↓ or ←→"),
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
            .bg(theme.color(if lift.is_some() { "drag-preview-fill" } else if moving { "elevated" } else if handle_focused { "hover" } else { "card-header" }))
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
                .children((!host_kind).then(|| source.debug_selector(|| format!("source-{place}"))))
                .child(div().ml_auto().flex().items_center().gap(theme.space("2"))
                    .children(state.as_ref().map(|state| state_chip(state, theme).debug_selector(|| format!("state-chip-{place}"))))
                    .children(readout)
                    .child(labelled(inspect_el, Role::Button, format!("Inspect {title}")))));

        // The content slot, a window-coloured panel as studies A1 and A2 draw it: the shared state in place of the
        // content, or the host-drawn lines and the custom view.
        let slot = div().id(SharedString::from(format!("slot-{id}"))).debug_selector(|| format!("slot-{place}"))
            .map(|slot| if fits { slot.flex_auto() } else { slot.flex_1() }).min_h(px(0.)).flex().flex_col().gap(theme.space("2"))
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
                let (page, inspected, from) = (cx.entity().downgrade(), block.clone(), read.clone());
                let open: Run = Rc::new(move |window: &mut Window, cx: &mut App| {
                    page.update(cx, |page, cx| page.inspect(inspected.clone(), Some(from.clone()), window, cx)).ok();
                });
                let (recover, read) = (run.map(|run| (&action, run)), Some((&read, open)));
                let body = state_body(format!("state-{id}").into(), state, &plugin, saved, recover, read, window, theme);
                slot.child(body)
            }
            None if hosted.is_some() => slot.children(hosted),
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

        // The badge for a lifted card, or a copy held from the keyboard: what letting go does. It sits clear above the
        // card's top-right corner, its right edge on the card's, so it never covers the header or the content. The
        // shared chip fills with its tone; this one keeps the lift's fill and edge, so it is drawn here in the chip's
        // shape.
        let badge = (lift.is_some() || copy).then(|| {
            let (words, ink) = match (copy, refused) {
                (_, true) => ("⊘ Copying unavailable", "attention"),
                (true, false) => ("+ Copy", "success"),
                (false, _) => ("↕ Move", "ink-primary"),
            };
            let badge = theme.text("label-md").apply(div()).debug_selector(|| "drag-badge".into()).flex_none().whitespace_nowrap()
                .px(theme.space("2")).rounded(theme.length("radius-xs")).bg(theme.color("drag-preview-fill"))
                .border(hairline).border_color(theme.color(if refused { "attention" } else { "drag-edge" }))
                .text_color(theme.color(ink))
                .child(words);
            // Placed from inside the card's border, so the border is added back to land on its outer edges.
            div().absolute().bottom_full().right(-hairline).pb(theme.space("1") + hairline).child(badge)
        });
        // A block with no saved height is as tall as its content, kept to its kind's bounds.
        let card = div().id(SharedString::from(format!("card-{id}"))).debug_selector(|| format!("card-{place}")).min_w_0().flex().flex_col()
            .map(|card| if fits { card.min_h(px(min)).max_h(px(max)) } else { card.h(px(height)) })
            .p(theme.space("4")).gap(theme.space("3"))
            .rounded(theme.length("radius-md")).border(hairline)
            // The card's own border, or selection's: studies A1 and A2 draw the Midnight card by its fill alone, and
            // Midnight binds its card border to none; Fieldnotes binds an elevated card in a divider border, as
            // validation 02 draws it. A held card's ring is its own.
            .border_color(theme.color(match () {
                _ if lift.is_some() && refused => "attention",
                _ if lift.is_some() => "drag-edge",
                _ if selected && !moving => "primary",
                _ => "card-border",
            }))
            // As the spatial specimens draw a row: revealed as on hover while its handle has focus, and elevated in a
            // primary ring while it is held from the keyboard. Lifted by the pointer it is the flat preview: the
            // drag-preview fill in a 1pt drag edge, with no ring and no shadow.
            .relative()
            .bg(theme.color(if lift.is_some() { "drag-preview-fill" } else if moving { "elevated" } else if handle_focused { "hover" } else { "card" }))
            .when(!moving, |el| el.group_hover(group.clone(), |style| style.bg(theme.color("hover"))))
            .when(moving && lift.is_none(), |el| el.child(held_ring(if refused { "attention" } else { "primary" }, theme)))
            .capture_any_mouse_down(cx.listener(move |page, _, _, cx| page.select(id, cx)))
            .child(header)
            .child(slot)
            // Last, so the header does not draw over it.
            .children(badge);

        // The resize strip: a hit target the registry sizes, holding the keyboard spec's 48 × 8 primary grip at its
        // centre, shown on hover, focus and while resizing. The focus ring wraps the grip alone.
        let hit = theme.layout("resize_hit_min");
        let strip_group = SharedString::from(format!("resize-{id}"));
        let strip_focused = resize.is_focused(window);
        let strip_focus = resize.clone();
        let step = f32::from(theme.space("1"));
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

        // Lifted, a dashed placeholder the block's height keeps its place, and the card follows the pointer, drawn
        // over everything and locked to it, with no easing.
        let card = match lift {
            Some(lift) => {
                let placeholder = div().debug_selector(|| format!("placeholder-{place}")).flex_none().h(px(height))
                    .rounded(theme.length("radius-md")).border(hairline).border_dashed().border_color(theme.color("divider"));
                let preview = div().absolute().top(lift.at.y - lift.start.y).left(lift.at.x - lift.start.x).w_full()
                    .debug_selector(|| "drag-preview".into()).child(card);
                div().child(placeholder).child(deferred(preview).with_priority(1)).into_any_element()
            }
            None => card.into_any_element(),
        };

        // A block that fits its content keeps the height its content was laid out at, which its readout, inspector
        // and resize start from.
        let wrapper = div()
            .when(fits && lift.is_none(), |el| el.on_children_prepainted(move |bounds, window, cx| {
                if let Some(card) = bounds.first() {
                    let laid = f32::from(card.size.height);
                    if measured.replace(laid) != laid {
                        window.defer(cx, |window, _| window.refresh());
                    }
                }
            }))
            .id(SharedString::from(format!("block-{id}"))).debug_selector(|| format!("block-{place}"))
            .group(group).relative().min_w_0().flex().flex_col()
            .child(card)
            .child(labelled(strip, Role::Splitter, format!("Resize {title}")))
            .children((landing == Some(Landing::Above(id))).then(|| insertion(true, theme)))
            .children((landing == Some(Landing::Below(id))).then(|| insertion(false, theme)))
            .aria_selected(selected);
        labelled(wrapper, Role::Group, title).into_any_element()
    }

    /// The divider between two columns: a 1pt line in a hit area the registry sizes, which the pointer drags and Left
    /// and Right Arrow step, with or without Option, landing on the same whole grid columns from 4/8 to 8/4.
    fn divider(&self, theme: &ThemeSnapshot, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let focused = self.divider.is_focused(window);
        let active = focused || matches!(self.gesture, Some(Gesture::Split { .. }));
        let (wider, narrower, focus) = (cx.entity().downgrade(), cx.entity().downgrade(), self.divider.clone());
        let line = div().w(theme.layout("hairline")).h_full()
            .map(|line| match active {
                true => line.bg(theme.color("primary")),
                false => line.bg(theme.color("divider")).group_hover("column-divider", |style| style.bg(theme.color("primary"))),
            });
        let el = div().id("column-divider").debug_selector(|| "column-divider".into()).group("column-divider")
            .track_focus(&self.divider).tab_stop(true)
            .aria_orientation(Orientation::Vertical)
            .aria_numeric_value(f64::from(self.split))
            .aria_min_numeric_value(f64::from(*SPLITS.start())).aria_max_numeric_value(f64::from(*SPLITS.end()))
            .aria_numeric_value_step(1.)
            .aria_value(self.split_words())
            .aria_description("Left and Right Arrow move the split between the columns by one of the grid's 12 columns.")
            .on_a11y_action(AccessibleAction::Increment, move |_, _, cx| {
                wider.update(cx, |page, cx| page.step_split(1, cx)).ok();
            })
            .on_a11y_action(AccessibleAction::Decrement, move |_, _, cx| {
                narrower.update(cx, |page, cx| page.step_split(-1, cx)).ok();
            })
            .relative().flex_none().w(theme.layout("resize_hit_min")).flex().justify_center().cursor_col_resize()
            // A gutter its focus ring's reach wider on each side, so the ring stands clear of the cards.
            .mx(theme.focus_offset() + theme.focus_width())
            .on_mouse_down(MouseButton::Left, cx.listener(move |page, _: &MouseDownEvent, window, cx| {
                page.start_split(cx);
                window.focus(&focus, cx);
                cx.stop_propagation();
            }))
            .on_key_down(cx.listener(|page, event: &KeyDownEvent, _, cx| {
                let by = match event.keystroke.key.as_str() {
                    "left" => -1,
                    "right" => 1,
                    _ => return,
                };
                page.step_split(by, cx);
                cx.stop_propagation();
            }))
            .child(line)
            .children(focused.then(|| ring(theme)));
        labelled(el, Role::Splitter, "Resize columns").into_any_element()
    }

    /// Where every other view of `block`'s source sits, in words: "position 1 of 4", or "Column Right, position 2 of
    /// 3" on two columns. A second view is its source's instance under the id `<source>.view-<n>`, so views share a
    /// source where their ids do once that is taken off.
    pub fn shared_with(&self, block: EntityId, cx: &App) -> Vec<String> {
        let source = |place: usize| source_of(self.blocks[place].read(cx).spec["instance_id"].as_str().unwrap_or_default()).to_owned();
        let Some(own) = self.place(block) else { return Vec::new() };
        (0..self.blocks.len()).filter(|&place| place != own && source(place) == source(own))
            .map(|place| {
                let spot = self.spot_at(place);
                self.describe(spot, self.columns[spot.column].len)
            })
            .collect()
    }

    /// The inspector for `block`: a panel beside the blocks, or, as a `sheet`, the whole page with Close at its top left.
    /// Its sections are Layout & Placement, Source binding where the block names its source or another view shares it,
    /// and the block.
    fn inspector(&self, block: &Entity<Block>, sheet: bool, theme: &Arc<ThemeSnapshot>, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let id = block.entity_id();
        let page = cx.entity().downgrade();
        let data = block.read(cx);
        let title = data.title();
        let sections = [Some(self.placement(id, data, page.clone(), theme, window, cx)), self.binding(id, theme, cx), Some(about(data, theme, cx))];
        let close: Run = Rc::new(move |window: &mut Window, cx: &mut App| {
            page.update(cx, |page, cx| page.close_inspector(window, cx)).ok();
        });
        inspector_panel(title, &self.close, close, sheet, sections.into_iter().flatten().collect(), window, theme).into_any_element()
    }

    /// Layout & Placement: the block's column and place, its width on the grid, and its height with the presets.
    fn placement(&self, id: EntityId, data: &Block, page: WeakEntity<Self>, theme: &Arc<ThemeSnapshot>, window: &Window, cx: &App) -> AnyElement {
        let spot = self.spot(id).unwrap_or(Spot::new(0, 0));
        let at = format!("position {} of {}", spot.index + 1, self.columns[spot.column].len);
        let column = match self.columns.len() {
            2 => format!("{}, {at}", self.columns[spot.column].name().trim_start_matches("Column ")),
            _ => upper_first(&at),
        };
        let height = data.shown_height();
        let bounds = bounds(data.kind(), cx);
        let segments = PRESETS.into_iter().zip(&self.presets).map(|((name, preset), focus)| {
            let page = page.clone();
            let act = match preset_refusal(preset, bounds) {
                Some(why) => Err(why.into()),
                None => Ok((focus.clone(), Rc::new(move |_: &mut Window, cx: &mut App| {
                    page.update(cx, |page, cx| page.set_preset(id, name, cx).ok()).ok();
                }) as Run)),
            };
            Segment { id: format!("height.{}", name.to_lowercase()).into(), words: name.into(), act }
        }).collect();
        let chosen = PRESETS.iter().position(|(_, preset)| *preset == height);
        inspector_section("inspector.layout", "Layout & Placement", vec![
            field_row("Column", column, theme).into_any_element(),
            field_row("Width", self.width_words(id), theme).into_any_element(),
            field_row("Height", format!("{height:.0} pt"), theme).into_any_element(),
            segmented("height", "Height", segments, chosen, window, theme).into_any_element(),
        ], theme).into_any_element()
    }

    /// The Width row's words for `block`: its share of the grid, or "Full width" where the columns are stacked and
    /// every block takes the page's width.
    pub fn width_words(&self, block: EntityId) -> String {
        let spot = self.spot(block).unwrap_or(Spot::new(0, 0));
        let width = match (self.columns.len(), spot.column) {
            (2, _) if self.stacked => return "Full width".into(),
            (2, 0) => self.split,
            (2, _) => GRID - self.split,
            _ => GRID,
        };
        format!("{width} of {GRID} columns")
    }

    /// Source binding's words for `block`, where the block names its source or another view shows the same one: the
    /// source, its URI or else the instance it was made from, and the lines under it, its update rule and where each
    /// other view sits (ledger v16 D4).
    pub fn binding_words(&self, block: EntityId, cx: &App) -> Option<(String, Vec<String>)> {
        let others = self.shared_with(block, cx);
        let data = self.blocks[self.place(block)?].read(cx);
        let bound = data.source();
        if others.is_empty() && bound.is_none() {
            return None;
        }
        let (source, mut lines) = match bound {
            Some(Source { uri, updates }) => (uri, updates.map(|updates| updates.words().to_owned()).into_iter().collect()),
            None => (source_of(data.spec["instance_id"].as_str().unwrap_or_default()).to_owned(), vec![]),
        };
        if !others.is_empty() {
            lines.extend(others.into_iter().map(|at| format!("Also shown: {at}")));
            lines.push("Each view keeps its own place and height".into());
        }
        Some((source, lines))
    }

    fn binding(&self, id: EntityId, theme: &ThemeSnapshot, cx: &App) -> Option<AnyElement> {
        let (source, lines) = self.binding_words(id, cx)?;
        let mut fields = vec![field_stacked("Source", source, theme).into_any_element()];
        fields.extend(lines.into_iter().map(|line| field_note(line, theme).into_any_element()));
        Some(inspector_section("inspector.source", "Source binding", fields, theme).into_any_element())
    }
}

/// The instance a second view was made from: its id with `.view-<n>` taken off.
fn source_of(instance: &str) -> &str {
    match instance.rsplit_once(".view-") {
        Some((source, n)) if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) => source,
        _ => instance,
    }
}

/// `words` with its first letter in capitals: "Position 1 of 3".
fn upper_first(words: &str) -> String {
    let mut letters = words.chars();
    letters.next().map_or(String::new(), |first| first.to_uppercase().chain(letters).collect())
}

/// The block section: what the block is, which plugin draws it and whether it can, and what it saved.
fn about(data: &Block, theme: &ThemeSnapshot, cx: &App) -> AnyElement {
    let found = cx.try_global::<Plugins>().and_then(|plugins| plugins.find(data.kind()));
    let plugin = found.as_ref().map_or("Not installed".into(), |found| format!("{} {}", found.plugin.name, found.plugin.version));
    let status = match found.as_ref().map(|found| found.status) {
        None => "Not installed".into(),
        Some(Status::Enabled) => "Enabled".into(),
        Some(Status::Disabled) => "Disabled".into(),
        Some(Status::Failed(why)) => format!("Failed: {why}"),
    };
    let fields = &data.spec["fields"];
    let mut rows = vec![
        field_row("Kind", data.kind().to_owned(), theme).into_any_element(),
        field_row("Plugin", plugin, theme).into_any_element(),
        field_row("Status", status, theme).into_any_element(),
        field_stacked("Instance", data.spec["instance_id"].as_str().unwrap_or_default().to_owned(), theme).into_any_element(),
    ];
    for (name, field) in [("Evidence", "evidence.summary"), ("Resource", "evidence.resource")] {
        rows.extend(field_text(fields, field).map(|value| field_stacked(name, value, theme).into_any_element()));
    }
    inspector_section("inspector.block", "Block", rows, theme).into_any_element()
}

impl Render for Page {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.make_views(cx);
        self.rehome_focus(window, cx);
        self.watch(window, cx);
        let theme = self.scope.theme(cx);
        let landing = self.landing(cx);
        let mut wrappers = self.blocks.clone().iter().enumerate()
            .map(|(place, block)| self.wrapper(place, block, landing, &theme, window, cx))
            .collect::<Vec<_>>().into_iter();
        // Below the width the blocks and the inspector both need, the inspector is a sheet that replaces the blocks.
        let least = theme.layout("content_min_width") + theme.layout("inspector_width");
        let narrow = self.width.get().is_some_and(|width| width < least);
        let sheet = narrow && self.inspecting.is_some();
        // The columns side by side on the 12-column grid, the first taking `split` of it where there are two, or one
        // above the other where the width left for them is too little for two.
        let beside = if self.inspecting.is_some() && !sheet { theme.layout("inspector_width") } else { px(0.) };
        let taken = beside + theme.layout("document_padding") * 2.;
        let stack_below = theme.layout("columns_stack_below");
        let count = self.columns.len();
        self.stacked = count == 2 && self.width.get().is_some_and(|width| width - taken < stack_below);
        let stacked = self.stacked;
        let inspector = self.inspecting.clone().map(|block| self.inspector(&block, sheet, &theme, window, cx));
        let columns: Vec<AnyElement> = self.columns.clone().into_iter().enumerate().map(|(index, column)| {
            let grow = match (count, index) {
                (2, 0) => self.split,
                (2, _) => GRID - self.split,
                _ => 1,
            };
            let (laid_out, len) = (self.laid_out.clone(), column.len);
            let el = div()
                .on_children_prepainted(move |mut bounds, _, _| {
                    // The insertion line an empty column draws is not a block.
                    bounds.truncate(len);
                    let mut laid_out = laid_out.borrow_mut();
                    laid_out.resize(count, Vec::new());
                    laid_out[index] = bounds;
                })
                .id(SharedString::from(format!("column-{}", column.id))).debug_selector(|| format!("column-{index}"))
                .relative().min_w_0().map(|el| match stacked {
                    true => el.w_full(),
                    false => el.flex_basis(px(0.)).flex_grow(f32::from(grow)),
                }).flex().flex_col().gap(theme.space("2"))
                .children(wrappers.by_ref().take(len))
                .children((landing == Some(Landing::Empty(index))).then(|| insertion(true, &theme)));
            match count {
                1 => el.into_any_element(),
                _ => labelled(el, Role::Group, column.name()).into_any_element(),
            }
        }).collect();
        let divider = (count == 2 && !stacked).then(|| self.divider(&theme, window, cx));
        let columns_laid_out = self.columns_laid_out.clone();
        let mut columns = columns.into_iter();
        let list = div().flex().when(stacked, |list| list.flex_col()).gap(theme.space("2"))
            .on_children_prepainted(move |bounds, _, _| {
                // Between two columns side by side is the divider, which is not a column.
                *columns_laid_out.borrow_mut() = bounds.into_iter().step_by(if count == 2 && !stacked { 2 } else { 1 }).collect();
            })
            .children(columns.next())
            .children(divider)
            .children(columns);

        // A pointer gesture follows the pointer anywhere in the window, over a plugin's content too, which does not
        // see the moves the host takes.
        let (page, width) = (cx.entity().downgrade(), self.width.clone());
        let crossed = page.clone();
        let follow = canvas(move |bounds, _, cx| {
            // The first frame lays out wide; one that finds the page on the other side of a line draws again, once
            // this frame is done: a refresh asked for while drawing is dropped.
            let sides = |width: Pixels| (width < least, width - taken < stack_below);
            if width.replace(Some(bounds.size.width)).map_or((false, false), sides) != sides(bounds.size.width) {
                let crossed = crossed.clone();
                cx.defer(move |cx| {
                    crossed.update(cx, |_, cx| cx.notify()).ok();
                });
            }
        }, move |_, _, window, _| {
            let moved = page.clone();
            window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
                let left = event.pressed_button == Some(MouseButton::Left);
                let alt = event.modifiers.alt;
                if phase == DispatchPhase::Capture && moved.update(cx, |page, cx| page.pointer_moved(event.position, left, alt, cx)).unwrap_or(false) {
                    cx.stop_propagation();
                }
            });
            let changed = page.clone();
            window.on_modifiers_changed(move |event: &ModifiersChangedEvent, _, cx| {
                changed.update(cx, |page, cx| page.modifiers_changed(event.modifiers.alt, cx)).ok();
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
                .track_scroll(&self.scroll).p(theme.layout("document_padding"))
                .children(self.above.as_ref().map(|above| above(&theme)))
                .child(list)))
            .children(inspector)
            // The toast, bottom centre over the page.
            .child(div().absolute().left_0().right_0().bottom(theme.space("6")).px(theme.space("4")).flex().justify_center()
                .child(self.toast.clone()))
            .children(self.announced.clone().map(|said| labelled(
                div().id("announced").absolute().size_0().overflow_hidden().child(said.clone()), Role::Status, said)))
            .child(follow)
    }
}
