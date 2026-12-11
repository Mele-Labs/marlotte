//! The Design Lab's own chrome, drawn from theme roles alone so the catalogue can show it as it shows any component:
//! the sidebar tree's row, the review's toolbar, its mode switch and This preview.

use std::rc::Rc;
use std::sync::Arc;

use gpui::{div, prelude::*, transparent_black, AnyElement, AnyView, App, Context, Div, FocusHandle, FontWeight, KeyDownEvent, Role, SharedString, Window};

use super::{measured, Content, LabScope};
use crate::glyphs::{glyph, Glyph};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, disabled_button, inert, keycap, segmented, with_tip, Look, Run, Segment};
use crate::theme::{self, ThemeSnapshot};

/// What a row of the Lab's tree is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TreeItem {
    /// One of the Lab's areas, such as the Component catalogue, with its glyph. One that isn't in this build says why.
    Area { glyph: Glyph, why: Option<&'static str> },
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
    let usable = !matches!(item, TreeItem::Area { why: Some(_), .. });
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
    // The 16pt column holds an area's glyph or a family's chevron; an entry's words line up with its family's.
    let shows = match item {
        TreeItem::Area { glyph, .. } => Some((glyph, if usable { "ink-secondary" } else { "disabled-ink" })),
        TreeItem::Family { open: true, .. } => Some((Glyph::Open, "ink-muted")),
        TreeItem::Family { open: false, .. } => Some((Glyph::Closed, "ink-muted")),
        TreeItem::Entry { .. } => None,
    };
    let column = div().flex_none().w(theme.space("4")).flex().justify_center()
        .children(shows.map(|(shape, ink)| {
            let id = id.to_owned();
            div().debug_selector(move || format!("tree.{id}.glyph")).child(glyph(shape, theme.color(ink)))
        }));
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
        TreeItem::Area { why: Some(why), .. } => inert(row, Role::TreeItem, words.to_owned(), why, theme),
        TreeItem::Family { open, count, full } => {
            let row = if full != words { with_tip(row, full, theme) } else { row };
            labelled(row.aria_expanded(open), Role::TreeItem, format!("{full}, {count}"))
        }
        TreeItem::Entry { .. } => labelled(row.aria_selected(selected), Role::TreeItem, words.to_owned()),
        TreeItem::Area { why: None, .. } => labelled(row, Role::TreeItem, words.to_owned()),
    }
}

/// The review's four views of an entry.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Preview,
    Compare,
    States,
    Specification,
}

impl Mode {
    pub const ALL: [Mode; 4] = [Mode::Preview, Mode::Compare, Mode::States, Mode::Specification];

    pub fn words(self) -> &'static str {
        match self {
            Mode::Preview => "Preview",
            Mode::Compare => "Compare",
            Mode::States => "States",
            Mode::Specification => "Specification",
        }
    }

    pub fn id(self) -> &'static str {
        match self {
            Mode::Preview => "preview",
            Mode::Compare => "compare",
            Mode::States => "states",
            Mode::Specification => "specification",
        }
    }
}

/// The review's mode switch: the four views as a segmented control, one tab stop.
pub fn mode_switch(chosen: Mode, focus: &[FocusHandle; 4], choose: impl Fn(Mode) -> Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let segments = Mode::ALL.iter().zip(focus).map(|(mode, focus)| {
        Segment { id: format!("review.mode.{}", mode.id()).into(), words: mode.words().into(), act: Ok((focus.clone(), choose(*mode))) }
    }).collect();
    segmented("review.mode", "View", segments, Mode::ALL.iter().position(|mode| *mode == chosen), window, theme)
}

