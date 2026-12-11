//! The Design Lab's sidebar: the way back to the Engine Room, the Lab's name, its search, and its tree of areas,
//! families and entries. The tree is one tab stop: the arrows move among its rows, Left and Right close and open a
//! family, Return or Space opens a row, and typing a letter jumps to the next row that starts with it. Search filters
//! the catalogue as it is typed; Down moves into the results and Return opens the first.

use std::rc::Rc;

use gpui::{div, prelude::*, App, Context, Entity, FocusHandle, KeyDownEvent, Role, SharedString, Window};

use super::router::{Context as Where, Place, Router};
use crate::design_lab::catalogue::{entries, Entry, FAMILIES};
use crate::design_lab::chrome::{tree_row, TreeItem};
use crate::glyphs::{glyph, Glyph};
use crate::labels::labelled;
use crate::shared_states::{keycap, ring, ring_around, with_tip, Run};
use crate::theme;

const NOT_YET: &str = "Not available yet";

/// The Lab's areas, in order. Only the Component catalogue is in this build.
const AREAS: [(&str, Glyph, Option<&str>); 5] = [
    ("Foundations", Glyph::Foundations, Some(NOT_YET)),
    ("Component catalogue", Glyph::Catalogue, None),
    ("Application experiences", Glyph::Experiences, Some(NOT_YET)),
    ("Motion Lab", Glyph::Motion, Some(NOT_YET)),
    ("Specs and reviews", Glyph::Specs, Some(NOT_YET)),
];
const CATALOGUE_AREA: &str = "Component catalogue";

/// A row the arrows can rest on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    Family(&'static str),
    Entry(&'static str),
}

/// A row as drawn.
enum Line {
    Area(&'static str, Glyph, Option<&'static str>),
    Heading(&'static str),
    Family { name: &'static str, short: &'static str, count: usize, open: bool },
    Entry(&'static Entry, bool),
    Nothing,
}

impl Line {
    fn key(&self) -> Option<Key> {
        match self {
            Line::Family { name, .. } => Some(Key::Family(name)),
            Line::Entry(entry, _) => Some(Key::Entry(entry.id)),
            _ => None,
        }
    }

    fn words(&self) -> &'static str {
        match self {
            Line::Area(words, ..) | Line::Heading(words) => words,
            Line::Family { short, .. } => short,
            Line::Entry(entry, _) => entry.name,
            Line::Nothing => "",
        }
    }
}

pub struct LabNav {
    router: Entity<Router>,
    pub tree: FocusHandle,
    pub search: FocusHandle,
    pub back: FocusHandle,
    clear: FocusHandle,
    pub query: String,
    /// The row the arrows are on.
    pub cursor: Option<Key>,
    /// The back control's press: the Engine Room.
    pub on_back: Option<Run>,
}

impl LabNav {
    pub fn new(router: Entity<Router>, cx: &mut Context<Self>) -> Self {
        cx.observe(&router, |_, _, cx| cx.notify()).detach();
        let cursor = router.read(cx).nav(Where::DesignLab).selected.clone()
            .and_then(|id| entries(cx).into_iter().find(|entry| entry.id == id)).map(|entry| Key::Entry(entry.id));
        LabNav {
            router,
            tree: cx.focus_handle().tab_stop(true),
            search: cx.focus_handle().tab_stop(true),
            back: cx.focus_handle().tab_stop(true),
            clear: cx.focus_handle().tab_stop(true),
            query: String::new(),
            cursor,
            on_back: None,
        }
    }

