//! The shared states a block shows in place of its content: unavailable, disabled, offline, repair, loading and
//! error. The host draws them, the same for every kind, in the block's own content slot, with the chips, copy and
//! buttons of study A2; a kind's fixtures only name them.
//! Also the host's small controls they and the block wrapper share: a status chip, a button, an icon button, the
//! tooltip, the menu and the focus ring.

use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use gpui::{
    anchored, deferred, div, ease_in_out, point, prelude::*, px, relative, Anchor, AnchoredPositionMode, Animation, AnimationExt,
    AnyElement, App, Context, Div, ElementId, FocusHandle, Global, KeyDownEvent, MouseButton, Pixels, Role, SharedString, Stateful,
    Toggled, Window,
};
use serde::Deserialize;

use crate::glyphs::{glyph, Glyph, SIDE};
use crate::labels::{labelled, labelled_disabled, Labelled};
use crate::theme::{registry::registry, ThemeSnapshot};

/// A shared state a kind's fixtures can ask for.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Unavailable,
    /// The plugin turned off for the project, as study A2 draws it.
    Disabled,
    Offline,
    Repair,
    Loading,
    Error,
}

pub const OUTCOMES: [Outcome; 6] =
    [Outcome::Unavailable, Outcome::Disabled, Outcome::Offline, Outcome::Repair, Outcome::Loading, Outcome::Error];

/// The cause an error fixture names, study A2's.
pub const FIXTURE_CAUSE: &str = "Worker exited (timeout 30s)";

/// Why a block's plugin cannot draw it.
#[derive(Clone, Debug, PartialEq)]
pub enum Why {
    Disabled,
    Failed(String),
    /// No installed plugin registers the kind. A fixture's unavailable outcome stands for this too.
    Missing,
}

/// The shared state drawn for one block.
#[derive(Clone, Debug, PartialEq)]
pub enum State {
    Unavailable(Why),
    Offline,
    Repair,
    Loading,
    /// The error's cause, in words.
    Error(String),
}

impl From<Outcome> for State {
    fn from(outcome: Outcome) -> Self {
        match outcome {
            Outcome::Unavailable => State::Unavailable(Why::Missing),
            Outcome::Disabled => State::Unavailable(Why::Disabled),
            Outcome::Offline => State::Offline,
            Outcome::Repair => State::Repair,
            Outcome::Loading => State::Loading,
            Outcome::Error => State::Error(FIXTURE_CAUSE.into()),
        }
    }
}

/// What a state's button does when pressed.
pub type Run = Rc<dyn Fn(&mut Window, &mut App)>;

/// How a host button looks, as study A2 draws them: filled only for the action that turns a plugin on or grants it
/// access, accent for a recovery, quiet for the rest, and recessed for one the state cannot use. An open one, such as
/// Inspect while its inspector shows, holds the selection fill. A toggle that is on, such as Customize blocks while
/// the bar customises, reads in `primary` on `primary-tint`, edged in `primary`. A disabled one, of any kind, takes
/// the disabled roles.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Look {
    Filled,
    Accent,
    Quiet,
    Recessed,
    Open,
    On,
    Disabled,
}

impl State {
    /// The chip's words, their ink role and the ground role under them. A failure reads in failure ink on the subtle
    /// `failure-surface` tint; every other state is quiet on the `window` tint. Both failures offer Retry, so neither
    /// is drawn stronger than the other.
    pub fn chip(&self) -> (&'static str, &'static str, &'static str) {
        match self {
            State::Unavailable(Why::Disabled) => ("Disabled", "ink-secondary", "window"),
            State::Unavailable(Why::Failed(_)) => ("Failed", "failure", "failure-surface"),
            State::Unavailable(Why::Missing) => ("Missing", "attention", "window"),
            State::Offline => ("Offline", "attention", "window"),
            State::Repair => ("Needs repair", "attention", "window"),
            State::Loading => ("Loading", "primary", "window"),
            State::Error(_) => ("Error", "failure", "failure-surface"),
        }
    }