/// A toolbar button that opens a menu of values: what it sets in `ink-secondary`, its value, and ⌄. Its name reads
/// both, such as "State: Chosen".
pub fn popup_button(id: &str, (what, value): (&str, &str), focus: &FocusHandle, open: bool, press: Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let (look, ink) = if open { (Look::Open, "on-selection") } else { (Look::Quiet, "on-elevated") };
    let words = div().flex().items_center().gap(theme.space("1"))
        .child(div().when(!open, |what| what.text_color(theme.color("ink-secondary"))).child(what.to_owned()))
        .child(value.to_owned())
        .child(glyph(Glyph::Open, theme.color(ink)));
    let button = button(SharedString::from(id.to_owned()), words, focus, look, window, theme).debug_selector({
        let id = id.to_owned();
        move || id.clone()
    }).aria_expanded(open).on_click(move |_, window, cx| press(window, cx));
    labelled(button, Role::Button, format!("{what}: {value}"))
}

/// This preview's button: what the preview changes from the app, then the button's own words. One tab stop, named
/// with both.
pub fn this_preview_button(summary: &str, focus: &FocusHandle, open: bool, press: Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let look = if open { Look::Open } else { Look::Quiet };
    let words = div().flex().items_center().gap(theme.space("2")).min_w_0()
        .child(div().min_w_0().truncate().when(!open, |summary| summary.text_color(theme.color("ink-secondary"))).child(summary.to_owned()))
        .child(div().flex_none().w(theme.layout("hairline")).h(theme.space("4")).bg(theme.color("divider")))
        .child(div().flex_none().child("This preview"));
    let button = button("review.this-preview", words, focus, look, window, theme).debug_selector(|| "review.this-preview".into()).min_w_0()
        .aria_expanded(open).on_click(move |_, window, cx| press(window, cx));
    labelled(button, Role::Button, format!("This preview, {summary}"))
}

/// The hairline between groups of a toolbar's controls.
pub fn separator(theme: &ThemeSnapshot) -> Div {
    div().flex_none().w(theme.layout("hairline")).h(theme.space("4")).bg(theme.color("divider"))
}

/// The review's toolbar: its view's controls at the start, and what holds for every view at the end.
pub fn toolbar(left: Vec<AnyElement>, right: Vec<AnyElement>, theme: &ThemeSnapshot) -> Labelled {
    let bar = div().id("review.toolbar").debug_selector(|| "review.toolbar".into()).flex().flex_none().items_center().gap(theme.space("2"))
        .h(theme.layout("control_height_standard") + theme.space("4")).px(theme.space("8"))
        .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(div().flex().items_center().gap(theme.space("2")).children(left))
        .child(div().flex_1())
        // As tall as the bar, so a popover can open from the bar's edge rather than its control's.
        .child(div().h_full().flex().items_center().gap(theme.space("2")).min_w_0().children(right));
    labelled(bar, Role::Toolbar, "Review")
}

/// One of This preview's choices: what it sets, and its segments.
pub struct Choice {
    pub id: &'static str,
    pub name: &'static str,
    pub segments: Vec<Segment>,
    pub chosen: Option<usize>,
}

/// What This preview shows: the app's appearance, the preview's, why it is pinned where Compare pins it, the
/// assets, Reduce Motion, and Clear preview changes or why there is nothing to clear.
pub struct PreviewPanel {
    pub app: SharedString,
    pub appearance: Choice,
    pub pinned: Option<SharedString>,
    pub assets: Vec<Choice>,
    pub motion: Choice,
    pub clear: Result<(FocusHandle, Run), SharedString>,
}

