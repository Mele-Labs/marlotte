//! The workspace's shell: the sidebar with its saved width and resize edge, the top bar, the disabled search field,
//! the Voyage header and the First mate's presence card. Where the sidebar, the inspector and the columns go at a
//! window width is ledger v19 D5's, with the limits and breakpoints as registry layout roles.

use std::path::{Path, PathBuf};
use std::{fs, io};

use gpui::{
    actions, canvas, div, prelude::*, px, AccessibleAction, App, Context, FocusHandle, KeyBinding, KeyDownEvent,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, Orientation, Pixels, Role, Toggled, Window,
};
use serde::{Deserialize, Serialize};

use super::rows::{nav_row, Pointer};
use super::workspace::{Place, Workspace};
use super::Slice;
use crate::fleet::wire::{clock, Ref};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, chip, disabled_button, ring, state_chip, Look, Run, State};
use crate::theme::registry::registry;
use crate::theme::{self, ThemeSnapshot};
use crate::theme_proof::avatar_at;

actions!(voyage_slice, [
    /// Collapses or restores the sidebar inline; opens or closes it as an overlay below `sidebar_overlay_below`.
    ToggleSidebar
]);

/// Binds ⌘\ to [`ToggleSidebar`]. The window that draws the shell handles the action.
pub fn bind_keys(cx: &mut App) {
    cx.bind_keys([KeyBinding::new("cmd-\\", ToggleSidebar, None)]);
}

/// The sidebar width preference, beside the appearance preference in the app's directory.
pub const PREFERENCE: &str = "sidebar.json";

fn host(name: &str) -> f32 {
    registry().host.layout[name]
}

#[derive(Serialize, Deserialize)]
struct Saved {
    width: f32,
}

/// `width` kept to the sidebar's drag limits.
pub fn clamp_width(width: f32) -> f32 {
    width.clamp(host("sidebar_min_width"), host("sidebar_max_width"))
}

/// The saved sidebar width, kept to the limits. With nothing saved, or a file that doesn't read, the default.
pub fn saved_width(app_dir: &Path) -> f32 {
    let saved = fs::read(app_dir.join(PREFERENCE)).ok().and_then(|bytes| serde_json::from_slice::<Saved>(&bytes).ok());
    clamp_width(saved.map_or(host("sidebar_width"), |saved| saved.width))
}