    /// The rows as drawn now: the tree, or the search's results.
    fn lines(&self, cx: &App) -> Vec<Line> {
        let all = entries(cx);
        let query = self.query.trim().to_lowercase();
        if !query.is_empty() {
            let family = |entry: &Entry| FAMILIES.iter().find(|family| family.name == entry.family);
            let found: Vec<Line> = all.into_iter().filter(|entry| {
                let short = family(entry).map_or("", |family| family.short);
                [entry.name, entry.id, entry.family, short].iter().any(|words| words.to_lowercase().contains(&query))
            }).map(|entry| Line::Entry(entry, false)).collect();
            if found.is_empty() {
                return vec![Line::Nothing];
            }
            return std::iter::once(Line::Heading("COMPONENT CATALOGUE")).chain(found).collect();
        }
        let expanded = &self.router.read(cx).nav(Where::DesignLab).expanded;
        let mut lines = Vec::new();
        for (area, shape, why) in AREAS {
            lines.push(Line::Area(area, shape, why));
            if area != CATALOGUE_AREA {
                continue;
            }
            for family in FAMILIES {
                let listed: Vec<&'static Entry> = all.iter().copied().filter(|entry| entry.family == family.name).collect();
                if listed.is_empty() {
                    continue;
                }
                let open = expanded.contains(family.name);
                lines.push(Line::Family { name: family.name, short: family.short, count: listed.len(), open });
                if open {
                    lines.extend(listed.into_iter().map(|entry| Line::Entry(entry, true)));
                }
            }
        }
        lines
    }

    fn keys(&self, cx: &App) -> Vec<Key> {
        self.lines(cx).iter().filter_map(Line::key).collect()
    }

    /// Opens entry `id` in the review.
    pub fn open(&mut self, id: &'static str, cx: &mut Context<Self>) {
        self.cursor = Some(Key::Entry(id));
        self.router.update(cx, |router, cx| {
            router.open(Place::DesignLab(id.into()));
            cx.notify();
        });
    }

    fn set_open(&mut self, family: &'static str, open: bool, cx: &mut Context<Self>) {
        self.router.update(cx, |router, cx| {
            router.set_expanded(Where::DesignLab, family, open);
            cx.notify();
        });
    }

    fn is_open(&self, family: &str, cx: &App) -> bool {
        self.router.read(cx).nav(Where::DesignLab).expanded.contains(family)
    }

    /// Moves the cursor by `by` rows, wrapping.
    fn step(&mut self, by: isize, cx: &mut Context<Self>) {
        let keys = self.keys(cx);
        let Some(last) = keys.len().checked_sub(1) else { return };
        let next = match self.cursor.and_then(|cursor| keys.iter().position(|key| *key == cursor)) {
            Some(at) => (at as isize + by).rem_euclid(last as isize + 1) as usize,
            None if by < 0 => last,
            None => 0,
        };
        self.cursor = Some(keys[next]);
        cx.notify();
    }

    /// The tree's keys, as the keyboard map sets them.
    fn key_down(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let keystroke = &event.keystroke;
        if keystroke.modifiers.platform || keystroke.modifiers.control || keystroke.modifiers.alt {
            return;
        }
        let entry_family = |id: &str, cx: &App| entries(cx).into_iter().find(|entry| entry.id == id).map(|entry| entry.family);
        match (keystroke.key.as_str(), self.cursor) {
            ("up", _) => self.step(-1, cx),
            ("down", _) => self.step(1, cx),
            ("right", Some(Key::Family(family))) if !self.is_open(family, cx) => self.set_open(family, true, cx),
            ("right", Some(Key::Family(_))) => self.step(1, cx),
            ("left", Some(Key::Family(family))) if self.is_open(family, cx) => self.set_open(family, false, cx),
            ("left", Some(Key::Entry(id))) if self.query.is_empty() => {
                if let Some(family) = FAMILIES.iter().find(|family| Some(family.name) == entry_family(id, cx)) {
                    self.cursor = Some(Key::Family(family.name));
                    cx.notify();
                }
            }
            ("enter" | "space", Some(Key::Family(family))) => {
                let open = self.is_open(family, cx);
                self.set_open(family, !open, cx);
            }
            ("enter" | "space", Some(Key::Entry(id))) => self.open(id, cx),
            ("escape", _) if !self.query.is_empty() => {
                self.query.clear();
                window.focus(&self.search, cx);
                cx.notify();
            }
            (_, _) => {
                let Some(typed) = keystroke.key_char.as_deref().filter(|typed| typed.chars().count() == 1 && *typed != " ") else { return };
                self.jump(typed, cx);
            }
        }
        cx.stop_propagation();
    }

