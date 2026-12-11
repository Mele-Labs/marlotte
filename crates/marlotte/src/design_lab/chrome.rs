//! The Design Lab's own chrome, drawn from theme roles alone so the catalogue can show it as it shows any component:
//! the sidebar tree's row.

use std::sync::Arc;

use gpui::{div, prelude::*, transparent_black, FontWeight, Role, SharedString};

use crate::glyphs::{glyph, Glyph};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{inert, with_tip, Run};
use crate::theme::ThemeSnapshot;

/// What a row of the Lab's tree is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TreeItem {
    /// One of the Lab's areas, such as the Component catalogue. One that isn't in this build says why.
    Area { why: Option<&'static str> },
    /// A family, by its short name, with its full name as its tooltip and the count of its entries.
    Family { open: bool, count: usize, full: &'static str },
    /// A catalogue entry, under its family or among search results.
    Entry { nested: bool },
}

/// A row of the Lab's tree. The tree is one tab stop, so a row takes no focus of its own: `cursor` draws the ring on
/// the row the arrows are on, inside the row, since the rows stack with no gap between them.
pub fn tree_row(
    id: &str,
    words: &str,
    item: TreeItem,
    selected: bool,
    cursor: bool,
    press: Option<Run>,
    theme: &Arc<ThemeSnapshot>,
) -> Labelled {
    let usable = !matches!(item, TreeItem::Area { why: Some(_) });
    let (height, text) = match item {
        TreeItem::Area { .. } => (theme.layout("control_height_standard"), "body-md"),
        _ => (theme.layout("control_height_compact"), "body-sm"),
    };
    let ink = match (item, selected, usable) {
        (_, _, false) => "disabled-ink",
        (_, true, _) => "on-selection",
        (TreeItem::Family { .. }, _, _) => "ink-secondary",
        _ => "on-sidebar",
    };
    let radius = theme.length("radius-sm");
    let mut row = div().id(SharedString::from(format!("tree.{id}"))).debug_selector({ let id = id.to_owned(); move || format!("tree.{id}") })
        .relative().flex().flex_none().items_center().gap(theme.space("2")).h(height).px(theme.space("3"))
        .rounded(radius).border(theme.layout("hairline")).border_color(transparent_black());
    if selected {
        row = row.bg(theme.color("selection")).border_color(theme.color("selection-edge"));
    } else if usable && !matches!(item, TreeItem::Area { .. }) {
        row = row.hover(|style| style.bg(theme.color("hover"))).active(|style| style.bg(theme.color("pressed")));
    }
    if let Some(press) = press.filter(|_| usable) {
        row = row.cursor_pointer().on_click(move |_, window, cx| press(window, cx));
    }
    // The 16pt column holds a family's chevron; an entry's words line up with its family's.
    let shows = match item {
        TreeItem::Family { open: true, .. } => Some(Glyph::Open),
        TreeItem::Family { open: false, .. } => Some(Glyph::Closed),
        _ => None,
    };
    let column = div().flex_none().w(theme.space("4")).flex().justify_center()
        .children(shows.map(|shape| glyph(shape, theme.color("ink-muted"))));
    let title = theme.text(text).apply(div()).flex_1().min_w_0().truncate().text_color(theme.color(ink))
        .when(selected, |title| title.font_weight(FontWeight::SEMIBOLD)).child(words.to_owned());
    let count = match item {
        TreeItem::Family { count, .. } => Some(theme.text("mono-sm").apply(div()).flex_none().text_color(theme.color("ink-muted")).child(count.to_string())),
        _ => None,
    };
    let ring = cursor.then(|| div().absolute().inset_0().rounded(radius).border(theme.focus_width()).border_color(theme.color("focus")));
    let row = row.when(!matches!(item, TreeItem::Entry { nested: false }), |row| row.child(column))
        .child(title).children(count).children(ring);
    match item {
        TreeItem::Area { why: Some(why) } => inert(row, Role::TreeItem, words.to_owned(), why, theme),
        TreeItem::Family { open, count, full } => {
            let row = if full != words { with_tip(row, full, theme) } else { row };
            labelled(row.aria_expanded(open), Role::TreeItem, format!("{full}, {count}"))
        }
        TreeItem::Entry { .. } => labelled(row.aria_selected(selected), Role::TreeItem, words.to_owned()),
        TreeItem::Area { why: None } => labelled(row, Role::TreeItem, words.to_owned()),
    }
}