/// Saves `width`, kept to the limits, and returns what was saved. The file is written whole and then moved into
/// place, so a crash leaves the last width or the new one.
pub fn save_width(app_dir: &Path, width: f32) -> io::Result<f32> {
    let width = clamp_width(width);
    let preference = app_dir.join(PREFERENCE);
    let staged = preference.with_extension("json.new");
    fs::write(&staged, serde_json::to_vec(&Saved { width }).expect("a width serializes"))?;
    fs::rename(&staged, &preference)?;
    Ok(width)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sidebar {
    /// Beside the content.
    Inline,
    /// Over the content, closed until ☰ or ⌘\ opens it, at the saved width.
    Overlay,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Inspector {
    Beside,
    /// The whole content area, with Close at its top left.
    Sheet,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Columns {
    Two,
    /// The left column, then the right, each top to bottom.
    Stacked,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Layout {
    pub sidebar: Sidebar,
    pub inspector: Inspector,
    pub columns: Columns,
}

/// Where each part goes in a window `window` points wide with the sidebar at `sidebar` points.
pub fn layout_at(window: f32, sidebar: f32) -> Layout {
    let sidebar_mode = if window < host("sidebar_overlay_below") { Sidebar::Overlay } else { Sidebar::Inline };
    // The overlay draws over the content and takes no layout width, so only an inline sidebar counts.
    let beside = if sidebar_mode == Sidebar::Inline { sidebar } else { 0. };
    let fits = beside + host("content_min_width") + host("inspector_width");
    let inspector = if window < fits { Inspector::Sheet } else { Inspector::Beside };
    let columns = if window < host("columns_stack_below") { Columns::Stacked } else { Columns::Two };
    Layout { sidebar: sidebar_mode, inspector, columns }
}

/// The sidebar: the project's name as a label, the places, and the First mate's presence at its foot, at the saved
/// width. Its right edge drags and steps between the limits, and each width it lands on is saved.
pub struct SidebarShell {
    width: f32,
    /// The app's directory, where the width is saved. With none, as in the Design Lab, it lasts until the app quits.
    store: Option<PathBuf>,
    /// The pointer's x and the width when a drag began.
    drag: Option<(Pixels, f32)>,
    pub open: bool,
    pub mode: Sidebar,
    pub project: String,
    pub places: Vec<Place>,
    pub selected: String,
    pub slice: Slice,
    edge: FocusHandle,
    rows: Vec<FocusHandle>,
}

impl SidebarShell {
    pub fn new(workspace: &Workspace, selected: &str, slice: Slice, store: Option<PathBuf>, cx: &mut Context<Self>) -> Self {
        let width = store.as_deref().map_or(host("sidebar_width"), saved_width);
        Self {
            width,
            store,
            drag: None,
            open: true,
            mode: Sidebar::Inline,
            project: workspace.project.clone(),
            places: workspace.places.clone(),
            selected: selected.to_owned(),
            slice,
            edge: cx.focus_handle(),
            rows: workspace.places.iter().map(|_| cx.focus_handle()).collect(),
        }
    }

    pub fn width(&self) -> f32 {
        self.width
    }

    pub fn edge(&self) -> &FocusHandle {
        &self.edge
    }

    /// Sets the width, kept to the limits, and saves it where there is somewhere to save it.
    pub fn set_width(&mut self, width: f32, cx: &mut Context<Self>) {
        self.width = clamp_width(width);
        if self.drag.is_none() {
            self.save();
        }
        cx.notify();
    }

    /// Holds a drag in progress at `width`, as a scripted shot does.
    pub fn hold_drag(&mut self, width: f32, cx: &mut Context<Self>) {
        self.drag = Some((Pixels::ZERO, self.width));
        self.width = clamp_width(width);
        cx.notify();
    }

    pub fn toggle(&mut self, cx: &mut Context<Self>) {
        self.open = !self.open;
        cx.notify();
    }

    fn save(&self) {
        if let Some(dir) = &self.store {
            // A width that can't be saved still applies for this run.
            let _ = save_width(dir, self.width);
        }
    }

    fn step(&mut self, by: f32, cx: &mut Context<Self>) {
        self.set_width(self.width + by * STEP, cx);
    }

    fn pointer_moved(&mut self, x: Pixels, cx: &mut Context<Self>) {
        if let Some((from, width)) = self.drag {
            self.width = clamp_width(width + f32::from(x - from));
            cx.notify();
        }
    }

    fn pointer_up(&mut self, cx: &mut Context<Self>) {
        if self.drag.take().is_some() {
            self.save();
            cx.notify();
        }
    }

    /// The right edge: a 1pt line in the registry's hit area, which the pointer drags and Left and Right Arrow step.
    fn resize_edge(&self, theme: &ThemeSnapshot, window: &Window, cx: &mut Context<Self>) -> Labelled {
        let focused = self.edge.is_focused(window);
        let active = focused || self.drag.is_some();
        let (wider, narrower, focus) = (cx.entity().downgrade(), cx.entity().downgrade(), self.edge.clone());
        let line = div().w(theme.layout("hairline")).h_full().map(|line| match active {
            true => line.bg(theme.color("primary")),
            false => line.bg(theme.color("divider")).group_hover("sidebar-edge", |style| style.bg(theme.color("primary"))),
        });
        let hit = theme.layout("resize_hit_min");
        let edge = div().id("sidebar-edge").debug_selector(|| "sidebar-edge".into()).group("sidebar-edge")
            .track_focus(&self.edge).tab_stop(true)
            .aria_orientation(Orientation::Vertical)
            .aria_numeric_value(f64::from(self.width))
            .aria_min_numeric_value(f64::from(host("sidebar_min_width")))
            .aria_max_numeric_value(f64::from(host("sidebar_max_width")))
            .aria_numeric_value_step(f64::from(STEP))
            .aria_description("Left and Right Arrow make the sidebar narrower or wider.")
            .on_a11y_action(AccessibleAction::Increment, move |_, _, cx| {
                wider.update(cx, |shell, cx| shell.step(1., cx)).ok();
            })
            .on_a11y_action(AccessibleAction::Decrement, move |_, _, cx| {
                narrower.update(cx, |shell, cx| shell.step(-1., cx)).ok();
            })
            .absolute().top_0().bottom_0().right(-(hit / 2.)).w(hit).flex().justify_center().cursor_col_resize()
            .on_mouse_down(MouseButton::Left, cx.listener(move |shell, event: &MouseDownEvent, window, cx| {
                shell.drag = Some((event.position.x, shell.width));
                window.focus(&focus, cx);
                cx.stop_propagation();
                cx.notify();
            }))
            .on_key_down(cx.listener(|shell, event: &KeyDownEvent, _, cx| {
                let by = match event.keystroke.key.as_str() {
                    "left" => -1.,
                    "right" => 1.,
                    _ => return,
                };
                shell.step(by, cx);
                cx.stop_propagation();
            }))
            .child(line)
            .children(focused.then(|| ring(theme)));
        labelled(edge, Role::Splitter, "Resize sidebar")
    }
}

/// How far one press of Left or Right Arrow moves the sidebar's edge: the spacing scale's 8.
const STEP: f32 = 8.;

impl Render for SidebarShell {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        if !self.open {
            return div().into_any_element();
        }
        let project = div().flex().flex_col().px(theme.space("3")).py(theme.space("2"))
            .child(theme.text("mono-sm").apply(div()).text_color(theme.color("ink-secondary")).child("PROJECT"))
            .child(theme.text("body-md").apply(div()).truncate().text_color(theme.color("on-sidebar")).child(self.project.clone()));
        let rows = self.places.iter().zip(&self.rows)
            .map(|(place, focus)| nav_row(place, place.id == self.selected, focus, Pointer::Away, None, window, &theme));
        let places = labelled(div().id("sidebar.places").flex().flex_col().gap(theme.space("1")).children(rows), Role::List, "Places");
        // While a drag is held, the pointer is followed anywhere in the window.
        let follow = self.drag.is_some().then(|| {
            let (moved, released) = (cx.entity().downgrade(), cx.entity().downgrade());
            canvas(|_, _, _| (), move |_, _, window, _| {
                window.on_mouse_event(move |event: &MouseMoveEvent, _, _, cx| {
                    moved.update(cx, |shell, cx| shell.pointer_moved(event.position.x, cx)).ok();
                });
                window.on_mouse_event(move |event: &MouseUpEvent, _, _, cx| {
                    if event.button == MouseButton::Left {
                        released.update(cx, |shell, cx| shell.pointer_up(cx)).ok();
                    }
                });
            }).absolute().size_0()
        });
        let edge = self.resize_edge(&theme, window, cx);
        let shell = div().id("sidebar-shell").debug_selector(|| "sidebar-shell".into()).relative().flex_none().h_full()
            .w(px(self.width)).flex().flex_col().gap(theme.space("4")).p(theme.space("3")).bg(theme.color("sidebar"))
            .when(self.mode == Sidebar::Overlay, |shell| shell.absolute().top_0().left_0().bottom_0())
            .child(project)
            .child(places)
            .child(div().flex_1())
            .child(presence_card(&self.slice, &theme, cx.reduce_motion()))
            .child(edge)
            .children(follow);
        labelled(shell, Role::Navigation, "Sidebar").into_any_element()
    }
}

/// The top bar's focusable controls.
pub struct TopBarFocus {
    pub toggle: FocusHandle,
    pub customise: FocusHandle,
}

impl TopBarFocus {
    pub fn new(cx: &mut App) -> Self {
        Self { toggle: cx.focus_handle(), customise: cx.focus_handle() }
    }
}

/// What the top bar shows, and what its two live buttons do.
pub struct TopBarState {
    pub sidebar_open: bool,
    pub customising: bool,
    /// While the fixture feed drives the window.
    pub fixture: bool,
    pub toggle: Option<Run>,
    pub customise: Option<Run>,
}

/// The top bar: ☰, the crumbs as text, then the search field, the fixture marker, Customize blocks and Delegate Step.
/// It is `control_height_standard` tall inside the 8pt inset above and below: the navigation shell's 48pt project bar.
pub fn top_bar(workspace: &Workspace, focus: &TopBarFocus, state: TopBarState, window: &Window, theme: &ThemeSnapshot) -> Labelled {
    let TopBarState { sidebar_open, customising, fixture, toggle, customise } = state;
    let mut menu = button("top-bar.sidebar", "☰", &focus.toggle, Look::Quiet, window, theme)
        .aria_expanded(sidebar_open).aria_keyshortcuts("Command+Backslash");
    if let Some(toggle) = toggle {
        menu = menu.on_click(move |_, window, cx| toggle(window, cx));
    }
    let look = if customising { Look::On } else { Look::Quiet };
    let mut blocks = button("top-bar.customise", "Customize blocks", &focus.customise, look, window, theme)
        .aria_toggled(if customising { Toggled::True } else { Toggled::False });
    if let Some(customise) = customise {
        blocks = blocks.on_click(move |_, window, cx| customise(window, cx));
    }
    let voyage = format!("Voyage · {}", workspace.voyage.name);
    let crumbs = [workspace.app.as_str(), workspace.project.as_str(), voyage.as_str()];
    let crumb_row = crumbs.iter().enumerate().fold(div().flex().items_center().gap(theme.space("2")).min_w_0(), |row, (at, crumb)| {
        let ink = if at == 1 { "ink-secondary" } else { "ink-primary" };
        let words = theme.text("body-md").apply(div()).flex_none().text_color(theme.color(ink))
            .when(at == 0, |words| words.font_weight(gpui::FontWeight::SEMIBOLD)).child(crumb.to_string());
        let row = if at > 0 { row.child(theme.text("body-md").apply(div()).text_color(theme.color("ink-muted")).child("/")) } else { row };
        row.child(words)
    });
    let left = div().flex().items_center().gap(theme.space("4")).min_w_0()
        .child(labelled(menu, Role::Button, "Sidebar"))
        .child(labelled(div().id("top-bar.crumbs").child(crumb_row), Role::Group, crumbs.join(" / ")));
    let right = div().flex().flex_none().items_center().gap(theme.space("2"))
        .child(search_field(theme))
        .children(fixture.then(|| labelled(div().id("top-bar.fixture").child(chip("Fixture", "elevated", theme)), Role::Status, "Fixture feed")))
        .child(labelled(blocks, Role::Button, "Customize blocks"))
        .child(disabled_button("top-bar.delegate", "Delegate Step", "Delegating needs Marlotte's Fleet.", theme));
    let bar = div().id("top-bar").debug_selector(|| "top-bar".into()).flex().flex_none().items_center().justify_between()
        .gap(theme.space("4")).w_full().px(theme.space("4")).py(theme.space("2")).bg(theme.color("window"))
        .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(left.h(theme.layout("control_height_standard")))
        .child(right);
    labelled(bar, Role::Banner, "Top bar")
}

/// Search and commands, disabled until the command palette: no tab stop, and its description says why.
pub fn search_field(theme: &ThemeSnapshot) -> Labelled {
    let ink = theme.color("disabled-ink");
    let keycap = theme.text("mono-sm").apply(div()).flex_none().px(theme.space("1")).rounded(theme.length("radius-xs"))
        .border(theme.layout("hairline")).border_color(theme.color("divider")).text_color(ink).child("⌘K");
    let field = div().id("search-field").debug_selector(|| "search-field".into()).flex().flex_none().items_center()
        .gap(theme.space("2")).h(theme.layout("control_height_compact")).px(theme.space("3")).rounded(theme.length("radius-xs"))
        .bg(theme.color("disabled-surface")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .aria_placeholder("Search & commands").aria_description("Search arrives with the command palette.")
        .child(theme.text("body-sm").apply(div()).text_color(ink).child("⌕"))
        .child(theme.text("body-sm").apply(div()).text_color(ink).child("Search & commands"))
        .child(keycap);
    labelled(field, Role::SearchInput, "Search & commands")
}

/// The Voyage's eyebrow, its title and the rule under them. 10B places no atmosphere slot here (the scope's
/// decision 1), so there is nothing to collapse: the header takes no room for one.
pub fn voyage_header(workspace: &Workspace, theme: &ThemeSnapshot) -> Labelled {
    let voyage = &workspace.voyage;
    let eyebrow = format!("Voyage · {} · {}", voyage.code, voyage.name).to_uppercase();
    let title = div().id("voyage-header.title").child(theme.text("headline-lg").apply(div()).text_color(theme.color("ink-primary"))
        .child(voyage.title.clone())).aria_level(1);
    let header = div().id("voyage-header").debug_selector(|| "voyage-header".into()).flex().flex_col().gap(theme.space("1"))
        .pb(theme.space("4")).border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(theme.text("mono-sm").apply(div()).text_color(theme.color("primary")).child(eyebrow))
        .child(labelled(title, Role::Heading, voyage.title.clone()));
    labelled(header, Role::Group, format!("Voyage {}, {}", voyage.code, voyage.name))
}

/// What the presence card says: the state word after the role's name, and the line under it. Only what Fleet said:
/// with no `crew.presence` yet, the role's name alone.
pub fn presence_words(slice: &Slice) -> (Option<&'static str>, Option<String>) {
    let presence = slice.presence.as_ref().map(|view| &view.presence);
    let refs = |refs: &[Ref]| {
        let labels: Vec<String> = refs.iter().map(Ref::label).collect();
        match labels.split_last() {
            Some((last, rest)) if !rest.is_empty() => format!("{} & {last}", rest.join(", ")),
            _ => labels.concat(),
        }
    };
    match slice.presence_state() {
        "idle" => (Some("Idle"), None),
        "working" => (Some("Working"), presence.filter(|p| !p.tracking.is_empty()).map(|p| format!("Tracking {}", refs(&p.tracking)))),
        "waiting-for-you" => (Some("Waiting for you"), presence.and_then(|p| p.on.as_ref()).map(Ref::label)),
        "offline" => (Some("Offline"), presence.and_then(|p| p.last_seen.as_deref()).map(|at| format!("Last seen {}", clock(at)))),
        _ => (None, None),
    }
}

/// The First mate's presence, as Fleet last said it: the avatar, the role's name and state word, and a line under
/// them. Offline draws the shared offline chip in place of the word, and the avatar neutral. Both lines wrap rather
/// than truncate: "First mate · Waiting for you" is wider than the card at the default sidebar width.
pub fn presence_card(slice: &Slice, theme: &ThemeSnapshot, reduce_motion: bool) -> Labelled {
    let role = "first-mate";
    let name = &registry().crew.roles[role].name;
    let state = slice.presence_state();
    let (word, line) = presence_words(slice);
    let pose = if state == "working" { "working" } else { "neutral" };
    let offline = state == "offline";
    let heading = match word {
        Some(word) if !offline => format!("{name} · {word}"),
        _ => name.clone(),
    };
    let first = div().flex().items_center().gap(theme.space("2")).min_w_0()
        .child(theme.text("body-md").apply(div()).min_w_0().text_color(theme.color("ink-primary")).child(heading))
        .children(offline.then(|| state_chip(&State::Offline, theme)));
    let text = div().flex_1().min_w_0().flex().flex_col().child(first).children(line.clone().map(|line| {
        theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary")).child(line)
    }));
    let card = div().id("presence-card").debug_selector(|| "presence-card".into()).flex().items_center().gap(theme.space("3"))
        .p(theme.space("3")).rounded(theme.length("radius-md")).bg(theme.color("card"))
        .border(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(avatar_at(role, pose, AVATAR, theme, reduce_motion))
        .child(text);
    let spoken = [Some(name.clone()), word.map(str::to_owned), line].into_iter().flatten().collect::<Vec<_>>().join(", ");
    labelled(card, Role::Status, spoken)
}

/// The presence card's avatar: the portrait set's 32pt side.
const AVATAR: f32 = 32.;
