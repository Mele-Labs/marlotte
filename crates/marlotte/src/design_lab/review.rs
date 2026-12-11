//! The Design Lab's review surface, in the app's window beside the Lab's sidebar: the entry's header and mode switch,
//! its toolbar, and the specimen on its canvas in one of four views. Preview shows it at a width; Compare beside its
//! reference; States every state at once; Specification with its measurements. Full canvas gives the canvas the
//! whole window.

use std::cell::Cell;
use std::rc::Rc;

use gpui::{
    canvas, div, img, prelude::*, px, relative, AnyElement, AnyView, App, Bounds, Context, Entity, FocusHandle, ImageSource, KeyDownEvent, Pixels, Role,
    SharedString, WeakEntity, Window,
};

use super::catalogue::FAMILIES;
use super::chrome::{
    full_canvas_button, mode_switch, popup_button, preview_choices, preview_panel, PREVIEW_CHOICES, PREVIEW_STOPS, separator, this_preview_button, toolbar, Mode, PreviewPanel,
};
use super::references::{pairing, Verdict};
use super::{built_in, compare, portraits, widths, Comparing, DesignLab, LabScope, Width};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, closed_floating, dismiss_layer, keycap, menu, menu_below, menu_under, open_floating, segmented, Look, MenuItem, Run, Segment};
use crate::theme::{self, IllustrationPick, ThemeSnapshot, FIELDNOTES, MIDNIGHT};

/// The component index, which names each entry's source.
const INDEX: &str = include_str!("../../../../docs/design/components.md");

/// This preview's choices, by their place in [`Review::picks`]. Each one's first segment is Follow app.
const APPEARANCE: usize = 0;
const CREW: usize = 1;
const ART: usize = 2;
const ILLUSTRATIONS: usize = 3;
const MOTION: usize = 4;

/// An item of Width's menu: its id, its words, and whether it fits and the width it sets, where it can be chosen.
type WidthItem = (String, String, Option<(bool, Option<Width>)>);

/// A tile of the States view.
const TILE: (f32, f32) = (360., 240.);

/// The review's menus and popover.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Popup {
    State,
    Width,
    Preview,
}

impl Popup {
    fn id(self) -> &'static str {
        match self {
            Popup::State => "review.state.menu",
            Popup::Width => "review.width.menu",
            Popup::Preview => "review.preview",
        }
    }
}

/// The review's own tab stops.
struct Focus {
    modes: [FocusHandle; 4],
    layout: [FocusHandle; 2],
    state: FocusHandle,
    width: FocusHandle,
    preview: FocusHandle,
    full_canvas: FocusHandle,
    exit: FocusHandle,
    differences: FocusHandle,
    /// The open menu's items, or This preview's choices and then Clear preview changes.
    items: Vec<FocusHandle>,
}

/// What Compare last settled for: the entry, its state, the appearance and character art.
type Compared = (&'static str, &'static str, String, bool);

pub struct Review {
    pub lab: Entity<DesignLab>,
    pub mode: Mode,
    pub full_canvas: bool,
    pub open: Option<Popup>,
    /// Whether the frame fills the canvas, where Width is Fit, rather than taking the pick's width.
    pub fit: bool,
    /// Compare's reference above the native rather than beside it.
    pub stacked: bool,
    /// Whether Compare shows its difference image.
    differences: bool,
    /// This preview's choices, each the segment chosen; 0 follows the app.
    pub picks: [usize; 5],
    /// The appearance Compare pins the preview to, where only the other has a reference.
    pub pinned: Option<&'static str>,
    compared: Option<Compared>,
    /// The width before Compare sized the frame to the reference, which leaving Compare restores.
    width_before: Option<Width>,
    /// The States view's specimens, mounted for one entry.
    tiles: Option<(&'static str, Vec<(&'static str, AnyView)>)>,
    focus: Focus,
    /// The canvas's bounds as last drawn.
    stage: Rc<Cell<Bounds<Pixels>>>,
}

impl Review {
    pub fn new(lab: Entity<DesignLab>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        cx.observe_in(&lab, window, |review, _, window, cx| {
            review.settle(window, cx);
            cx.notify();
        }).detach();
        let stop = || cx.focus_handle().tab_stop(true);
        let focus = Focus {
            modes: std::array::from_fn(|_| stop()),
            layout: std::array::from_fn(|_| stop()),
            state: stop(),
            width: stop(),
            preview: stop(),
            full_canvas: stop(),
            exit: stop(),
            differences: stop(),
            items: Vec::new(),
        };
        Review {
            lab,
            mode: Mode::Preview,
            full_canvas: false,
            open: None,
            fit: true,
            stacked: false,
            differences: false,
            picks: [0; 5],
            pinned: None,
            compared: None,
            width_before: None,
            tiles: None,
            focus,
            stage: Rc::default(),
        }
    }

    pub fn set_mode(&mut self, mode: Mode, window: &mut Window, cx: &mut Context<Self>) {
        if mode == self.mode {
            return;
        }
        if self.mode == Mode::Compare {
            let width = self.width_before.take();
            self.compared = None;
            self.lab.update(cx, |lab, cx| {
                lab.comparing = None;
                if let Some(width) = width {
                    lab.set_width(width, cx);
                }
            });
        }
        if mode == Mode::Compare {
            self.width_before = Some(self.lab.read(cx).pick.width);
        }
        self.mode = mode;
        self.settle(window, cx);
        cx.notify();
    }