    /// The headline, which is also the state's accessible name, and the line under it. `plugin` names the plugin,
    /// or the kind where no plugin registers it.
    pub fn words(&self, plugin: &str) -> (String, String) {
        let kept = "Placement, size and configuration are kept.";
        match self {
            State::Unavailable(Why::Disabled) => (format!("{plugin} is turned off for this project"), kept.into()),
            State::Unavailable(Why::Failed(why)) => (format!("{plugin} failed"), format!("{why}. {kept}")),
            State::Unavailable(Why::Missing) => (format!("No installed plugin draws {plugin}"), kept.into()),
            State::Offline => ("Provider unreachable".into(), "The cached result stays readable.".into()),
            State::Repair => (format!("{plugin} needs repair"), "Its API version no longer matches the host's.".into()),
            State::Loading => (format!("Loading {plugin}"), String::new()),
            State::Error(cause) => (cause.clone(), "The previous snapshot is intact.".into()),
        }
    }

    /// The button that brings the plugin back, where the state has one, and its look.
    pub fn recover(&self) -> Option<(&'static str, Look)> {
        match self {
            State::Unavailable(Why::Disabled) => Some(("Enable plugin", Look::Filled)),
            State::Unavailable(Why::Failed(_)) | State::Error(_) => Some(("Retry", Look::Accent)),
            State::Repair => Some(("Repair and reconnect", Look::Accent)),
            State::Unavailable(Why::Missing) | State::Offline | State::Loading => None,
        }
    }

    /// The button that reads what the block saved, where the state has one. It opens the block's inspector.
    pub fn read(&self) -> Option<&'static str> {
        match self {
            State::Offline => Some("View cached"),
            State::Unavailable(Why::Disabled | Why::Failed(_)) => Some("Saved receipt"),
            State::Unavailable(Why::Missing) => Some("Read saved summary"),
            State::Repair | State::Loading | State::Error(_) => None,
        }
    }

    /// A button study A2 draws for the state that it cannot use yet, recessed, and why.
    pub fn unusable(&self) -> Option<(&'static str, &'static str)> {
        match self {
            State::Offline => Some(("Sync", "Unavailable while the provider is unreachable.")),
            State::Error(_) => Some(("View log", "Unavailable: the host keeps no worker log yet.")),
            _ => None,
        }
    }
}

/// The state's chip, for the block's header: quiet, its words in the state's ink on the state's tint.
pub fn state_chip(state: &State, theme: &ThemeSnapshot) -> Div {
    let (words, ink, ground) = state.chip();
    theme.text("caption-md").apply(div()).flex_none().px(theme.space("2")).rounded(theme.length("radius-xs"))
        .bg(theme.color(ground)).text_color(theme.color(ink))
        .child(words)
}

/// The ink role the registry pairs with the background role `tone`: `disabled-ink` on `disabled-surface`, otherwise
/// the role's `on-` pair.
pub fn ink_on(tone: &str) -> String {
    match tone {
        "disabled-surface" => "disabled-ink".into(),
        _ => format!("on-{tone}"),
    }
}

/// A status chip: `words` on the `tone` role, in its ink pair.
pub fn chip(words: impl Into<SharedString>, tone: &str, theme: &ThemeSnapshot) -> Div {
    theme.text("caption-md").apply(div()).flex_none().px(theme.space("2")).rounded(theme.length("radius-xs"))
        .bg(theme.color(tone)).text_color(theme.color(&ink_on(tone)))
        .child(words.into())
}

