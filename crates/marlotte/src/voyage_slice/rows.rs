//! The slice's rows: a sidebar place, a plan step and a durable resource reference. Each draws from theme roles
//! alone and carries its role and name. A row a person can use takes focus and shows the shared ring; one the slice
//! cannot use yet says why.

use std::sync::Arc;

use gpui::{div, prelude::*, transparent_black, Div, FocusHandle, FontWeight, Role, SharedString, Stateful, Window};

use super::workspace::{Place, Resource};
use super::StepView;
use crate::fleet::wire::StepStatus;
use crate::glyphs::{glyph, Glyph};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{disabled_button, focus_tip, inert, ring, ring_around, with_tip, Run};
use crate::theme::ThemeSnapshot;

/// Where the pointer is. A live row passes `Away` and gpui draws hover and press as the pointer moves; a Design Lab
/// specimen holds one in place, since a scripted shot has no pointer.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pointer {
    #[default]
    Away,
    Over,
    Down,
}

/// The hover and press fills of a usable row that isn't selected.
fn pointer_fill(row: Stateful<Div>, pointer: Pointer, theme: &ThemeSnapshot) -> Stateful<Div> {
    let row = row.hover(|style| style.bg(theme.color("hover"))).active(|style| style.bg(theme.color("pressed")));
    match pointer {
        Pointer::Away => row,
        Pointer::Over => row.bg(theme.color("hover")),
        Pointer::Down => row.bg(theme.color("pressed")),
    }
}

/// The selected look, ledger v20: the `selection` fill inside a 1pt `selection-edge` outline. Midnight's edge is its
/// selection, so it keeps its own look. The focus ring stands off the outline by the registry's offset.
fn selected(row: Stateful<Div>, theme: &ThemeSnapshot) -> Stateful<Div> {
    row.bg(theme.color("selection")).border(theme.layout("hairline")).border_color(theme.color("selection-edge"))
}

/// A row's title: `body-md`, truncated, and semibold while selected so the selection doesn't rest on its fill alone
/// (ledger v20).
pub fn row_title(words: impl Into<gpui::SharedString>, is_selected: bool, ink: gpui::Hsla, theme: &ThemeSnapshot) -> Div {
    theme.text("body-md").apply(div()).min_w_0().truncate().text_color(ink)
        .when(is_selected, |title| title.font_weight(FontWeight::SEMIBOLD)).child(words.into())
}

/// A place in the sidebar: its glyph, its name and its count. A place the slice doesn't have draws in disabled ink
/// with no tab stop, is marked disabled, and says why in the shared tooltip.
pub fn nav_row(
    place: &Place,
    is_selected: bool,
    focus: &FocusHandle,
    pointer: Pointer,
    press: Option<Run>,
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
) -> Labelled {
    let ink = |role: &str| theme.color(if place.enabled { role } else { "disabled-ink" });
    // Every row has the outline's hairline, clear until selected, so selecting one doesn't shift its contents.
    let mut row = div().id(SharedString::from(format!("nav.{}", place.id))).relative().flex().flex_none().items_center()
        .gap(theme.space("2")).h(theme.layout("control_height_standard")).px(theme.space("3"))
        .rounded(theme.length("radius-sm")).border(theme.layout("hairline")).border_color(transparent_black())
        .aria_selected(is_selected);
    if is_selected {
        row = selected(row, theme);
    } else if place.enabled {
        row = pointer_fill(row, pointer, theme);
    }
    if place.enabled {
        row = row.track_focus(focus).tab_stop(true);
        if let Some(press) = press {
            row = row.on_click(move |_, window, cx| press(window, cx));
        }
    }
    let label = row_title(place.label.clone(), is_selected, ink(if is_selected { "on-selection" } else { "on-sidebar" }), theme).flex_1();
    // The 12pt glyph centred in its 16pt column, so every place's glyph sits on one vertical line.
    let glyph = div().flex_none().w(theme.space("4")).flex().justify_center()
        .children(Glyph::named(&place.glyph).map(|shape| glyph(shape, ink("ink-secondary"))));
    let count = theme.text("mono-sm").apply(div()).flex_none().text_color(ink("ink-secondary"))
        .children(place.count.map(|count| count.to_string()));
    let row = row.child(glyph).child(label).child(count).children(focus.is_focused(window).then(|| ring(theme)));
    let name = match place.count {
        Some(count) => format!("{}, {count}", place.label),
        None => place.label.clone(),
    };
    match (&place.why, place.enabled) {
        (Some(why), false) => inert(row, Role::ListItem, name, why.clone(), theme),
        _ => labelled(row, Role::ListItem, name),
    }
}

/// A status's word and the role it reads in. Running is a status, drawn in `execution` ink: never the selection.
pub fn status_look(status: StepStatus) -> (&'static str, &'static str) {
    match status {
        StepStatus::Waiting => ("Waiting", "ink-muted"),
        StepStatus::Queued => ("Queued", "ink-muted"),
        StepStatus::Running => ("Running", "execution"),
        StepStatus::Done => ("Done", "success"),
        StepStatus::Failed => ("Failed", "failure"),
        StepStatus::Held => ("Held", "attention"),
    }
}