/// This preview's popover: what the Lab previews in, which never changes the app's own. Escape closes it.
pub fn preview_panel(panel: PreviewPanel, close: Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let heading = |words: &'static str| theme.text("label-md").apply(div()).text_color(theme.color("on-elevated")).child(words);
    let choice = |choice: Choice| segmented(choice.id, choice.name, choice.segments, choice.chosen, window, theme);
    let PreviewPanel { app, appearance, pinned, assets, motion, clear } = panel;
    let header = div().flex().items_center().justify_between().gap(theme.space("4"))
        .child(theme.text("label-md").apply(div()).text_color(theme.color("on-elevated")).font_weight(FontWeight::SEMIBOLD).child("This preview"))
        .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-muted")).child(format!("App: {app}")));
    let appearance = div().flex().flex_col().gap(theme.space("2")).child(heading("Appearance"))
        .child(div().pl(theme.space("3")).child(choice(appearance)))
        .children(pinned.map(|why| theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(why)));
    let rows = assets.into_iter().map(|asset| {
        let name = asset.name;
        // Stacked, as the groups around it are: the choices are too wide to sit in a column beside their names.
        div().flex().flex_col().gap(theme.space("1"))
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("on-elevated")).child(name))
            .child(div().pl(theme.space("3")).child(choice(asset)))
    });
    let assets = div().flex().flex_col().gap(theme.space("2")).child(heading("Assets")).children(rows);
    let motion = div().flex().flex_col().gap(theme.space("2")).child(heading("Reduce Motion"))
        .child(div().pl(theme.space("3")).child(choice(motion)));
    let clear = match clear {
        Ok((focus, run)) => button("review.preview.clear", "Clear preview changes", &focus, Look::Quiet, window, theme)
            .on_click(move |_, window, cx| run(window, cx)).into_any_element(),
        Err(why) => disabled_button("review.preview.clear", "Clear preview changes", why, theme).into_any_element(),
    };
    // Drawn as a disabled button is, so it reads as unavailable the way Clear does.
    let settings = div().id("review.preview.settings").flex().items_center().gap(theme.space("2")).px(theme.space("3"))
        .h(theme.layout("control_height_compact")).rounded(theme.length("radius-xs")).bg(theme.color("disabled-surface")).text_color(theme.color("disabled-ink"))
        .child(theme.text("label-md").apply(div()).child("Settings")).child(keycap("⌘,", "disabled-ink", "divider", theme));
    let footer = div().flex().items_center().justify_between().pt(theme.space("3")).border_t(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(clear).child(inert(settings, Role::Button, "Settings", "Settings aren't in this build.", theme));
    let body = div().id("review.preview").debug_selector(|| "review.preview".into()).occlude().flex().flex_col().gap(theme.space("4"))
        .w(theme.layout("inspector_width")).p(theme.space("4")).rounded(theme.length("radius-sm")).bg(theme.color("elevated"))
        .border(theme.layout("hairline")).border_color(theme.color("divider"))
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            if event.keystroke.key == "escape" {
                close(window, cx);
                cx.stop_propagation();
            }
        })
        .child(header).child(appearance).child(assets).child(motion).child(footer);
    labelled(body, Role::Dialog, "This preview")
}

/// A chrome specimen's drawing: its state, its tab stops, where it reports its content, and the snapshot it draws with.
type Draw = fn(&str, &[FocusHandle; CHROME_STOPS], &Content, &Arc<ThemeSnapshot>, &Window) -> AnyElement;

/// Tab stops enough for This preview's choices, Clear and its button.
const CHROME_STOPS: usize = PREVIEW_STOPS + 2;

/// The Lab's own chrome as the catalogue mounts it: a view of `draw` with tab stops of its own, the first focused in a
/// state that is focused.
struct Chrome {
    state: String,
    focus: [FocusHandle; CHROME_STOPS],
    scope: theme::Scope,
    content: Content,
    draw: Draw,
}

impl Render for Chrome {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        (self.draw)(&self.state, &self.focus, &self.content, &theme, window)
    }
}

fn chrome(state: &str, scope: &LabScope, draw: Draw, window: &mut Window, cx: &mut App) -> AnyView {
    let view = cx.new(|cx| Chrome { state: state.to_owned(), focus: std::array::from_fn(|_| cx.focus_handle().tab_stop(true)), scope: scope.theme.clone(),
        content: scope.content.clone(), draw });
    if state.contains("focused") {
        let focus = view.read(cx).focus[0].clone();
        window.focus(&focus, cx);
    }
    view.into()
}

