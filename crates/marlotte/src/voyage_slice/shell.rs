//! The workspace's shell: the sidebar with its saved width and resize edge, the top bar, the disabled search field,
//! the Voyage header and the First mate's presence card. Where the sidebar, the inspector and the columns go at a
//! window width is ledger v19 D5's, with the limits and breakpoints as registry layout roles.

use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;
use std::{fs, io};

use gpui::{
    actions, canvas, div, prelude::*, px, AccessibleAction, AnyView, App, Context, FocusHandle, FontWeight, KeyBinding, KeyDownEvent,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, Orientation, Pixels, Role, Toggled, Window,
};
use serde::{Deserialize, Serialize};

use super::rows::{nav_row, Pointer};
use super::workspace::{Place, Workspace};
use super::Slice;
use crate::fleet::wire::{clock, Ref};
use crate::glyphs::{glyph, Glyph};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{
    button, chip, disabled_button, dismiss_layer, icon_button, inert, keycap, menu, menu_below, ring, state_chip, with_tip,
    Look, MenuItem, Run, State,
};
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
pub struct Layout {
    pub sidebar: Sidebar,
    pub inspector: Inspector,
}

/// Where each part goes in a window `window` points wide with the sidebar at `sidebar` points. The page stacks its
/// columns by the width it has left for them, so the window says nothing of them.
pub fn layout_at(window: f32, sidebar: f32) -> Layout {
    let sidebar_mode = if window < host("sidebar_overlay_below") { Sidebar::Overlay } else { Sidebar::Inline };
    // The overlay draws over the content and takes no layout width, so only an inline sidebar counts.
    let beside = if sidebar_mode == Sidebar::Inline { sidebar } else { 0. };
    let fits = beside + host("content_min_width") + host("inspector_width");
    let inspector = if window < fits { Inspector::Sheet } else { Inspector::Beside };
    Layout { sidebar: sidebar_mode, inspector }
}