    /// Brings what the view shows up to the lab's pick: the pin and the comparison in Compare, and the tiles in States.
    fn settle(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let pin = if self.mode == Mode::Compare { self.pin(cx) } else { None };
        if pin != self.pinned {
            self.pinned = pin;
            self.apply(cx);
        }
        if self.mode == Mode::Compare {
            let lab = self.lab.read(cx);
            let theme = lab.theme(cx);
            let key = (lab.pick.component, lab.pick.state, theme.appearance.manifest.id.clone(), theme.selection.character_art);
            if self.compared.as_ref() != Some(&key) {
                let scored = pairing(key.0, key.1, &key.2, key.3).is_some_and(|pairing| pairing.verdict == Verdict::Equivalent);
                let referenced = lab.reference(&theme).is_some();
                self.compared = Some(key);
                self.lab.update(cx, |lab, cx| match (scored && referenced, referenced) {
                    (true, _) => lab.compare(window, cx),
                    (false, true) => {
                        lab.comparing = None;
                        lab.set_width(Width::Reference, cx);
                    }
                    (false, false) => lab.comparing = None,
                });
            }
        }
        if self.mode == Mode::States {
            let entry = self.lab.read(cx).entry();
            if self.tiles.as_ref().map(|(id, _)| *id) != Some(entry.id) {
                // Each tile reports its content to a cell of its own: two specimens drawn into one cell would each
                // move it, and redraw the window, every frame.
                let scope = self.lab.read(cx).scope.clone();
                // A focused state's specimen takes focus as it mounts; the person's stays where it was.
                let had = window.focused(cx);
                let tiles = entry.states.iter().map(|state| {
                    let scope = LabScope { content: Rc::default(), ..scope.clone() };
                    (*state, (entry.mount)(state, &scope, window, cx))
                }).collect();
                self.tiles = Some((entry.id, tiles));
                if let Some(had) = had {
                    window.focus(&had, cx);
                    window.on_next_frame(move |window, cx| window.focus(&had, cx));
                }
            }
        }
    }