/// Chrome on the window, padded as a document is.
fn on_window(theme: &ThemeSnapshot, chrome: impl IntoElement) -> AnyElement {
    div().size_full().bg(theme.color("window")).p(theme.layout("document_padding")).child(chrome).into_any_element()
}

fn nothing() -> Run {
    Rc::new(|_, _| {})
}

/// The summary This preview shows where the preview has changes.
const CHANGED: &str = "Fieldnotes · Reduce Motion on";

pub fn toolbar_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    chrome(state, scope, |state, focus, content, theme, window| {
        let left = match state {
            "compare" => vec![
                segmented("review.layout", "Layout", vec![
                    Segment { id: "review.layout.side".into(), words: "Side by side".into(), act: Ok((focus[0].clone(), nothing())) },
                    Segment { id: "review.layout.stacked".into(), words: "Stacked".into(), act: Ok((focus[3].clone(), nothing())) },
                ], Some(0), window, theme).into_any_element(),
                separator(theme).into_any_element(),
                popup_button("review.state", ("State", "Chosen"), &focus[1], false, nothing(), window, theme).into_any_element(),
            ],
            _ => vec![
                popup_button("review.state", ("State", "Chosen"), &focus[0], false, nothing(), window, theme).into_any_element(),
                popup_button("review.width", ("Width", "Fit"), &focus[1], false, nothing(), window, theme).into_any_element(),
            ],
        };
        let summary = if state == "changed" { CHANGED } else { "Follows app" };
        let right = vec![
            this_preview_button(summary, &focus[2], false, nothing(), window, theme).into_any_element(),
            full_canvas_button(&focus[3], nothing(), window, theme).into_any_element(),
        ];
        div().size_full().bg(theme.color("window")).child(measured(content, div().w_full().child(toolbar(left, right, theme)))).into_any_element()
    }, window, cx)
}

/// Full canvas, and its keys where the window is wide enough for keycaps.
pub fn full_canvas_button(focus: &FocusHandle, press: Run, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let keycaps = f32::from(window.viewport_size().width) >= f32::from(theme.layout("keycaps_hidden_below"));
    let words = div().flex().items_center().gap(theme.space("2")).child("Full canvas")
        .when(keycaps, |words| words.child(keycap("⇧⌘F", "ink-secondary", "divider", theme)));
    let button = button("review.full-canvas", words, focus, Look::Quiet, window, theme).debug_selector(|| "review.full-canvas".into())
        .aria_keyshortcuts("Shift+Command+F").on_click(move |_, window, cx| press(window, cx));
    labelled(button, Role::Button, "Full canvas")
}

/// This preview's choices, in order: what each sets and its segments' words. The first segment follows the app.
pub const PREVIEW_CHOICES: [(&str, &str, &[&str]); 5] = [
    ("review.preview.appearance", "Appearance", &["Follow app", "Midnight", "Fieldnotes"]),
    ("review.preview.crew", "Crew pack", &["Follow app", "Expedition Crew"]),
    ("review.preview.art", "Character art", &["Follow app", "On", "Off"]),
    ("review.preview.illustrations", "Illustrations", &["Follow app", "Appearance's", "None"]),
    ("review.preview.motion", "Reduce Motion", &["Follow app", "On", "Off"]),
];

/// How many tab stops This preview's choices take: one a segment.
pub const PREVIEW_STOPS: usize = 14;

/// The choices This preview offers, as its specimen and the review draw them, with `chosen` for each. `focus` holds a
/// tab stop for each segment, in order; `act` is what choosing a choice's segment does.
pub fn preview_choices(chosen: [Option<usize>; 5], pinned: bool, focus: &[FocusHandle], act: impl Fn(usize, usize) -> Run) -> (Choice, Vec<Choice>, Choice) {
    let mut stops = focus.iter();
    let mut choices = PREVIEW_CHOICES.iter().enumerate().map(|(which, (id, name, words))| {
        let locked = (pinned && which == 0).then_some("Compare shows the reference's theme");
        let segments = words.iter().enumerate().map(|(at, words)| {
            let stop = stops.next().expect("a tab stop for each segment");
            Segment {
                id: format!("{id}.{at}").into(),
                words: (*words).into(),
                act: match locked {
                    Some(why) => Err(why.into()),
                    None => Ok((stop.clone(), act(which, at))),
                },
            }
        }).collect();
        Choice { id, name, segments, chosen: chosen[which] }
    }).collect::<Vec<_>>();
    let motion = choices.pop().expect("Reduce Motion");
    let assets = choices.split_off(1);
    (choices.pop().expect("Appearance"), assets, motion)
}