/// The state's body, drawn in the content slot. `saved` is the block's saved evidence summary, shown wherever the
/// content itself is not; `recover` and `read` are the focus handle and behaviour of the state's buttons.
#[allow(clippy::too_many_arguments)]
pub fn state_body(
    id: SharedString,
    state: &State,
    plugin: &str,
    saved: Option<SharedString>,
    recover: Option<(&FocusHandle, Run)>,
    read: Option<(&FocusHandle, Run)>,
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
) -> impl IntoElement {
    let (headline, detail) = state.words(plugin);
    let body = div().id(id.clone()).size_full().flex().flex_col().gap(theme.space("2"));
    if *state == State::Loading {
        // Study A1's skeleton: two lines of text, then a block.
        let bar = |height: &str, width: f32, role: &str| div().flex_none().h(theme.space(height)).w(gpui::relative(width))
            .rounded(theme.length("radius-xs")).bg(theme.color(role));
        let skeleton = body.child(bar("3", 0.75, "elevated")).child(bar("3", 0.5, "elevated")).child(bar("8", 1., "sidebar"));
        return labelled(skeleton, Role::ProgressIndicator, headline);
    }
    let pressable = |part: &str, words: &'static str, look: Look, (focus, run): (&FocusHandle, Run)| {
        let pressed = button(SharedString::from(format!("{id}.{part}")), words, focus, look, window, theme)
            .on_click(move |_, window, cx| run(window, cx));
        labelled(pressed, Role::Button, words)
    };
    let recover = recover.zip(state.recover()).map(|(action, (words, look))| pressable("action", words, look, action));
    let read = read.zip(state.read()).map(|(action, words)| pressable("read", words, Look::Quiet, action));
    let unusable = state.unusable().map(|(words, why)| unusable_button(SharedString::from(format!("{id}.unusable")), words, why, theme));
    let buttons = (recover.is_some() || read.is_some() || unusable.is_some()).then(|| {
        div().flex().flex_wrap().gap(theme.space("2")).pt(theme.space("1")).children(recover).children(read).children(unusable)
    });
    labelled(
        body
            .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(headline.clone()))
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(detail))
            .children(saved.map(|saved| theme.text("caption-md").apply(div()).text_color(theme.color("ink-muted"))
                .child(format!("Saved evidence: {saved}"))))
            .children(buttons),
        Role::Status,
        headline,
    )
}

/// A button the host draws in `look`, with its focus ring when focused. `words` are its words, or an element that
/// draws them, such as `widest_of`.
pub fn button(
    id: impl Into<gpui::ElementId>,
    words: impl IntoElement,
    focus: &FocusHandle,
    look: Look,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Stateful<Div> {
    let pressable = theme.text("label-md").apply(div().id(id.into())).track_focus(focus).tab_stop(true);
    self::look(pressable, look, theme)
        .child(words)
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), theme)))
}

/// `words`, held as wide as the widest of `all`, so a button whose words change doesn't move what's beside it.
pub fn widest_of(words: impl Into<SharedString>, all: &[SharedString]) -> Div {
    let words = words.into();
    let others = all.iter().filter(|other| **other != words).map(|other| div().h_0().overflow_hidden().child(other.clone()));
    div().flex().flex_col().child(words.clone()).children(others)
}

/// The keys a control answers to, such as ⌘K or ⌘↵, drawn as a keycap: `mono-sm` in a hairline box, its words in
/// `ink` and its edge in `edge`, the roles of what it sits on. Below `keycaps_hidden_below` the caller leaves it out.
pub fn keycap(keys: impl Into<SharedString>, ink: &str, edge: &str, theme: &ThemeSnapshot) -> Div {
    theme.text("mono-sm").apply(div()).flex_none().px(theme.space("1")).rounded(theme.length("radius-xs"))
        .border(theme.layout("hairline")).border_color(theme.color(edge)).text_color(theme.color(ink)).child(keys.into())
}

/// A button that cannot be used here, drawn recessed as A2 draws one, with `why` as its description and in the shared
/// tooltip. It has no tab stop: there is nothing it can do.
pub fn unusable_button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    why: impl Into<SharedString>,
    theme: &Arc<ThemeSnapshot>,
) -> Labelled {
    let words = words.into();
    let recessed = look(theme.text("label-md").apply(div().id(id.into())), Look::Recessed, theme).child(words.clone());
    inert(recessed, Role::Button, words, why, theme)
}