    /// The appearance Compare pins to: where the one the preview would show has no reference, the first built-in
    /// appearance that has one.
    fn pin(&self, cx: &App) -> Option<&'static str> {
        let lab = self.lab.read(cx);
        let art = lab.theme(cx).selection.character_art;
        let referenced = |id: &str| pairing(lab.pick.component, lab.pick.state, id, art)
            .is_some_and(|pairing| pairing.verdict != Verdict::None && pairing.reference.is_some());
        let own = match self.picks[APPEARANCE] {
            1 => MIDNIGHT.to_owned(),
            2 => FIELDNOTES.to_owned(),
            _ => theme::current(cx).appearance.manifest.id.clone(),
        };
        if referenced(&own) {
            return None;
        }
        [MIDNIGHT, FIELDNOTES].into_iter().find(|id| referenced(id))
    }

    /// Previews the app's selection with This preview's choices and Compare's pin over it.
    fn apply(&self, cx: &mut Context<Self>) {
        let app = theme::current(cx);
        let mut selection = app.selection.clone();
        let appearance = self.pinned.or(match self.picks[APPEARANCE] {
            1 => Some(MIDNIGHT),
            2 => Some(FIELDNOTES),
            _ => None,
        });
        if let Some(id) = appearance {
            selection.explicit.appearance = built_in(id);
        }
        if self.picks[CREW] == 1 {
            selection.explicit.crew = Some(portraits::shipped());
        }
        match self.picks[ART] {
            1 => selection.character_art = true,
            2 => selection.character_art = false,
            _ => {}
        }
        match self.picks[ILLUSTRATIONS] {
            1 => selection.explicit.illustration = IllustrationPick::Follow,
            2 => selection.explicit.illustration = IllustrationPick::Off,
            _ => {}
        }
        let reduce_motion = match self.picks[MOTION] {
            1 => true,
            2 => false,
            _ => app.reduce_motion(cx),
        };
        self.lab.update(cx, |lab, cx| {
            lab.switch(|chosen| *chosen = selection, cx);
            lab.set_reduce_motion(reduce_motion, cx);
        });
    }

    /// Chooses segment `at` of This preview's choice `which`.
    pub fn choose(&mut self, which: usize, at: usize, window: &mut Window, cx: &mut Context<Self>) {
        self.picks[which] = at;
        self.apply(cx);
        self.settle(window, cx);
        cx.notify();
    }

    /// Puts every choice back to following the app.
    pub fn clear(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.picks = [0; 5];
        self.apply(cx);
        self.settle(window, cx);
        // Clear can't be used now, so focus goes to the first Follow app that can be chosen.
        let first = if self.pinned.is_some() { PREVIEW_CHOICES[APPEARANCE].2.len() } else { 0 };
        if let Some(first) = self.focus.items.get(first).filter(|_| self.open == Some(Popup::Preview)) {
            window.focus(first, cx);
        }
        cx.notify();
    }

    pub fn toggle(&mut self, popup: Popup, window: &mut Window, cx: &mut Context<Self>) {
        if self.open == Some(popup) {
            self.close(window, cx);
            return;
        }
        if let Some(open) = self.open.take() {
            closed_floating(open.id(), cx);
        }
        let this = cx.entity().downgrade();
        let close: Run = Rc::new(move |window, cx| {
            this.update(cx, |review, cx| review.close(window, cx)).ok();
        });
        open_floating(popup.id(), close, window, cx);
        let lab = self.lab.read(cx);
        let (count, at) = match popup {
            Popup::State => (lab.entry().states.len(), lab.entry().states.iter().position(|state| *state == lab.pick.state).unwrap_or(0)),
            Popup::Width => (6, width_at(self.fit, lab.pick.width)),
            // The chosen appearance, or where Compare pins it, the chosen crew pack.
            Popup::Preview => (PREVIEW_STOPS + 1, match self.pinned {
                None => self.picks[APPEARANCE],
                Some(_) => PREVIEW_CHOICES[APPEARANCE].2.len() + self.picks[CREW],
            }),
        };
        self.focus.items = (0..count).map(|_| cx.focus_handle().tab_stop(true)).collect();
        window.focus(&self.focus.items[at], cx);
        self.open = Some(popup);
        cx.notify();
    }

    pub fn close(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(open) = self.open.take() else { return };
        closed_floating(open.id(), cx);
        let opener = match open {
            Popup::State => &self.focus.state,
            Popup::Width => &self.focus.width,
            Popup::Preview => &self.focus.preview,
        };
        window.focus(opener, cx);
        cx.notify();
    }

    #[cfg(test)]
    pub fn focus_of_state(&self) -> FocusHandle {
        self.focus.state.clone()
    }

    #[cfg(test)]
    pub fn focus_of_width(&self) -> FocusHandle {
        self.focus.width.clone()
    }

    #[cfg(test)]
    pub fn focus_of_preview(&self) -> FocusHandle {
        self.focus.preview.clone()
    }

    #[cfg(test)]
    pub fn focus_of_exit(&self) -> FocusHandle {
        self.focus.exit.clone()
    }

    pub fn toggle_full_canvas(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.full_canvas = !self.full_canvas;
        self.close(window, cx);
        window.focus(if self.full_canvas { &self.focus.exit } else { &self.focus.full_canvas }, cx);
        cx.notify();
    }

    fn set_width(&mut self, fit: bool, width: Option<Width>, cx: &mut Context<Self>) {
        self.fit = fit;
        if let Some(width) = width {
            self.lab.update(cx, |lab, cx| lab.set_width(width, cx));
        }
        cx.notify();
    }

    /// What This preview changes from the app, or that it follows it.
    fn summary(&self, preview: &ThemeSnapshot) -> String {
        if self.pinned.is_some() {
            return format!("Pinned to {}, the reference's theme", preview.appearance.manifest.label);
        }
        let mut parts = Vec::new();
        if self.picks[APPEARANCE] != 0 {
            parts.push(preview.appearance.manifest.label.clone());
        }
        if self.picks[CREW] == 1 {
            parts.push("Expedition Crew".into());
        }
        match self.picks[ART] {
            1 => parts.push("Character art on".into()),
            2 => parts.push("Character art off".into()),
            _ => {}
        }
        match self.picks[ILLUSTRATIONS] {
            1 => parts.push("Appearance's illustrations".into()),
            2 => parts.push("No illustrations".into()),
            _ => {}
        }
        match self.picks[MOTION] {
            1 => parts.push("Reduce Motion on".into()),
            2 => parts.push("Reduce Motion off".into()),
            _ => {}
        }
        if parts.is_empty() { "Follows app".into() } else { parts.join(" · ") }
    }
}

/// Width's menu item for what the frame is now: Fit, each preset, then Reference.
fn width_at(fit: bool, width: Width) -> usize {
    match (fit, width) {
        (true, _) => 0,
        (false, Width::Fixed(points)) => 1 + widths().iter().position(|preset| *preset == points).unwrap_or(0),
        (false, Width::Reference) => 5,
    }
}

/// A run on the review, for a control's press.
fn act(this: &WeakEntity<Review>, run: impl Fn(&mut Review, &mut Window, &mut Context<Review>) + 'static) -> Run {
    let this = this.clone();
    Rc::new(move |window, cx| {
        this.update(cx, |review, cx| run(review, window, cx)).ok();
    })
}

/// A state's words: `custom-height` reads Custom height.
fn state_words(state: &str) -> String {
    let words = state.replace('-', " ");
    let mut chars = words.chars();
    chars.next().map_or(String::new(), |first| first.to_uppercase().chain(chars).collect())
}

/// An entry's row of the component index: its source, then what draws it.
fn index_row(id: &str) -> Option<(&'static str, &'static str)> {
    let lead = format!("| `{id}` |");
    let row = INDEX.lines().find(|line| line.starts_with(&lead))?;
    let cells: Vec<&str> = row.trim_matches('|').split(" | ").map(str::trim).collect();
    Some((cells.get(3)?, cells.get(4)?))
}

/// The source file and symbol a row of the index names: its first code span, and a second where only ", " stands
/// between them.
fn source(text: &str) -> (Option<&str>, Option<&str>) {
    let mut spans = text.split('`');
    let _ = spans.next();
    let path = spans.next();
    let between = spans.next();
    let symbol = spans.next().filter(|_| between == Some(", "));
    (path, symbol)
}