    /// Moves the cursor to the next row after it whose words start with `typed`.
    fn jump(&mut self, typed: &str, cx: &mut Context<Self>) {
        let typed = typed.to_lowercase();
        let lines = self.lines(cx);
        let rows: Vec<(Key, &str)> = lines.iter().filter_map(|line| line.key().map(|key| (key, line.words()))).collect();
        let from = self.cursor.and_then(|cursor| rows.iter().position(|(key, _)| *key == cursor)).map_or(0, |at| at + 1);
        let found = rows.iter().cycle().skip(from).take(rows.len()).find(|(_, words)| words.to_lowercase().starts_with(&typed));
        if let Some((key, _)) = found {
            self.cursor = Some(*key);
            cx.notify();
        }
    }

    /// The search field's keys: typing filters, Backspace takes a letter off, Escape clears, Down moves into the
    /// results and Return opens the first.
    fn search_key(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let keystroke = &event.keystroke;
        if keystroke.modifiers.platform || keystroke.modifiers.control {
            return;
        }
        match keystroke.key.as_str() {
            "backspace" => {
                self.query.pop();
            }
            "escape" if !self.query.is_empty() => self.query.clear(),
            "escape" => window.focus(&self.tree, cx),
            "down" => {
                self.cursor = self.keys(cx).into_iter().next().or(self.cursor);
                window.focus(&self.tree, cx);
            }
            "enter" => match self.keys(cx).into_iter().find(|key| matches!(key, Key::Entry(_))) {
                Some(Key::Entry(id)) => {
                    self.open(id, cx);
                    window.focus(&self.tree, cx);
                }
                _ => return,
            },
            _ => {
                let Some(typed) = keystroke.key_char.as_deref().filter(|typed| !typed.chars().any(char::is_control)) else { return };
                self.query.push_str(typed);
                self.cursor = None;
            }
        }
        cx.notify();
        cx.stop_propagation();
    }
}

impl Render for LabNav {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let selected = self.router.read(cx).nav(Where::DesignLab).selected.clone();
        let tree_focused = self.tree.is_focused(window);

        let on_back = self.on_back.clone();
        let back_focused = self.back.is_focused(window);
        let back = div().id("lab.back").debug_selector(|| "lab.back".into()).relative().flex().flex_none().items_center()
            .gap(theme.space("1")).h(theme.layout("control_height_compact")).px(theme.space("1")).rounded(theme.length("radius-sm"))
            .track_focus(&self.back).tab_stop(true).text_color(theme.color("ink-secondary"))
            .hover(|style| style.text_color(theme.color("ink-primary")))
            .when_some(on_back, |back, run| back.on_click(move |_, window, cx| run(window, cx)))
            .child(glyph(Glyph::Back, theme.color("ink-secondary")))
            .child(theme.text("body-sm").apply(div()).child("Engine Room"))
            .children(back_focused.then(|| ring(&theme)));
        let back = labelled(with_tip(back, "Engine Room. ⌥⌘↑ goes to Above Deck.", &theme), Role::Button, "Engine Room");
        let title = labelled(div().id("lab.title").px(theme.space("1"))
            .child(theme.text("title-md").apply(div()).text_color(theme.color("ink-primary")).child("Design Lab")), Role::Heading, "Design Lab");