/// A button whose kind is off for now, such as the scope's disabled Accent button: the `disabled-surface` fill and
/// `disabled-ink` in place of its kind's colours, with `why` as its description and in the shared tooltip, and no tab
/// stop.
pub fn disabled_button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    why: impl Into<SharedString>,
    theme: &Arc<ThemeSnapshot>,
) -> Labelled {
    let words = words.into();
    let disabled = look(theme.text("label-md").apply(div().id(id.into())), Look::Disabled, theme).child(words.clone());
    inert(disabled, Role::Button, words, why, theme)
}

/// A control the person can't use here: marked disabled on its accessibility node, with `why` as its description and
/// in the shared tooltip on hover. It takes no tab stop, so the pointer and assistive technology are how its reason
/// is read.
pub fn inert(element: Stateful<Div>, role: Role, name: impl Into<SharedString>, why: impl Into<SharedString>, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let why = why.into();
    labelled_disabled(with_tip(element.aria_description(why.clone()), why, theme), role, name)
}

/// A square button drawn in `look` that shows `glyph` in place of words, such as ☰. Its accessible name is the
/// caller's, as `labelled` gives it.
pub fn icon_button(id: impl Into<gpui::ElementId>, shows: Glyph, focus: &FocusHandle, look: Look, window: &Window, theme: &ThemeSnapshot) -> Stateful<Div> {
    let side = theme.layout("control_height_compact");
    let (_, ink, _, _) = roles(look);
    self::look(div().id(id.into()).track_focus(focus).tab_stop(true), look, theme).w(side).px_0().justify_center()
        .child(glyph(shows, theme.color(ink)))
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), theme)))
}

/// The shared tooltip's view, which gpui shows on hover after its delay.
pub struct Tip {
    words: SharedString,
    /// The snapshot its control was drawn with, so it matches the control's scope.
    theme: Arc<ThemeSnapshot>,
}

impl Render for Tip {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        tip(self.words.clone(), &self.theme, self.theme.reduce_motion(cx))
    }
}

/// Gives `element` the shared tooltip, `words`, shown when the pointer rests on it for gpui's delay, drawn with
/// `theme` as the element is.
pub fn with_tip(element: Stateful<Div>, words: impl Into<SharedString>, theme: &Arc<ThemeSnapshot>) -> Stateful<Div> {
    let (words, theme) = (words.into(), theme.clone());
    element.tooltip(move |_, cx| cx.new(|_| Tip { words: words.clone(), theme: theme.clone() }).into())
}

/// The shared tooltip as a focused control shows it: under the control, over whatever is drawn after it, and kept
/// inside the window.
pub fn focus_tip(words: impl Into<SharedString>, theme: &ThemeSnapshot, reduce_motion: bool) -> impl IntoElement {
    div().absolute().top(relative(1.)).left_0().pt(theme.space("1"))
        .child(deferred(anchored().snap_to_window_with_margin(theme.space("2")).child(tip(words.into(), theme, reduce_motion))).with_priority(2))
}