/// The comparator's verdict on `score`, in words and the ink they take. The differing regions are listed either way.
pub fn tolerance(score: f32) -> (&'static str, &'static str) {
    match score >= compare::TOLERANCE {
        true => ("Within tolerance", "on-window"),
        false => ("Outside tolerance", "failure"),
    }
}

fn small(text: impl Into<SharedString>, ink: &str, theme: &ThemeSnapshot) -> gpui::Div {
    theme.text("mono-sm").apply(div()).text_color(theme.color(ink)).child(text.into())
}

/// The canvas's frame: the specimen on the preview's `window`, at `size` or filling what holds it, inside a hairline
/// where `edged`. The frame reports its bounds for Compare and the caption, and asks for a redraw when they change.
fn frame(lab: &DesignLab, size: Option<(f32, f32)>, edged: bool, preview: &ThemeSnapshot, theme: &ThemeSnapshot, review: WeakEntity<Review>) -> gpui::Div {
    let bounds = lab.frame.clone();
    let measure = canvas(move |now, _, cx| {
        if bounds.get() != now {
            bounds.set(now);
            cx.defer(move |cx| {
                review.update(cx, |_, cx| cx.notify()).ok();
            });
        }
    }, |_, _, _, _| {}).absolute().size_full();
    let inner = div().debug_selector(|| "review.frame".into()).relative().overflow_hidden().bg(preview.color("window"))
        .child(measure).child(div().size_full().child(lab.native.clone()));
    let edge = div().flex().when(edged, |edge| edge.border(theme.layout("hairline")).border_color(theme.color("divider")));
    match size {
        Some((width, height)) => edge.flex_none().child(inner.w(px(width)).h(px(height))),
        None => edge.flex_1().min_h_0().child(inner.size_full()),
    }
}

fn simulated(fixture: Option<&str>, theme: &ThemeSnapshot) -> gpui::Div {
    let label = match fixture {
        Some(fixture) => format!("SIMULATED NATIVE · {fixture}"),
        None => "SIMULATED".into(),
    };
    theme.text("mono-sm").apply(div()).flex().items_center().gap(theme.space("1")).text_color(theme.color("coordination"))
        .child(div().flex_none().size(theme.space("1")).rounded_full().bg(theme.color("coordination"))).child(div().min_w_0().truncate().child(label))
}

impl Review {
    fn header(&self, lab: &DesignLab, preview: &ThemeSnapshot, window: &Window, theme: &std::sync::Arc<ThemeSnapshot>, this: &WeakEntity<Review>) -> gpui::Div {
        let entry = lab.entry();
        let family = FAMILIES.iter().find(|family| family.name == entry.family).map_or(entry.family, |family| family.name);
        let (path, symbol) = index_row(entry.id).map_or((None, None), |(text, _)| source(text));
        let reference = lab.reference(preview);
        let verdict = pairing(entry.id, lab.pick.state, &preview.appearance.manifest.id, preview.selection.character_art).map(|pairing| pairing.verdict);
        // After the source, the reference takes a separator of its own, as the symbol does.
        let after = (path.is_some() || symbol.is_some()).then(|| small("·", "ink-secondary", theme));
        // The source is code, so it is mono; the reference and its verdict are words, in sans.
        let words = |text: String, ink: &str| theme.text("caption-md").apply(div()).text_color(theme.color(ink)).child(text);
        let reference = match (reference, verdict) {
            (Some(reference), Some(Verdict::Equivalent)) => Some(format!("{} · Equivalent", reference.id)),
            (Some(reference), _) => Some(format!("{} · Anatomy only", reference.id)),
            (None, _) => None,
        };
        let status = div().flex().items_center().gap(theme.space("2")).min_w_0()
            .children(path.map(|path| small(path, "ink-secondary", theme)))
            .children(symbol.map(|symbol| small(format!("· {symbol}"), "ink-secondary", theme)))
            .children(after)
            .child(match reference {
                Some(reference) => div().flex().items_center().gap(theme.space("1")).child(words("Reference".into(), "ink-muted"))
                    .child(words(reference, "ink-secondary")),
                None => words("No accepted reference".into(), "ink-secondary"),
            });
        let choose = |mode: Mode| act(this, move |review, window, cx| review.set_mode(mode, window, cx));
        let title = labelled(div().id("review.title").child(theme.text("headline-lg").apply(div()).text_color(theme.color("ink-primary")).child(entry.name)),
            Role::Heading, entry.name);
        div().flex().flex_none().items_start().justify_between().gap(theme.space("6")).px(theme.space("8")).pt(theme.space("6")).pb(theme.space("4"))
            .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
            .child(div().flex().flex_col().gap(theme.space("1")).min_w_0()
                .child(small(format!("COMPONENT · {}", family.to_uppercase()), "primary", theme))
                .child(title)
                .child(status))
            .child(div().flex_none().pl(theme.space("3")).child(mode_switch(self.mode, &self.focus.modes, choose, window, theme)))
    }