/// The status's glyph, foundations §7: one shape per status, so none is told apart by hue alone.
pub fn status_shape(status: StepStatus) -> Glyph {
    match status {
        StepStatus::Waiting => Glyph::Waiting,
        StepStatus::Queued => Glyph::Ready,
        StepStatus::Running => Glyph::Running,
        StepStatus::Done => Glyph::Done,
        StepStatus::Failed => Glyph::Failed,
        StepStatus::Held => Glyph::Decision,
    }
}

/// The status glyph at 12×12, in the status's ink.
fn status_glyph(status: StepStatus, theme: &ThemeSnapshot) -> impl IntoElement {
    let (_, tone) = status_look(status);
    glyph(status_shape(status), theme.color(tone))
}

/// What the row's second line says: who it is assigned to, what it waits on and whether its evidence is saved.
pub fn step_meta(view: &StepView) -> String {
    let step = &view.step;
    step.assignee.iter().map(|who| format!("Assigned: {}", who.label()))
        .chain(step.depends_on.iter().map(|on| format!("Depends on {}", on.label())))
        .chain(view.verified.then(|| "Verified".to_owned()))
        .collect::<Vec<_>>().join(" · ")
}

/// A plan step: its status glyph, title, meta line and status word. Selection draws the selected look and nothing
/// else; running draws the execution glyph and word and nothing else, so the two never read alike.
pub fn plan_step_row(
    view: &StepView,
    is_selected: bool,
    focus: &FocusHandle,
    pointer: Pointer,
    press: Option<Run>,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Labelled {
    let status = view.step.status;
    let (word, tone) = status_look(status);
    let title = view.step.step.label();
    let meta = step_meta(view);
    let mut row = div().id(SharedString::from(format!("step.{}", view.step.step.id))).relative().flex().items_center()
        .gap(theme.space("3")).p(theme.space("3")).rounded(theme.length("radius-md"))
        .track_focus(focus).tab_stop(true).aria_selected(is_selected);
    row = match is_selected {
        true => selected(row, theme),
        false => pointer_fill(row.bg(theme.color("card")).border(theme.layout("hairline")).border_color(theme.color("divider")), pointer, theme),
    };
    if let Some(press) = press {
        row = row.on_click(move |_, window, cx| press(window, cx));
    }
    let ink = if is_selected { "on-selection" } else { "ink-primary" };
    let text = div().flex_1().min_w_0().flex().flex_col()
        .child(row_title(title.clone(), is_selected, theme.color(ink), theme))
        .child(theme.text("body-sm").apply(div()).truncate().text_color(theme.color("ink-secondary")).child(meta.clone()));
    // Midnight's failure ink is under the text minimum on its selection, so a selected failed step's word takes the
    // selection's ink and its glyph alone carries the status. Provisional, until the pack's failure ink is settled.
    let word_ink = if is_selected && status == StepStatus::Failed { ink } else { tone };
    let row = row.child(status_glyph(status, theme)).child(text)
        .child(theme.text("mono-sm").apply(div()).flex_none().text_color(theme.color(word_ink)).child(word))
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-md"), theme)));
    let name = [title, word.to_owned(), meta].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(", ");
    labelled(row, Role::ListItem, name)
}

/// A durable resource reference: its short reference in a mono chip, its title, its meta line and its action. The
/// row takes focus; an action the slice can't take is drawn disabled with its reason. The title truncates, and the
/// shared tooltip shows it whole on hover and while the row is focused.
pub fn resource_row(
    resource: &Resource,
    focus: &FocusHandle,
    pointer: Pointer,
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
    reduce_motion: bool,
) -> Labelled {
    let meta = resource.meta.join(" · ");
    let row = div().id(SharedString::from(format!("resource.{}", resource.id))).relative().flex().items_center()
        .gap(theme.space("3")).p(theme.space("3")).rounded(theme.length("radius-md"))
        .bg(theme.color("card")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .track_focus(focus).tab_stop(true);
    let chip = theme.text("mono-sm").apply(div()).flex_none().px(theme.space("2")).py(theme.space("0.5"))
        .rounded(theme.length("radius-sm")).bg(theme.color("window")).border(theme.layout("hairline"))
        .border_color(theme.color("divider")).text_color(theme.color("ink-primary")).child(resource.reference.clone());
    let title = with_tip(div().id(SharedString::from(format!("resource.{}.title", resource.id))).min_w_0(), resource.title.clone(), theme)
        .child(row_title(resource.title.clone(), false, theme.color("ink-primary"), theme));
    let text = div().flex_1().min_w_0().flex().flex_col()
        .child(title)
        .child(theme.text("body-sm").apply(div()).truncate().text_color(theme.color("ink-secondary")).child(meta.clone()));
    let action = resource.action_why.as_ref().map(|why| {
        disabled_button(SharedString::from(format!("resource.{}.action", resource.id)), resource.action.clone(), why.clone(), theme)
    });
    let focused = focus.is_focused(window);
    let row = pointer_fill(row, pointer, theme).child(chip).child(text).children(action)
        .children(focused.then(|| ring_around(theme.length("radius-md"), theme)))
        .children(focused.then(|| focus_tip(resource.title.clone(), theme, reduce_motion)));
    labelled(row, Role::ListItem, format!("{} {}, {meta}", resource.reference, resource.title))
}