/// The shared tooltip, ledger v21: `words` in `on-elevated` on the flat `elevated` fill with a 1pt `divider` edge and no
/// shadow, wrapping at the widest sidebar. It comes in at the popover's pace; under Reduce Motion it is simply there.
pub fn tip(words: SharedString, theme: &ThemeSnapshot, reduce_motion: bool) -> AnyElement {
    let body = theme.text("caption-md").apply(div().id("tooltip")).debug_selector(|| "tooltip".into())
        .max_w(theme.layout("sidebar_max_width")).px(theme.space("2")).py(theme.space("1")).rounded(theme.length("radius-xs"))
        .bg(theme.color("elevated")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .text_color(theme.color("on-elevated")).child(words.clone());
    let body = labelled(body, Role::Tooltip, words);
    if reduce_motion {
        return body.into_any_element();
    }
    div().child(body).with_animation("tooltip-enter", Animation::new(popover()).with_easing(ease_in_out), |tip, delta| tip.opacity(delta))
        .into_any_element()
}

/// The registry's popover transition.
fn popover() -> Duration {
    let motion = &registry().host.motion;
    Duration::from_millis(motion.transitions.get("popover").and_then(|step| motion.durations_ms.get(step)).copied().unwrap_or(0))
}

/// A clear layer across the window, under a menu, that closes the menu on a press anywhere outside it. Nothing under
/// it dims: it is not a scrim.
pub fn dismiss_layer(close: Run, window: &Window) -> impl IntoElement {
    let viewport = window.viewport_size();
    deferred(anchored().position_mode(AnchoredPositionMode::Window).position(point(px(0.), px(0.))).child(
        div().id("dismiss-layer").debug_selector(|| "dismiss-layer".into()).occlude().w(viewport.width).h(viewport.height)
            .on_mouse_down(MouseButton::Left, move |_, window, cx| {
                close(window, cx);
                cx.stop_propagation();
            }),
    )).with_priority(1)
}

/// The one menu or popover open in the app, by its id, and what closes it.
#[derive(Default)]
struct Floating(Option<(SharedString, Run)>);

impl Global for Floating {}

/// Opens the menu or popover `id`: only one floats at a time, so whichever other one is open closes first, and
/// `close` is kept to close this one when the next opens. The caller then shows it and moves focus into it.
pub fn open_floating(id: impl Into<SharedString>, close: Run, window: &mut Window, cx: &mut App) {
    let id = id.into();
    let prior = cx.default_global::<Floating>().0.replace((id.clone(), close));
    if let Some((_, close)) = prior.filter(|(open, _)| *open != id) {
        close(window, cx);
    }
}

/// Forgets the menu or popover `id` as it closes.
pub fn closed_floating(id: &str, cx: &mut App) {
    let floating = cx.default_global::<Floating>();
    if floating.0.as_ref().is_some_and(|(open, _)| open == id) {
        floating.0 = None;
    }
}

/// One item of the shared menu.
pub struct MenuItem {
    pub id: SharedString,
    pub words: SharedString,
    /// Its tab stop and what a press does, or why the item can't be used here.
    pub act: Result<(FocusHandle, Run), SharedString>,
    /// A toggle's state, with a check drawn before its words while on. None for an item that isn't a toggle.
    pub on: Option<bool>,
}

/// The shared menu, ledger v21: its items in a column on the flat `elevated` fill with a 1pt `divider` edge and no
/// shadow. Up and Down Arrow move between the items that can be used and Escape runs `close`. The caller places it,
/// with `menu_below` or its own anchor, opens it with `open_floating`, and moves focus to its first usable item.
pub fn menu(id: impl Into<ElementId>, name: impl Into<SharedString>, items: Vec<MenuItem>, close: Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let usable: Vec<FocusHandle> = items.iter().filter_map(|item| item.act.as_ref().ok()).map(|(focus, _)| focus.clone()).collect();
    let checks = items.iter().any(|item| item.on.is_some());
    let rows: Vec<Labelled> = items.into_iter().map(|item| menu_item(item, checks, window, theme)).collect();
    let list = div().id(id.into()).debug_selector(|| "menu".into()).flex().flex_col().min_w(theme.layout("sidebar_min_width"))
        .p(theme.space("1")).rounded(theme.length("radius-sm")).bg(theme.color("elevated"))
        .border(theme.layout("hairline")).border_color(theme.color("divider"))
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            let by: isize = match event.keystroke.key.as_str() {
                "up" => -1,
                "down" => 1,
                "escape" => {
                    close(window, cx);
                    cx.stop_propagation();
                    return;
                }
                _ => return,
            };
            step_focus(&usable, by, window, cx);
            cx.stop_propagation();
        })
        .children(rows);
    labelled(list, Role::Menu, name)
}

/// `menu` under the control it opens from, its right edge on the control's, over everything else.
pub fn menu_below(menu: Labelled, theme: &ThemeSnapshot) -> impl IntoElement {
    menu_under(menu, theme.space("1"), theme)
}

/// `menu_below`, `gap` below the bottom of what holds it.
pub fn menu_under(menu: Labelled, gap: Pixels, theme: &ThemeSnapshot) -> impl IntoElement {
    div().absolute().top(relative(1.)).right_0().pt(gap)
        .child(deferred(anchored().anchor(Anchor::TopRight).snap_to_window_with_margin(theme.space("2")).child(menu)).with_priority(2))
}