    fn tools(&self, lab: &DesignLab, preview: &ThemeSnapshot, side_by_side: bool, window: &Window, theme: &std::sync::Arc<ThemeSnapshot>, this: &WeakEntity<Review>) -> Labelled {
        let entry = lab.entry();
        let state = || {
            let open = self.open == Some(Popup::State);
            let press = act(this, |review, window, cx| review.toggle(Popup::State, window, cx));
            let control = popup_button("review.state", ("State", &state_words(lab.pick.state)), &self.focus.state, open, press, window, theme);
            let close = act(this, |review, window, cx| review.close(window, cx));
            let items = entry.states.iter().zip(&self.focus.items).map(|(state, focus)| {
                let (id, state) = (entry.id, *state);
                let run = act(this, move |review, window, cx| {
                    review.lab.update(cx, |lab, cx| lab.show(id, state, window, cx));
                    review.close(window, cx);
                });
                MenuItem { id: format!("review.state.{state}").into(), words: state_words(state).into(), act: Ok((focus.clone(), run)), on: Some(state == lab.pick.state) }
            }).collect();
            div().relative().flex_none().child(control).when(open, |control| {
                control.child(dismiss_layer(close.clone(), window)).child(menu_below(menu("review.state.menu", "State", items, close, window, theme), theme))
            }).into_any_element()
        };
        let width = || {
            let open = self.open == Some(Popup::Width);
            let value = match (self.fit, lab.pick.width) {
                (true, _) => "Fit".to_owned(),
                (false, Width::Fixed(points)) => format!("{points} pt"),
                (false, Width::Reference) => "Reference".to_owned(),
            };
            let press = act(this, |review, window, cx| review.toggle(Popup::Width, window, cx));
            let control = popup_button("review.width", ("Width", &value), &self.focus.width, open, press, window, theme);
            let close = act(this, |review, window, cx| review.close(window, cx));
            let chosen = width_at(self.fit, lab.pick.width);
            let mut options: Vec<WidthItem> = vec![("fit".into(), "Fit".into(), Some((true, None)))];
            options.extend(widths().map(|points| (format!("{points}"), format!("{points} pt"), Some((false, Some(Width::Fixed(points)))))));
            let referenced = lab.reference(preview).is_some();
            options.push(("reference".into(), "Reference".into(), referenced.then_some((false, Some(Width::Reference)))));
            let items = options.into_iter().zip(&self.focus.items).enumerate().map(|(at, ((id, words, set), focus))| {
                let act = match set {
                    Some((fit, width)) => Ok((focus.clone(), act(this, move |review, window, cx| {
                        review.set_width(fit, width, cx);
                        review.close(window, cx);
                    }))),
                    None => Err("No reference for this state and theme".into()),
                };
                MenuItem { id: format!("review.width.{id}").into(), words: words.into(), act, on: Some(at == chosen) }
            }).collect();
            div().relative().flex_none().child(control).when(open, |control| {
                control.child(dismiss_layer(close.clone(), window)).child(menu_below(menu("review.width.menu", "Width", items, close, window, theme), theme))
            }).into_any_element()
        };
        let left = match self.mode {
            Mode::Preview | Mode::Specification => vec![state(), width()],
            Mode::Compare => {
                let side = match side_by_side {
                    true => Ok((self.focus.layout[0].clone(), act(this, |review, _, cx| {
                        review.stacked = false;
                        cx.notify();
                    }))),
                    false => Err("Needs a wider window".into()),
                };
                let stacked = Ok((self.focus.layout[1].clone(), act(this, |review, _, cx| {
                    review.stacked = true;
                    cx.notify();
                })));
                let segments = vec![
                    Segment { id: "review.layout.side".into(), words: "Side by side".into(), act: side },
                    Segment { id: "review.layout.stacked".into(), words: "Stacked".into(), act: stacked },
                ];
                let chosen = if self.stacked || !side_by_side { 1 } else { 0 };
                vec![
                    div().pl(theme.space("3")).child(segmented("review.layout", "Layout", segments, Some(chosen), window, theme)).into_any_element(),
                    separator(theme).into_any_element(),
                    state(),
                ]
            }
            Mode::States => Vec::new(),
        };
        let right = vec![self.this_preview(preview, window, theme, this), {
            let press = act(this, |review, window, cx| review.toggle_full_canvas(window, cx));
            full_canvas_button(&self.focus.full_canvas, press, window, theme).into_any_element()
        }];
        toolbar(left, right, theme)
    }