pub fn this_preview_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    chrome(state, scope, |state, focus, content, theme, window| {
        let pinned = state == "pinned";
        let chosen = match state {
            "changed" => [Some(2), Some(0), Some(0), Some(0), Some(1)],
            "pinned" => [Some(1), Some(0), Some(0), Some(0), Some(0)],
            _ => [Some(0); 5],
        };
        let (appearance, assets, motion) = preview_choices(chosen, pinned, &focus[..PREVIEW_STOPS], |_, _| nothing());
        let summary = match state {
            "changed" => CHANGED,
            "pinned" => "Pinned to Midnight, the reference's theme",
            _ => "Follows app",
        };
        let clear = if state == "follows-app" { Err("Nothing here differs from the app.".into()) } else { Ok((focus[PREVIEW_STOPS].clone(), nothing())) };
        let panel = PreviewPanel {
            app: "Midnight".into(),
            appearance,
            pinned: pinned.then(|| "Compare shows the reference's theme.".into()),
            assets,
            motion,
            clear,
        };
        on_window(theme, div().flex().child(measured(content, div().flex().flex_col().items_start().gap(theme.space("1"))
            .child(this_preview_button(summary, &focus[PREVIEW_STOPS + 1], true, nothing(), window, theme))
            .child(preview_panel(panel, nothing(), window, theme)))))
    }, window, cx)
}

pub fn mode_switch_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    chrome(state, scope, |state, focus, content, theme, window| {
        let chosen = if state == "compare" { Mode::Compare } else { Mode::Preview };
        // The chosen view is the tab stop, so a focused switch focuses it: the first handle is the chosen one's.
        let at = Mode::ALL.iter().position(|mode| *mode == chosen).unwrap_or(0);
        let mut handles: [FocusHandle; 4] = std::array::from_fn(|at| focus[at].clone());
        handles.swap(0, at);
        on_window(theme, div().flex().pl(theme.space("3")).child(measured(content, mode_switch(chosen, &handles, |_| nothing(), window, theme))))
    }, window, cx)
}

pub fn tree_row_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    chrome(state, scope, |state, _, content, theme, _| {
        let (words, item, selected, cursor) = match state {
            "area" => ("Component catalogue", TreeItem::Area { glyph: Glyph::Catalogue, why: None }, false, false),
            "area-unavailable" => ("Motion Lab", TreeItem::Area { glyph: Glyph::Motion, why: Some("Not available yet") }, false, false),
            "family" => ("Controls and inputs", TreeItem::Family { open: false, count: 5, full: "Controls and inputs" }, false, false),
            "family-open" => ("Controls and inputs", TreeItem::Family { open: true, count: 5, full: "Controls and inputs" }, false, false),
            "selected" => ("Segmented control", TreeItem::Entry { nested: true }, true, false),
            "cursor" => ("Segmented control", TreeItem::Entry { nested: true }, false, true),
            _ => ("Segmented control", TreeItem::Entry { nested: true }, false, false),
        };
        let row = tree_row("specimen", words, item, selected, cursor, Some(nothing()), theme);
        div().size_full().bg(theme.color("sidebar")).p(theme.space("3"))
            .child(measured(content, div().w_full().child(row)).w(theme.layout("sidebar_width") - theme.space("3") * 2.)).into_any_element()
    }, window, cx)
}