/// A menu item: a toggle's check column where the menu has toggles, then its words. One that can't be used here is
/// inert, in `disabled-ink`, with its reason.
fn menu_item(item: MenuItem, checks: bool, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let MenuItem { id, words, act, on } = item;
    let role = if on.is_some() { Role::MenuItemCheckBox } else { Role::MenuItem };
    let check = checks.then(|| div().flex_none().size(px(SIDE)).children(on.filter(|on| *on).map(|_| glyph(Glyph::Done, theme.color("primary")))));
    let row = theme.text("label-md").apply(div().id(id)).relative().flex().items_center().gap(theme.space("2"))
        .h(theme.layout("control_height_compact")).px(theme.space("2")).rounded(theme.length("radius-xs"))
        .children(check).child(words.clone());
    match act {
        Err(why) => inert(row.text_color(theme.color("disabled-ink")), role, words, why, theme),
        Ok((focus, run)) => {
            let row = row.text_color(theme.color("on-elevated")).track_focus(&focus).tab_stop(true)
                .hover(|style| style.bg(theme.color("hover"))).active(|style| style.bg(theme.color("pressed")))
                .when_some(on, |row, on| row.aria_toggled(Toggled::from(on)))
                .on_click(move |_, window, cx| run(window, cx))
                .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), theme)));
            labelled(row, role, words)
        }
    }
}

/// Moves focus among `usable` by `by`, wrapping at either end: to the first or last where none of them has focus.
fn step_focus(usable: &[FocusHandle], by: isize, window: &mut Window, cx: &mut App) {
    if let Some(last) = usable.len().checked_sub(1) {
        let next = match usable.iter().position(|focus| focus.is_focused(window)) {
            Some(at) => (at as isize + by).rem_euclid(last as isize + 1) as usize,
            None if by < 0 => last,
            None => 0,
        };
        window.focus(&usable[next], cx);
    }
}

/// One choice of a segmented control.
pub struct Segment {
    pub id: SharedString,
    pub words: SharedString,
    /// Its tab stop and what choosing it does, or why it can't be chosen here.
    pub act: Result<(FocusHandle, Run), SharedString>,
}

/// A segmented control, 10B's: its choices side by side, `chosen` drawn on the `selection` fill in `on-selection`, the
/// rest in `ink-secondary`. None is drawn chosen where the value matches none of them. The control is one tab stop: the
/// chosen choice, or the first that can be used where the chosen one can't or there is none. The arrows move focus
/// among the choices that can be used, wrapping, and Space, Return or a press chooses. One that can't be chosen is inert
/// in the disabled look, `disabled-ink` on `disabled-surface` as a disabled button is, with its reason, and the arrows
/// pass it by. The group sits out by a choice's padding, so its words line up with what is set above and below it.
pub fn segmented(
    id: impl Into<SharedString>,
    name: impl Into<SharedString>,
    segments: Vec<Segment>,
    chosen: Option<usize>,
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
) -> Labelled {
    let id = id.into();
    let usable: Vec<FocusHandle> = segments.iter().filter_map(|segment| segment.act.as_ref().ok()).map(|(focus, _)| focus.clone()).collect();
    let usable_at = |at: usize| segments.get(at).is_some_and(|segment| segment.act.is_ok());
    let stop = chosen.filter(|&at| usable_at(at)).or_else(|| (0..segments.len()).find(|&at| usable_at(at)));
    let radius = theme.length("radius-xs");
    let parts = segments.into_iter().enumerate().map(|(at, Segment { id: part, words, act })| {
        let on = chosen == Some(at);
        let group = id.clone();
        let segment = theme.text("label-md").apply(div().id(ElementId::Name(part.clone()))).debug_selector(|| part.to_string())
            .relative().flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3")).rounded(radius)
            .children(on.then(|| div().debug_selector(move || format!("{group}.chosen")).absolute().inset_0().rounded(radius).bg(theme.color("selection"))))
            .child(div().relative().child(words.clone()));
        match act {
            Err(why) => inert(look(segment, Look::Disabled, theme), Role::RadioButton, words, why, theme),
            Ok((focus, run)) => {
                let segment = segment.text_color(theme.color(if on { "on-selection" } else { "ink-secondary" }))
                    .track_focus(&focus.clone().tab_stop(stop == Some(at))).aria_toggled(Toggled::from(on))
                    .when(!on, |segment| segment.hover(|style| style.bg(theme.color("hover")).text_color(theme.color("ink-primary"))))
                    .on_click(move |_, window, cx| run(window, cx))
                    .children(focus.is_focused(window).then(|| ring_around(radius, theme)));
                labelled(segment, Role::RadioButton, words)
            }
        }
    }).collect::<Vec<_>>();
    let group = div().id(ElementId::Name(id.clone())).debug_selector(|| id.to_string()).flex().items_center().gap(theme.space("1"))
        .ml(-theme.space("3"))
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            let by = match event.keystroke.key.as_str() {
                "left" | "up" => -1,
                "right" | "down" => 1,
                _ => return,
            };
            step_focus(&usable, by, window, cx);
            cx.stop_propagation();
        })
        .children(parts);
    labelled(group, Role::RadioGroup, name)
}

