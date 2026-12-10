//! The shared states a block shows in place of its content: unavailable, offline, repair, loading and error. The
//! host draws them, the same for every kind, in the block's own content slot; a kind's fixtures only name them.
//! Also the host's small controls they and the block wrapper share: a status chip, a button and the focus ring.

use std::rc::Rc;

use gpui::{div, prelude::*, App, Div, FocusHandle, KeyDownEvent, Role, SharedString, Stateful, Window};
use serde::Deserialize;

use crate::labels::labelled;
use crate::theme::ThemeSnapshot;

/// A shared state a kind's fixtures can ask for.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Unavailable,
    Offline,
    Repair,
    Loading,
    Error,
}

pub const OUTCOMES: [Outcome; 5] = [Outcome::Unavailable, Outcome::Offline, Outcome::Repair, Outcome::Loading, Outcome::Error];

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
    Error,
}

impl From<Outcome> for State {
    fn from(outcome: Outcome) -> Self {
        match outcome {
            Outcome::Unavailable => State::Unavailable(Why::Missing),
            Outcome::Offline => State::Offline,
            Outcome::Repair => State::Repair,
            Outcome::Loading => State::Loading,
            Outcome::Error => State::Error,
        }
    }
}

/// What a state's one action does when pressed.
pub type Run = Rc<dyn Fn(&mut Window, &mut App)>;

impl State {
    /// The chip's words and its background role; the text is the role's ink pair, [`ink_on`].
    pub fn chip(&self) -> (&'static str, &'static str) {
        match self {
            State::Unavailable(Why::Disabled) => ("Disabled", "disabled-surface"),
            State::Unavailable(Why::Failed(_)) => ("Failed", "attention"),
            State::Unavailable(Why::Missing) => ("Not installed", "attention"),
            State::Offline => ("Offline", "attention"),
            State::Repair => ("Needs repair", "attention"),
            State::Loading => ("Loading", "selection"),
            State::Error => ("Error", "attention"),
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
            State::Error => (format!("{plugin} hit an error"), "The previous snapshot is intact.".into()),
        }
    }

    /// The words on the state's action, where it has one.
    pub fn action(&self, plugin: &str) -> Option<String> {
        match self {
            State::Unavailable(Why::Disabled) => Some(format!("Enable {plugin}")),
            State::Unavailable(Why::Failed(_)) => Some(format!("Retry {plugin}")),
            State::Repair => Some("Repair and reconnect".into()),
            State::Error => Some("Retry".into()),
            State::Unavailable(Why::Missing) | State::Offline | State::Loading => None,
        }
    }
}

/// The state's chip, for the block's header.
pub fn state_chip(state: &State, theme: &ThemeSnapshot) -> Div {
    let (words, tone) = state.chip();
    chip(words, tone, theme)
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
/// content itself is not; `action` is the focus handle and behaviour of the state's one button.
pub fn state_body(
    id: SharedString,
    state: &State,
    plugin: &str,
    saved: Option<SharedString>,
    action: Option<(&FocusHandle, Run)>,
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
    let action = action.zip(state.action(plugin)).map(|((focus, run), words)| {
        let pressed = button(SharedString::from(format!("{id}.action")), words.clone(), focus, true, window, theme)
            .on_click(move |_, window, cx| run(window, cx));
        labelled(pressed, Role::Button, words)
    });
    labelled(
        body
            .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(headline.clone()))
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(detail))
            .children(saved.map(|saved| theme.text("caption-md").apply(div()).text_color(theme.color("ink-muted"))
                .child(format!("Saved evidence: {saved}"))))
            .children(action.map(|action| div().flex().pt(theme.space("1")).child(action))),
        Role::Status,
        headline,
    )
}

/// A button the host draws, with its focus ring when focused. `primary` fills it with the primary role.
pub fn button(
    id: impl Into<gpui::ElementId>,
    words: impl Into<SharedString>,
    focus: &FocusHandle,
    primary: bool,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Stateful<Div> {
    let (bg, ink, hover, pressed) = match primary {
        true => ("primary", "on-primary", "primary", "primary"),
        false => ("elevated", "on-elevated", "hover", "pressed"),
    };
    theme.text("label-md").apply(div().id(id.into())).track_focus(focus).tab_stop(true)
        .relative().flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-xs")).bg(theme.color(bg)).text_color(theme.color(ink))
        .hover(|style| style.bg(theme.color(hover)))
        .active(|style| style.bg(theme.color(pressed)))
        .child(words.into())
        .children(focus.is_focused(window).then(|| ring(theme)))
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

/// The focus ring: the `focus` role at the registry's width, standing off the control by the registry's offset.
pub fn ring(theme: &ThemeSnapshot) -> Div {
    let out = -(theme.focus_offset() + theme.focus_width());
    div().absolute().top(out).left(out).right(out).bottom(out)
        .border(theme.focus_width()).border_color(theme.color("focus"))
        .rounded(theme.length("radius-sm") + theme.focus_offset() + theme.focus_width())
}