        let searching = self.search.is_focused(window);
        let empty = self.query.is_empty();
        let words = if empty { SharedString::from("Search") } else { SharedString::from(self.query.clone()) };
        let caret = searching.then(|| div().flex_none().w(theme.layout("hairline")).h(theme.space("4")).bg(theme.color("primary")));
        let this = cx.entity().downgrade();
        let (clear_focus, search_focus) = (self.clear.clone(), self.search.clone());
        let clear = (!empty).then(|| {
            let this = this.clone();
            let search = search_focus.clone();
            let clearing = div().id("lab.search.clear").debug_selector(|| "lab.search.clear".into()).relative().flex().flex_none()
                .items_center().justify_center().size(theme.space("4")).rounded(theme.length("radius-xs"))
                .track_focus(&clear_focus).tab_stop(true).hover(|style| style.bg(theme.color("hover")))
                .on_click(move |_, window, cx| {
                    this.update(cx, |nav, cx| {
                        nav.query.clear();
                        cx.notify();
                    }).ok();
                    window.focus(&search, cx);
                })
                .child(glyph(Glyph::Clear, theme.color("ink-secondary")))
                .children(clear_focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), &theme)));
            labelled(clearing, Role::Button, "Clear search")
        });
        let field = div().id("lab.search").debug_selector(|| "lab.search".into()).relative().flex().flex_none().items_center()
            .gap(theme.space("2")).h(theme.layout("control_height_compact")).px(theme.space("2")).rounded(theme.length("radius-xs"))
            .bg(theme.color("window")).border(theme.layout("hairline"))
            .border_color(theme.color(if searching { "primary" } else { "divider" }))
            .track_focus(&self.search).tab_stop(true).cursor_text()
            .on_key_down(cx.listener(Self::search_key))
            .child(glyph(Glyph::Search, theme.color("ink-secondary")))
            .child(div().flex_1().min_w_0().flex().items_center()
                .child(theme.text("body-sm").apply(div()).truncate()
                    .text_color(theme.color(if empty { "ink-muted" } else { "ink-primary" })).child(words))
                .children(caret))
            .children(clear)
            .when(empty, |field| field.child(keycap("⌘F", "ink-secondary", "divider", &theme)))
            .children(searching.then(|| ring_around(theme.length("radius-xs"), &theme)));
        let field = labelled(field.aria_keyshortcuts("Command+F").aria_placeholder("Search"), Role::SearchInput, "Search the Design Lab");

        let lines = self.lines(cx);
        let rows = lines.iter().map(|line| {
            let cursor = tree_focused && line.key().is_some() && line.key() == self.cursor;
            match line {
                Line::Area(area, shape, why) => {
                    tree_row(&format!("area.{area}"), area, TreeItem::Area { glyph: *shape, why: *why }, false, false, None, &theme).into_any_element()
                }
                Line::Heading(words) => theme.text("mono-sm").apply(div()).px(theme.space("3")).pt(theme.space("2")).pb(theme.space("1"))
                    .text_color(theme.color("ink-secondary")).child(*words).into_any_element(),
                Line::Nothing => theme.text("body-sm").apply(div()).debug_selector(|| "lab.search.none".into()).px(theme.space("3"))
                    .py(theme.space("2")).text_color(theme.color("ink-secondary")).child("No matches").into_any_element(),
                Line::Family { name, short, count, open } => {
                    let (this, family, open) = (this.clone(), *name, *open);
                    let press: Run = Rc::new(move |_, cx| {
                        this.update(cx, |nav, cx| {
                            nav.cursor = Some(Key::Family(family));
                            nav.set_open(family, !open, cx);
                        }).ok();
                    });
                    tree_row(&format!("family.{name}"), short, TreeItem::Family { open, count: *count, full: name }, false, cursor, Some(press), &theme)
                        .into_any_element()
                }
                Line::Entry(entry, nested) => {
                    let (this, id) = (this.clone(), entry.id);
                    let press: Run = Rc::new(move |_, cx| {
                        this.update(cx, |nav, cx| nav.open(id, cx)).ok();
                    });
                    let on = selected.as_deref() == Some(entry.id);
                    tree_row(entry.id, entry.name, TreeItem::Entry { nested: *nested }, on, cursor, Some(press), &theme).into_any_element()
                }
            }
        });
        let tree = div().id("lab.tree").debug_selector(|| "lab.tree".into()).flex().flex_col().flex_1().min_h_0().overflow_y_scroll()
            .track_focus(&self.tree).tab_stop(true)
            .on_key_down(cx.listener(Self::key_down))
            .children(rows);
        let tree = labelled(tree, Role::Tree, if empty { "Design Lab" } else { "Search results" });

        div().flex().flex_col().flex_1().min_h_0().gap(theme.space("3"))
            .child(div().flex().flex_col().gap(theme.space("2")).child(div().flex().child(back)).child(title))
            .child(field)
            .child(tree)
    }
}
