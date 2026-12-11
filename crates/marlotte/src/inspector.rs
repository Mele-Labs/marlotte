//! The inspector, 10B's: a panel on the `sidebar` fill beside the blocks, or a sheet in their place, its header the
//! "INSPECTOR" eyebrow with "Selected" at its right and the title under them, and its sections on the `elevated` fill.
//! What it inspects fills the sections; the panel, its header and Close are the same for anything inspected (the
//! scope's rows 32 to 35).

use gpui::{div, prelude::*, AnyElement, Div, FocusHandle, KeyDownEvent, Role, SharedString, Window};

use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, Look, Run};
use crate::theme::ThemeSnapshot;

/// The inspector for `title`, its `sections` under its header. Beside the blocks it is `inspector_width` wide with a
/// hairline on its left, and Close sits at the header's right; as a `sheet` it takes the whole width, with Close at its
/// top left. Close, Escape anywhere in it, and a press on Close run `close`.
pub fn inspector_panel(
    title: impl Into<SharedString>,
    close_focus: &FocusHandle,
    close: Run,
    sheet: bool,
    sections: Vec<AnyElement>,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Labelled {
    let title = title.into();
    let pressed = close.clone();
    let close_button = button("inspector-close", "Close", close_focus, Look::Quiet, window, theme)
        .on_click(move |_, window, cx| pressed(window, cx));
    let close_button = labelled(close_button, Role::Button, "Close inspector");
    let heading = div().id("inspector.title").min_w_0().aria_level(2)
        .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(title.clone()));
    // The eyebrow and Selected on one line, the title under them with the line to itself, as 10B stacks them.
    let eyebrow_line = div().flex().items_center().justify_between().gap(theme.space("2"))
        .child(eyebrow("Inspector", theme))
        .child(theme.text("mono-sm").apply(div()).flex_none().text_color(theme.color("primary")).child("Selected"));
    let header = div().flex_1().min_w_0().flex().flex_col().gap(theme.space("1"))
        .child(eyebrow_line)
        .child(labelled(heading, Role::Heading, title.clone()));
    let header = div().flex().flex_col().gap(theme.space("3")).pb(theme.space("3"))
        .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .map(|top| match sheet {
            true => top.child(div().flex().child(close_button)).child(header),
            false => top.flex_row().items_center().child(header).child(div().flex_none().child(close_button)),
        });
    let panel = div().id("inspector").debug_selector(|| "inspector".into())
        .flex_none().h_full().flex().flex_col().gap(theme.space("4")).p(theme.space("4")).overflow_y_scroll()
        .bg(theme.color("sidebar"))
        .map(|panel| match sheet {
            true => panel.w_full(),
            false => panel.w(theme.layout("inspector_width")).border_l(theme.layout("hairline")).border_color(theme.color("divider")),
        })
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            if event.keystroke.key == "escape" {
                close(window, cx);
                cx.stop_propagation();
            }
        })
        .child(header)
        .children(sections);
    labelled(panel, Role::Region, format!("Inspector: {title}"))
}

/// One of the inspector's sections: `title` over `children`, on the `elevated` fill with a hairline `divider` edge. The
/// title is drawn in capitals and named as written.
pub fn inspector_section(id: impl Into<SharedString>, title: impl Into<SharedString>, children: Vec<AnyElement>, theme: &ThemeSnapshot) -> Labelled {
    let (id, title) = (id.into(), title.into());
    let heading = div().id(SharedString::from(format!("{id}.title"))).aria_level(3).child(eyebrow(&title, theme));
    let section = div().id(id.clone()).debug_selector(|| id.to_string()).flex().flex_col().gap(theme.space("2")).p(theme.space("3"))
        .rounded(theme.length("radius-sm")).bg(theme.color("elevated")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(labelled(heading, Role::Heading, title.clone()))
        .children(children);
    labelled(section, Role::Group, title)
}

/// A name and its value on one line, the value in `mono-md` at the right.
pub fn field_row(name: impl Into<SharedString>, value: impl Into<SharedString>, theme: &ThemeSnapshot) -> Div {
    div().flex().items_baseline().gap(theme.space("3")).min_w_0()
        .child(theme.text("body-sm").apply(div()).flex_none().text_color(theme.color("ink-secondary")).child(name.into()))
        .child(theme.text("mono-md").apply(div()).ml_auto().min_w_0().text_right().text_color(theme.color("ink-primary")).child(value.into()))
}

/// A name over a value too long for one line, such as a resource's path.
pub fn field_stacked(name: impl Into<SharedString>, value: impl Into<SharedString>, theme: &ThemeSnapshot) -> Div {
    div().flex().flex_col().min_w_0()
        .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(name.into()))
        .child(theme.text("mono-md").apply(div()).text_color(theme.color("ink-primary")).child(value.into()))
}

/// A line of `caption-md` in `ink-secondary` under a section's fields.
pub fn field_note(words: impl Into<SharedString>, theme: &ThemeSnapshot) -> Div {
    theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary")).child(words.into())
}

/// `words` in capitals, `mono-sm` in `ink-secondary`, as 10B labels the inspector and its sections.
fn eyebrow(words: &str, theme: &ThemeSnapshot) -> Div {
    theme.text("mono-sm").apply(div()).flex_none().text_color(theme.color("ink-secondary")).child(words.to_uppercase())
}
