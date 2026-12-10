//! The shared states a block shows in place of its content: unavailable, disabled, offline, repair, loading and
//! error. The host draws them, the same for every kind, in the block's own content slot, with the chips, copy and
//! buttons of study A2; a kind's fixtures only name them.
//! Also the host's small controls they and the block wrapper share: a status chip, a button and the focus ring.

use std::rc::Rc;

use gpui::{div, prelude::*, App, Div, FocusHandle, KeyDownEvent, Pixels, Role, SharedString, Stateful, Window};
use serde::Deserialize;

use crate::labels::{labelled, Labelled};
use crate::theme::ThemeSnapshot;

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
    theme: &ThemeSnapshot,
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

/// A button the host draws in `look`, with its focus ring when focused.
pub fn button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    focus: &FocusHandle,
    look: Look,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Stateful<Div> {
    let pressable = theme.text("label-md").apply(div().id(id.into())).track_focus(focus).tab_stop(true);
    self::look(pressable, look, theme)
        .child(words.into())
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), theme)))
}

/// A button that cannot be used here, drawn recessed as A2 draws one, with `why` as its description. It has no tab
/// stop: there is nothing it can do.
pub fn unusable_button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    why: impl Into<SharedString>,
    theme: &ThemeSnapshot,
) -> Labelled {
    let words = words.into();
    let recessed = look(theme.text("label-md").apply(div().id(id.into())), Look::Recessed, theme)
        .aria_description(why.into()).child(words.clone());
    labelled(recessed, Role::Button, words)
}

/// A button whose kind is off for now, such as the scope's disabled Accent button: the `disabled-surface` fill and
/// `disabled-ink` in place of its kind's colours, with `why` as its description and no tab stop.
pub fn disabled_button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    why: impl Into<SharedString>,
    theme: &ThemeSnapshot,
) -> Labelled {
    let words = words.into();
    let disabled = look(theme.text("label-md").apply(div().id(id.into())), Look::Disabled, theme)
        .aria_description(why.into()).child(words.clone());
    labelled(disabled, Role::Button, words)
}

/// A host button's box and colours in `look`. A recessed or disabled one has no hover or press: it cannot be used.
fn look(element: Stateful<Div>, look: Look, theme: &ThemeSnapshot) -> Stateful<Div> {
    let (bg, ink, hover, pressed) = match look {
        Look::Filled => ("primary", "on-primary", "primary", "primary"),
        Look::Accent => ("elevated", "primary", "hover", "pressed"),
        Look::Quiet => ("elevated", "on-elevated", "hover", "pressed"),
        Look::Recessed => ("sidebar", "ink-secondary", "sidebar", "sidebar"),
        Look::Open => ("selection", "on-selection", "selection", "pressed"),
        Look::On => ("primary-tint", "primary", "primary-tint", "pressed"),
        Look::Disabled => ("disabled-surface", "disabled-ink", "disabled-surface", "disabled-surface"),
    };
    element.relative().flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-xs")).bg(theme.color(bg)).text_color(theme.color(ink))
        // An on toggle's edge lies over its box rather than adding to it, so turning it on moves nothing beside it.
        .when(look == Look::On, |on| on.child(div().absolute().inset_0().rounded(theme.length("radius-xs"))
            .border(theme.layout("hairline")).border_color(theme.color("primary"))))
        .hover(|style| style.bg(theme.color(hover)))
        .active(|style| style.bg(theme.color(pressed)))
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