/// The sidebar: the project's name as a label, the places, and the First mate's presence at its foot, at the saved
/// width. Its right edge drags and steps between the limits, and each width it lands on is saved.
///
/// As an overlay it lies over the content on the `elevated` fill, edged on its right by the divider, with no shadow and
/// no scrim. Opening it focuses the selected place; Escape or a press on the content closes it and returns focus to
/// the control that opened it. Its parent is `relative` and draws it after the content, and puts the content in a
/// later tab group, so the overlay's places follow the top bar in tab order.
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
    /// Where focus goes when the overlay closes: the control that opens it.
    return_to: Option<FocusHandle>,
    /// What it draws under: the app's appearance, or the Design Lab's preview.
    pub scope: theme::Scope,
    /// Another context's list, drawn in place of the project, its places and the presence card: the Engine Room's
    /// items or the Design Lab's catalogue. With none, Above Deck's.
    pub content: Option<AnyView>,
    /// Drawn at the foot in every context, below the presence card where there is one, as a build strip is.
    pub foot: Option<AnyView>,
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
            edge: cx.focus_handle().tab_stop(true),
            rows: workspace.places.iter().map(|_| cx.focus_handle().tab_stop(true)).collect(),
            return_to: None,
            scope: theme::Scope::App,
            content: None,
            foot: None,
        }
    }

    /// Where focus goes when the overlay closes.
    pub fn return_focus_to(&mut self, focus: FocusHandle) {
        self.return_to = Some(focus);
    }

    /// The selected place's tab stop.
    pub fn selected_row(&self) -> Option<&FocusHandle> {
        self.places.iter().position(|place| place.id == self.selected && place.enabled).map(|at| &self.rows[at])
    }

    /// Lays the sidebar out for a window `width` points wide: inline, or an overlay below `sidebar_overlay_below`.
    /// Moving between the two opens it inline and closes it as an overlay.
    pub fn fit(&mut self, width: f32) {
        let mode = layout_at(width, self.width).sidebar;
        if mode != self.mode {
            self.mode = mode;
            self.open = mode == Sidebar::Inline;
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

    pub fn toggle(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.set_open(!self.open, window, cx);
    }

    /// Opens or closes the sidebar. The overlay takes focus to the selected place as it opens, and gives it back to
    /// the control that opened it as it closes.
    pub fn set_open(&mut self, open: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.open = open;
        if self.mode == Sidebar::Overlay {
            let focus = if open { self.selected_row() } else { self.return_to.as_ref() };
            if let Some(focus) = focus {
                window.focus(focus, cx);
            }
        }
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
        let theme = self.scope.theme(cx);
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
        let overlay = self.mode == Sidebar::Overlay;
        // The overlay is the flat `elevated` fill (ledger v21); its right edge's line is the divider.
        let shell = div().id("sidebar-shell").debug_selector(|| "sidebar-shell".into()).relative().flex_none().h_full()
            .w(px(self.width)).flex().flex_col().gap(theme.space("4")).p(theme.space("3"))
            .bg(theme.color(if overlay { "elevated" } else { "sidebar" }))
            .when(overlay, |shell| shell.absolute().top_0().left_0().bottom_0().occlude()
                .on_key_down(cx.listener(|shell, event: &KeyDownEvent, window, cx| {
                    if event.keystroke.key == "escape" {
                        shell.set_open(false, window, cx);
                        cx.stop_propagation();
                    }
                })))
            .map(|shell| match &self.content {
                Some(content) => shell.child(div().flex_1().min_h_0().flex().flex_col().child(content.clone())),
                None => shell.child(project).child(places).child(div().flex_1())
                    .child(presence_card(&self.slice, &theme, theme.reduce_motion(cx))),
            })
            .children(self.foot.clone())
            .child(edge)
            .children(follow);
        let shell = labelled(shell, Role::Navigation, "Sidebar");
        if !overlay {
            return shell.into_any_element();
        }
        // A press anywhere on the content closes the overlay. The catcher is clear: nothing under it dims.
        let catcher = div().id("sidebar-dismiss").debug_selector(|| "sidebar-dismiss".into()).absolute().inset_0().occlude()
            .on_mouse_down(MouseButton::Left, cx.listener(|shell, _: &MouseDownEvent, window, cx| {
                shell.set_open(false, window, cx);
                cx.stop_propagation();
            }));
        div().absolute().inset_0().child(catcher).child(shell).into_any_element()
    }
}

/// The top bar's focusable controls.
pub struct TopBarFocus {
    pub toggle: FocusHandle,
    pub customise: FocusHandle,
    pub more: FocusHandle,
    /// Customize blocks, in More's menu.
    pub menu_customise: FocusHandle,
}

impl TopBarFocus {
    pub fn new(cx: &mut App) -> Self {
        let [toggle, customise, more, menu_customise] = std::array::from_fn(|_| cx.focus_handle().tab_stop(true));
        Self { toggle, customise, more, menu_customise }
    }
}

/// The least the Voyage crumb narrows to in the compact top bar before Marlotte gives way: room for "Voyage · G…".
pub const VOYAGE_CRUMB_MIN: f32 = 96.;

const SEARCH_WHY: &str = "Search arrives with the command palette.";
const DELEGATE_WHY: &str = "Delegating isn't in this build.";

/// What the top bar shows, and what its live buttons do.
pub struct TopBarState {
    /// The bar's width in points, which decides what folds away.
    pub width: f32,
    pub sidebar_open: bool,
    pub customising: bool,
    /// While the fixture feed drives the window.
    pub fixture: bool,
    /// Whether More's menu is open.
    pub more_open: bool,
    pub toggle: Option<Run>,
    pub customise: Option<Run>,
    /// Opens or closes More's menu. The caller moves focus into the menu as it opens.
    pub more: Option<Run>,
}

/// The top bar: ☰, the crumbs as text, then the search field, the fixture marker, Customize blocks and Delegate Step.
/// It is `control_height_standard` tall inside the 8pt inset above and below: the navigation shell's 48pt project bar.
///
/// Narrower, nothing overlaps: the project and Voyage crumbs ellipsize (Marlotte stays) and the crumbs clip, so ☰ is
/// always whole and first. Below `sidebar_overlay_below` the search field becomes its ⌕ button. Below
/// `top_bar_compact_below` Customize blocks and Delegate Step move into More's menu, and the project crumb goes, so
/// the current place reads: the Voyage crumb keeps [`VOYAGE_CRUMB_MIN`], and Marlotte gives way whole, with its "/",
/// before the Voyage narrows past it.
pub fn top_bar(workspace: &Workspace, focus: &TopBarFocus, state: TopBarState, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let TopBarState { width, sidebar_open, customising, fixture, more_open, toggle, customise, more } = state;
    let mut sidebar = icon_button("top-bar.sidebar", Glyph::Sidebar, &focus.toggle, Look::Quiet, window, theme)
        .aria_expanded(sidebar_open).aria_keyshortcuts("Command+Backslash");
    if let Some(toggle) = toggle {
        sidebar = sidebar.on_click(move |_, window, cx| toggle(window, cx));
    }
    let compact = width < host("top_bar_compact_below");
    let voyage = format!("Voyage · {}", workspace.voyage.name);
    let crumbs = [workspace.app.as_str(), workspace.project.as_str(), voyage.as_str()];
    let crumb = |words: &str, ink: &str| theme.text("body-md").apply(div()).text_color(theme.color(ink)).child(words.to_owned());
    let slash = || theme.text("body-md").apply(div()).flex_none().text_color(theme.color("ink-muted")).child("/");
    let marlotte = crumb(crumbs[0], "ink-primary").flex_none().font_weight(FontWeight::SEMIBOLD);
    let crumb_row = if compact {
        // Laid out from the right and wrapping onto a clipped second line: the Voyage, at its least, takes the line
        // first; Marlotte and its "/" follow whole or wrap out of sight; then the Voyage grows into what is left.
        let marlotte = div().debug_selector(|| "top-bar.crumb.app".into()).flex().flex_none().items_center()
            .gap(theme.space("2")).child(marlotte).child(slash());
        let voyage = crumb(crumbs[2], "ink-primary").debug_selector(|| "top-bar.crumb.voyage".into())
            .flex_basis(px(VOYAGE_CRUMB_MIN)).flex_grow(1.).min_w(px(VOYAGE_CRUMB_MIN)).truncate();
        div().flex().flex_row_reverse().flex_wrap().flex_1().items_center().gap(theme.space("2")).min_w_0()
            .h(theme.text("body-md").line_height).overflow_hidden()
            .child(voyage).child(marlotte)
    } else {
        // Marlotte stays whole; the project and Voyage crumbs ellipsize.
        div().flex().items_center().gap(theme.space("2")).min_w_0()
            .child(marlotte)
            .child(slash())
            .child(crumb(crumbs[1], "ink-secondary").debug_selector(|| "top-bar.crumb.project".into()).min_w_0().truncate())
            .child(slash())
            .child(crumb(crumbs[2], "ink-primary").debug_selector(|| "top-bar.crumb.voyage".into()).min_w_0().truncate())
    };
    let path = crumbs.join(" / ");
    // The crumbs clip, rather than the whole left group, so ☰'s focus ring is never cut.
    // The compact row measures the Voyage at its least, so there the crumbs take the bar's free width to grow into.
    let crumb_group = with_tip(div().id("top-bar.crumbs").debug_selector(|| "top-bar.crumbs".into()).flex().min_w_0().overflow_hidden(), path.clone(), theme)
        .when(compact, |group| group.flex_1()).child(crumb_row);
    let left = div().flex().items_center().gap(theme.space("4")).min_w_0().when(compact, |left| left.flex_1())
        .child(labelled(sidebar, Role::Button, "Sidebar"))
        .child(labelled(crumb_group, Role::Group, path));
    let search = if width < host("sidebar_overlay_below") { search_button(theme) } else { search_field(theme) };
    let nothing: Run = Rc::new(|_, _| {});
    let customise = customise.unwrap_or_else(|| nothing.clone());
    let right = div().flex().flex_none().items_center().gap(theme.space("2"))
        .child(search)
        .children(fixture.then(|| labelled(div().id("top-bar.fixture").child(chip("Fixture", "elevated", theme)), Role::Status, "Fixture feed")));
    let right = if compact {
        let more = more.unwrap_or(nothing);
        let (more_focus, shut) = (focus.more.clone(), more.clone());
        let close: Run = Rc::new(move |window, cx| {
            shut(window, cx);
            window.focus(&more_focus, cx);
        });
        right.child(more_button(focus, more_open, customising, customise, (more, close), window, theme))
    } else {
        let look = if customising { Look::On } else { Look::Quiet };
        let blocks = button("top-bar.customise", "Customize blocks", &focus.customise, look, window, theme)
            .aria_toggled(if customising { Toggled::True } else { Toggled::False })
            .on_click(move |_, window, cx| customise(window, cx));
        right.child(labelled(blocks, Role::Button, "Customize blocks"))
            .child(disabled_button("top-bar.delegate", "Delegate Step", DELEGATE_WHY, theme))
    };
    let bar = div().id("top-bar").debug_selector(|| "top-bar".into()).flex().flex_none().items_center().justify_between()
        .gap(theme.space("4")).w_full().px(theme.space("4")).py(theme.space("2")).bg(theme.color("window"))
        .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(left.h(theme.layout("control_height_standard")))
        .child(right);
    labelled(bar, Role::Banner, "Top bar")
}

/// More, and its menu while open: Customize blocks as a toggle, and Delegate Step with its reason. A press on More
/// runs `toggle`; `close` closes the menu and returns focus to More, and a press outside the menu, Escape, or choosing
/// an item runs it. While the menu is open the press outside lands on its dismiss layer, not on More.
fn more_button(
    focus: &TopBarFocus,
    open: bool,
    customising: bool,
    customise: Run,
    (toggle, close): (Run, Run),
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
) -> impl IntoElement {
    let look = if open { Look::Open } else { Look::Quiet };
    let more = button("top-bar.more", "More", &focus.more, look, window, theme).aria_expanded(open)
        .on_click(move |_, window, cx| toggle(window, cx));
    let chosen = {
        let close = close.clone();
        Rc::new(move |window: &mut Window, cx: &mut App| {
            customise(window, cx);
            close(window, cx);
        }) as Run
    };
    let items = vec![
        MenuItem { id: "top-bar.menu.customise".into(), words: "Customize blocks".into(), act: Ok((focus.menu_customise.clone(), chosen)), on: Some(customising) },
        MenuItem { id: "top-bar.menu.delegate".into(), words: "Delegate Step".into(), act: Err(DELEGATE_WHY.into()), on: None },
    ];
    div().relative().flex_none().child(labelled(more, Role::Button, "More")).when(open, |more| {
        more.child(dismiss_layer(close.clone(), window)).child(menu_below(menu("top-bar.menu", "More", items, close, window, theme), theme))
    })
}

/// Search and commands, disabled until the command palette: no tab stop, marked disabled, and its reason in its
/// description and the shared tooltip.
pub fn search_field(theme: &Arc<ThemeSnapshot>) -> Labelled {
    let ink = theme.color("disabled-ink");
    let field = div().id("search-field").debug_selector(|| "search-field".into()).flex().flex_none().items_center()
        .gap(theme.space("2")).h(theme.layout("control_height_compact")).px(theme.space("3")).rounded(theme.length("radius-xs"))
        .bg(theme.color("disabled-surface")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .aria_placeholder("Search & commands")
        .child(glyph(Glyph::Search, ink))
        .child(theme.text("body-sm").apply(div()).text_color(ink).child("Search & commands"))
        .child(keycap("⌘K", "disabled-ink", "divider", theme));
    inert(field, Role::SearchInput, "Search & commands", SEARCH_WHY, theme)
}

/// The search field folded to its ⌕ button, for a top bar narrower than `sidebar_overlay_below`: disabled as the field
/// is, for the same reason.
pub fn search_button(theme: &Arc<ThemeSnapshot>) -> Labelled {
    let side = theme.layout("control_height_compact");
    let button = div().id("search-button").debug_selector(|| "search-button".into()).flex().flex_none().items_center()
        .justify_center().size(side).rounded(theme.length("radius-xs"))
        .bg(theme.color("disabled-surface")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(glyph(Glyph::Search, theme.color("disabled-ink")));
    inert(button, Role::Button, "Search & commands", SEARCH_WHY, theme)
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
    // The "·" sits in the gap before the state word, outside the word's box. When a narrow card wraps the word onto its
    // own line, the "·" falls left of the heading, which clips it, so the wrapped word reads alone.
    let gap = theme.space("3");
    let separator = div().absolute().top_0().right_full().w(gap).flex().justify_center()
        .debug_selector(|| "presence-card.separator".into()).child("·");
    let heading = theme.text("body-md").apply(div()).flex().flex_wrap().gap_x(gap).min_w_0().overflow_hidden()
        .debug_selector(|| "presence-card.heading".into())
        .text_color(theme.color("ink-primary"))
        .child(name.clone())
        .children(word.filter(|_| !offline).map(|word| div().relative().min_w_0().child(word).child(separator)));
    let first = div().flex().items_center().gap(theme.space("2")).min_w_0()
        .child(heading)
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

/// The presence card's avatar, and the action card's: the portrait set's 32pt side.
pub const AVATAR: f32 = 32.;