    fn this_preview(&self, preview: &ThemeSnapshot, window: &Window, theme: &std::sync::Arc<ThemeSnapshot>, this: &WeakEntity<Review>) -> AnyElement {
        let open = self.open == Some(Popup::Preview);
        let press = act(this, |review, window, cx| review.toggle(Popup::Preview, window, cx));
        let control = this_preview_button(&self.summary(preview), &self.focus.preview, open, press, window, theme);
        let close = act(this, |review, window, cx| review.close(window, cx));
        let panel = open.then(|| {
            let mut chosen = self.picks.map(Some);
            if let Some(pinned) = self.pinned {
                chosen[APPEARANCE] = Some(if pinned == MIDNIGHT { 1 } else { 2 });
            }
            let (appearance, assets, motion) = preview_choices(chosen, self.pinned.is_some(), &self.focus.items[..PREVIEW_STOPS], |which, at| {
                act(this, move |review, window, cx| review.choose(which, at, window, cx))
            });
            let clear = if self.picks == [0; 5] {
                Err("Nothing here differs from the app.".into())
            } else {
                Ok((self.focus.items[PREVIEW_STOPS].clone(), act(this, |review, window, cx| review.clear(window, cx))))
            };
            let app = theme.appearance.manifest.label.clone();
            let pinned = self.pinned.map(|_| "Compare shows the reference's theme.".into());
            // Flush under the toolbar, past its hairline.
            menu_under(preview_panel(PreviewPanel { app: app.into(), appearance, pinned, assets, motion, clear }, close.clone(), window, theme),
                theme.layout("hairline"), theme)
        });
        // Tab past either end of the popover closes it. The popover is deferred, so its stops come last in the window's
        // order: leaving goes back to the button, and Tab then on to the stop after it. The button sits in a column as
        // tall as the toolbar, so the popover opens from the toolbar's edge.
        let leave = this.clone();
        div().relative().h_full().flex().items_center().min_w_0().child(control)
            .when_some(panel, |control, panel| control.child(dismiss_layer(close, window)).child(panel)
                .on_key_down(move |event: &KeyDownEvent, window, cx| {
                    let keystroke = &event.keystroke;
                    let modifiers = &keystroke.modifiers;
                    if keystroke.key != "tab" || modifiers.control || modifiers.alt || modifiers.platform {
                        return;
                    }
                    match modifiers.shift {
                        true => window.focus_prev(cx),
                        false => window.focus_next(cx),
                    }
                    cx.stop_propagation();
                    leave.update(cx, |review, cx| {
                        if review.focus.items.iter().any(|item| item.is_focused(window)) {
                            return;
                        }
                        review.close(window, cx);
                        if !modifiers.shift {
                            window.focus_next(cx);
                        }
                    }).ok();
                }))
            .into_any_element()
    }