/// A host button's box and colours in `look`. A recessed or disabled one has no hover or press: it cannot be used.
fn look(element: Stateful<Div>, look: Look, theme: &ThemeSnapshot) -> Stateful<Div> {
    let (bg, ink, hover, pressed) = roles(look);
    element.relative().flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-xs")).bg(theme.color(bg)).text_color(theme.color(ink))
        // An on toggle's edge lies over its box rather than adding to it, so turning it on moves nothing beside it.
        .when(look == Look::On, |on| on.child(div().absolute().inset_0().rounded(theme.length("radius-xs"))
            .border(theme.layout("hairline")).border_color(theme.color("primary"))))
        .hover(|style| style.bg(theme.color(hover)))
        .active(|style| style.bg(theme.color(pressed)))
}

/// A look's fill, ink, hover fill and pressed fill roles.
fn roles(look: Look) -> (&'static str, &'static str, &'static str, &'static str) {
    match look {
        Look::Filled => ("primary", "on-primary", "primary", "primary"),
        Look::Accent => ("elevated", "primary", "hover", "pressed"),
        Look::Quiet => ("elevated", "on-elevated", "hover", "pressed"),
        Look::Recessed => ("sidebar", "ink-secondary", "sidebar", "sidebar"),
        Look::Open => ("selection", "on-selection", "selection", "pressed"),
        Look::On => ("primary-tint", "primary", "primary-tint", "pressed"),
        Look::Disabled => ("disabled-surface", "disabled-ink", "disabled-surface", "disabled-surface"),
    }
}

/// A window's outermost element, taking Tab and Shift-Tab to move focus through the window's tab stops in the order
/// they are drawn, as gpui-component's `Root` binds them. A control that wants Tab for itself stops it first.
pub fn tab_root<E: InteractiveElement>(element: E) -> E {
    element.on_key_down(|event: &KeyDownEvent, window, cx| {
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
    })
}

/// The focus ring: the `focus` role at the registry's width, standing off the control by the registry's offset, around
/// a control whose corners are `radius-sm`.
pub fn ring(theme: &ThemeSnapshot) -> Div {
    ring_around(theme.length("radius-sm"), theme)
}

/// The focus ring around an element whose corners are `radius`, concentric with them: its inner edge's radius is the
/// element's plus the offset.
pub fn ring_around(radius: Pixels, theme: &ThemeSnapshot) -> Div {
    let out = -(theme.focus_offset() + theme.focus_width());
    div().absolute().top(out).left(out).right(out).bottom(out)
        .border(theme.focus_width()).border_color(theme.color("focus"))
        .rounded(radius + theme.focus_offset() + theme.focus_width())
}