    fn canvas(&self, lab: &DesignLab, preview: &ThemeSnapshot, side_by_side: bool, window: &Window, theme: &std::sync::Arc<ThemeSnapshot>, this: &WeakEntity<Review>) -> AnyElement {
        let stage = self.stage.clone();
        let review = this.clone();
        let measure = canvas(move |now, _, cx| {
            if stage.get() != now {
                stage.set(now);
                cx.defer(move |cx| {
                    review.update(cx, |_, cx| cx.notify()).ok();
                });
            }
        }, |_, _, _, _| {}).absolute().size_full();
        let base = div().id("review.canvas").debug_selector(|| "review.canvas".into()).relative().flex_1().min_h_0().flex().flex_col().child(measure);
        let pad = |base: gpui::Stateful<gpui::Div>| base.gap(theme.space("2")).p(theme.space("8"));
        match self.mode {
            Mode::Preview => {
                // Fit hugs a specimen that reports its content, padded as its mount pads it, and centres it; one that
                // fills its frame fills the stage. The caption gives the specimen's own size where it has one.
                let size = match self.fit {
                    true => lab.fitted(),
                    false => Some(lab.frame_size(preview)),
                };
                let (width, height) = lab.content_size().or(size).unwrap_or_else(|| {
                    let bounds = lab.frame.get();
                    (f32::from(bounds.size.width).round(), f32::from(bounds.size.height).round())
                });
                let shown = div().flex().flex_col().gap(theme.space("2"))
                    .child(simulated(None, theme))
                    .child(frame(lab, size, true, preview, theme, this.clone()))
                    .child(small(format!("{width} × {height} pt"), "ink-muted", theme));
                match size {
                    Some(_) => pad(base.overflow_scroll()).child(shown.flex_none().m_auto()).into_any_element(),
                    None => pad(base).child(shown.flex_1().min_h_0()).into_any_element(),
                }
            }
            Mode::Compare => self.compare(lab, preview, side_by_side, base, window, theme, this),
            Mode::States => {
                let tiles = self.tiles.iter().flat_map(|(_, tiles)| tiles.iter()).map(|(state, view)| {
                    div().flex().flex_col().gap(theme.space("2")).debug_selector({
                        let state = *state;
                        move || format!("review.tile.{state}")
                    })
                        .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-secondary")).child(state_words(state)))
                        .child(div().flex().border(theme.layout("hairline")).border_color(theme.color("divider"))
                            .child(div().w(px(TILE.0)).h(px(TILE.1)).overflow_hidden().bg(preview.color("window")).child(view.clone())))
                });
                pad(base).overflow_scroll().child(simulated(None, theme)).child(div().flex().flex_wrap().gap(theme.space("6")).children(tiles)).into_any_element()
            }
            Mode::Specification => {
                let size = (!self.fit).then(|| lab.frame_size(preview));
                let (width, height) = size.unwrap_or_else(|| {
                    let bounds = lab.frame.get();
                    (f32::from(bounds.size.width).round(), f32::from(bounds.size.height).round())
                });
                let rule = || div().flex_1().h(theme.layout("hairline")).bg(theme.color("ink-muted"));
                let across = div().flex().items_center().gap(theme.space("2")).ml(theme.space("12"))
                    .child(rule()).child(small(format!("{width} pt"), "ink-secondary", theme)).child(rule());
                let down = div().flex_none().w(theme.space("12")).flex().items_center().justify_center()
                    .child(small(format!("{height} pt"), "ink-secondary", theme));
                let measured = div().flex().flex_col().gap(theme.space("2")).min_w_0().when(self.fit, |measured| measured.flex_1())
                    .child(across.when(!self.fit, |across| across.w(px(width) + theme.space("12"))))
                    .child(div().flex().when(self.fit, |row| row.flex_1().min_h_0()).child(down).child(frame(lab, size, true, preview, theme, this.clone())));
                let entry = lab.entry();
                let (text, drawn) = index_row(entry.id).unwrap_or(("", ""));
                let inset = entry.inset.map_or("None".to_owned(), |name| format!("{name} · {} pt", f32::from(theme.layout(name))));
                let section = |name: &'static str| small(name, "ink-muted", theme).mt(theme.space("2"));
                let line = |words: String| theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(words);
                let panel = div().id("review.specification").flex_none().w(theme.layout("inspector_width")).overflow_y_scroll().flex().flex_col().gap(theme.space("2"))
                    .pl(theme.space("6")).border_l(theme.layout("hairline")).border_color(theme.color("divider"))
                    .child(section("MEASURE"))
                    .child(line(format!("Frame {width} × {height} pt")))
                    .child(line(format!("Inset {inset}")))
                    .child(section("SPECIMENS"))
                    .children(entry.specimens.iter().map(|specimen| small(*specimen, "ink-secondary", theme)))
                    .child(section("INDEX"))
                    .child(line(text.replace('`', "")))
                    .child(section("DRAWN BY"))
                    .child(line(drawn.replace('`', "")));
                pad(base).child(div().flex().flex_1().min_h_0().gap(theme.space("6")).child(div().flex().flex_col().flex_1().min_w_0().gap(theme.space("2"))
                    .child(simulated(None, theme)).child(measured)).child(panel)).into_any_element()
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn compare(&self, lab: &DesignLab, preview: &ThemeSnapshot, side_by_side: bool, base: gpui::Stateful<gpui::Div>, window: &Window,
        theme: &std::sync::Arc<ThemeSnapshot>, this: &WeakEntity<Review>) -> AnyElement {
        let entry = lab.entry();
        let found = pairing(entry.id, lab.pick.state, &preview.appearance.manifest.id, preview.selection.character_art);
        let reference = lab.reference(preview).filter(|_| found.is_some_and(|pairing| pairing.verdict != Verdict::None));
        let base = base.bg(preview.color("window"));
        let Some(reference) = reference else {
            let why = found.map_or("No accepted reference for this component.", |pairing| pairing.why.as_str());
            let notice = div().debug_selector(|| "review.no-reference".into()).flex().flex_col().gap(theme.space("1")).p(theme.space("4"))
                .rounded(theme.length("radius-sm")).border(theme.layout("hairline")).border_color(theme.color("divider")).bg(theme.color("elevated"))
                .child(theme.text("label-md").apply(div()).text_color(theme.color("on-elevated")).child("No accepted reference"))
                .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(why.to_owned()));
            return base.overflow_scroll().gap(theme.space("2")).p(theme.space("8")).child(div().flex().child(notice)).child(simulated(None, preview))
                .child(frame(lab, Some(lab.frame_size(preview)), true, preview, preview, this.clone())).into_any_element();
        };
        // The pairing names where its fixture is kept; the caption gives the fixture's own name.
        let fixture = found.and_then(|pairing| pairing.fixture.as_deref()).and_then(|fixture| fixture.rsplit(['#', ':']).next());
        let native_head = match fixture {
            Some(fixture) => format!("fixture {fixture} · {}", preview.appearance.manifest.label),
            None => preview.appearance.manifest.label.to_string(),
        };
        // The pair sits on the preview's window, so its captions and wells take the preview's ink. Each side is a head,
        // the picture in a dashed well and the picture's size under it. Side by side, each takes half the canvas, or its
        // well's width where that is more. The head takes no width of its own: it runs as wide as its side and is cut
        // short there, so a long source never pushes the pair off the canvas.
        let stacked = self.stacked || !side_by_side;
        let well = |picture: AnyElement| div().flex().flex_none().p(theme.space("1")).border(theme.layout("hairline")).border_dashed()
            .border_color(preview.color("divider")).child(picture);
        let side = |head: gpui::Div, picture: AnyElement, foot: String| div().flex().flex_col().items_start().gap(theme.space("2"))
            .child(div().w(px(0.)).min_w(relative(1.)).truncate().child(head)).child(well(picture)).child(small(foot, "ink-muted", preview));
        let crop = &reference.crop;
        let reference_side = side(small(format!("REFERENCE · {} · crop {}, {}", reference.specimen, crop.x, crop.y), "ink-secondary", preview),
            match lab.images.get(reference.id.as_str()) {
                Some(image) => img(ImageSource::Image(image.clone())).debug_selector(|| "review.reference".into()).w(px(crop.width)).h(px(crop.height))
                    .into_any_element(),
                None => div().w(px(crop.width)).h(px(crop.height)).into_any_element(),
            },
            format!("{} × {} pt · captured at {}×", crop.width, crop.height, reference.device_scale));
        let (width, height) = lab.content_size().unwrap_or_else(|| lab.frame_size(preview));
        let native_side = side(simulated(Some(&native_head), preview), frame(lab, Some(lab.frame_size(preview)), false, preview, theme, this.clone())
            .into_any_element(), format!("{} × {} pt", width.round(), height.round()));
        let fill = |side: gpui::Div| if stacked { side.w_full() } else { side.flex_1() };
        let pair = div().w_full().flex().items_start().gap(theme.space("8")).when(stacked, |pair| pair.flex_col())
            .child(fill(reference_side)).child(fill(native_side));
        // Labelled by what it is, so its numbers read as a measurement rather than an approval. Docked at the canvas's
        // foot, under the pair however far the pair scrolls.
        let bar = div().debug_selector(|| "review.comparator".into()).flex().flex_none().items_center().gap(theme.space("4"))
            .px(theme.space("8")).py(theme.space("3")).bg(theme.color("window")).border_t(theme.layout("hairline")).border_color(theme.color("divider"))
            .child(small("COMPARATOR", "ink-secondary", theme));
        // Wraps rather than running past the bar's end.
        let line = |words: String, ink: &str| theme.text("body-sm").apply(div()).min_w_0().text_color(theme.color(ink)).child(words);
        let (bar, diff) = match (found.map(|pairing| pairing.verdict), &lab.comparing) {
            (Some(Verdict::Equivalent), Some(Comparing::Scored { score, diff, .. })) => {
                let shows = if self.differences { "Hide differences" } else { "Show differences" };
                let toggle = button("review.differences", shows, &self.focus.differences,
                    Look::Quiet, window, theme).on_click({
                    let this = this.clone();
                    move |_, _, cx| {
                        this.update(cx, |review, cx| {
                            review.differences = !review.differences;
                            cx.notify();
                        }).ok();
                    }
                });
                let count = |n: usize, one: &str, many: &str| format!("{n} {}", if n == 1 { one } else { many });
                let words = format!("{:.1}% match outside text · {} masked · {}", score.score,
                    count(score.text.boxes, "text box", "text boxes"), count(score.regions.len(), "region differs", "regions differ"));
                let (verdict, ink) = tolerance(score.score);
                let verdict = theme.text("label-md").apply(div()).debug_selector(|| "review.tolerance".into()).text_color(theme.color(ink)).child(verdict);
                (bar.child(line(words, "ink-secondary")).child(verdict).child(div().flex_1()).child(labelled(toggle, Role::Button, shows)),
                    self.differences.then(|| diff.clone()))
            }
            (Some(Verdict::Equivalent), Some(Comparing::Failed(why))) => (bar.child(line(why.to_string(), "failure")), None),
            (Some(Verdict::Equivalent), _) => (bar.child(line("Comparing…".into(), "ink-secondary")), None),
            (_, _) => {
                let why = found.map_or("", |pairing| pairing.why.as_str());
                (bar.child(line(format!("Anatomy only, not scored. {why}"), "ink-secondary")), None)
            }
        };
        let differences = diff.map(|diff| side(small("DIFFERENCES", "ink-secondary", preview),
            img(ImageSource::Image(diff)).debug_selector(|| "review.diff".into()).w(px(crop.width)).h(px(crop.height)).into_any_element(),
            format!("{} × {} pt", crop.width, crop.height)).w_full());
        // Auto margins centre the pair where it fits and let it scroll from its top-left where it doesn't. It is at least
        // as wide as the canvas, so each side has its half; wells wider than that widen it, and the canvas scrolls.
        let stage = div().id("review.stage").flex_1().min_h_0().flex().flex_col().overflow_scroll().p(theme.space("8"))
            .child(div().m_auto().min_w(relative(1.)).flex().flex_col().items_center().gap(theme.space("8")).child(pair).children(differences));
        base.child(stage).child(bar).into_any_element()
    }
}

impl Render for Review {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let this = cx.entity().downgrade();
        // The reference's crop is read once, before the lab is borrowed for drawing.
        if self.mode == Mode::Compare {
            self.lab.update(cx, |lab, cx| {
                let preview = lab.theme(cx);
                if let Some(reference) = lab.reference(&preview) {
                    lab.image(reference);
                }
            });
        }
        let lab = self.lab.read(cx);
        let preview = lab.theme(cx);
        // Side by side wants the reference and the frame beside each other inside the canvas's padding.
        let side_by_side = lab.reference(&preview).is_none_or(|reference| {
            let (width, _) = lab.frame_size(&preview);
            reference.crop.width + width + f32::from(theme.space("8")) * 3. <= f32::from(self.stage.get().size.width)
        });
        let canvas = self.canvas(lab, &preview, side_by_side, window, &theme, &this);
        let root = div().id("review").size_full().relative().flex().flex_col().bg(theme.color("window"))
            .on_key_down(cx.listener(|review, event: &KeyDownEvent, window, cx| {
                if review.full_canvas && event.keystroke.key == "escape" {
                    review.toggle_full_canvas(window, cx);
                    cx.stop_propagation();
                }
            }));
        if self.full_canvas {
            let press = act(&this, |review, window, cx| review.toggle_full_canvas(window, cx));
            let words = div().flex().items_center().gap(theme.space("2")).child("Exit full canvas").child(keycap("Esc", "ink-secondary", "divider", &theme));
            let exit = button("review.exit", words, &self.focus.exit, Look::Quiet, window, &theme).debug_selector(|| "review.exit".into())
                .aria_keyshortcuts("Escape").on_click(move |_, window, cx| press(window, cx));
            let exit = div().absolute().top(theme.space("4")).right(theme.space("4")).child(labelled(exit, Role::Button, "Exit full canvas"));
            return labelled(root.child(canvas).child(exit), Role::Main, "Design Lab");
        }
        let header = self.header(lab, &preview, window, &theme, &this);
        let tools = self.tools(lab, &preview, side_by_side, window, &theme, &this);
        labelled(root.child(header).child(tools).child(canvas), Role::Main, "Design Lab")
    }
}
