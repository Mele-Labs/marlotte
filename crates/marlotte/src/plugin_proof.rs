//! The plugin host's proof: two plugins and a page of their blocks. Fleet checks registers `check-run`, a kind the
//! host draws whole from its render description. Stitch Sync registers `contrast-audit`, which adds one bounded
//! custom view, a contrast matrix whose keys and pointer sweep are its own. The toolbar turns a plugin off, fails
//! it, and picks the shared state a fixture shows, so each can be seen drawn in place.

use gpui::{div, prelude::*, px, AnyView, App, Context, Entity, FocusHandle, Hsla, KeyDownEvent, MouseButton, MouseDownEvent, MouseMoveEvent, Role, Rgba, Window};
use serde_json::Value;

use crate::labels::{label_root, labelled};
use crate::plugin_host::page::Page;
use crate::plugin_host::{self, manifest, register, Plugin, Plugins, Refusal, Status};
use crate::shared_states::{ring_around, tab_root, Outcome, OUTCOMES};
use crate::theme::{self, ThemeSnapshot};

pub const STITCH: &str = "stitch.sync";
pub const FLEET: &str = "fleet.checks";
pub const STITCH_MANIFEST: &str = include_str!("../design/fixtures/plugin-host/stitch-sync.json");
pub const FLEET_MANIFEST: &str = include_str!("../design/fixtures/plugin-host/fleet-checks.json");
pub const PAGE: &str = include_str!("../design/fixtures/plugin-host/page.json");
/// The place of the contrast audit, the block with a custom view.
pub const AUDIT: usize = 1;

/// Registers Fleet checks and Stitch Sync.
pub fn install(cx: &mut App) -> Result<(), Refusal> {
    register(Plugin { manifest: manifest(FLEET_MANIFEST)?, view: None }, cx)?;
    register(Plugin { manifest: manifest(STITCH_MANIFEST)?, view: Some(matrix) }, cx)
}

pub fn page_specs() -> Vec<Value> {
    serde_json::from_str(PAGE).expect("the plugin host page fixture is JSON")
}

/// The same blocks in two columns: the two check runs on the left, the audit on the right.
pub fn column_specs() -> Vec<Value> {
    let mut specs = page_specs();
    for spec in &mut specs {
        let (column, index) = match spec["instance_id"].as_str() {
            Some("harbor.checks.pack-import") => ("left", 0),
            Some("harbor.audit.midnight-contrast") => ("right", 0),
            _ => ("left", 1),
        };
        let placement = &mut spec["extensions"][plugin_host::HOST_NS]["placement"];
        placement["column"] = column.into();
        placement["index"] = index.into();
    }
    specs
}

/// Stitch Sync's custom view: ink roles down, surfaces across, each cell the pair's contrast in the current theme.
/// Arrow keys move the cursor; a pointer sweep selects a range of cells.
pub struct Matrix {
    inks: Vec<String>,
    surfaces: Vec<String>,
    pub cursor: (usize, usize),
    pub sweep: Option<((usize, usize), (usize, usize))>,
    sweeping: bool,
    focus: FocusHandle,
    scope: theme::Scope,
}

fn matrix(fields: &Value, focus: FocusHandle, scope: theme::Scope, cx: &mut App) -> Result<AnyView, String> {
    let names = |key: &str| -> Result<Vec<String>, String> {
        let names: Vec<String> = fields[key].as_array().ok_or(format!("fields.{key} is not a list"))?
            .iter().filter_map(|name| name.as_str().map(str::to_owned)).collect();
        if names.is_empty() { Err(format!("fields.{key} is empty")) } else { Ok(names) }
    };
    let (inks, surfaces) = (names("inks")?, names("surfaces")?);
    Ok(cx.new(|_| Matrix { inks, surfaces, cursor: (0, 0), sweep: None, sweeping: false, focus, scope }).into())
}

fn luminance(color: Hsla) -> f32 {
    let Rgba { r, g, b, .. } = color.to_rgb();
    let linear = |c: f32| if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) };
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

fn contrast(a: Hsla, b: Hsla) -> f32 {
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

impl Matrix {
    fn on_key(&mut self, event: &KeyDownEvent, _: &mut Window, cx: &mut Context<Self>) {
        let (row, col) = self.cursor;
        self.cursor = match event.keystroke.key.as_str() {
            "up" => (row.saturating_sub(1), col),
            "down" => ((row + 1).min(self.inks.len() - 1), col),
            "left" => (row, col.saturating_sub(1)),
            "right" => (row, (col + 1).min(self.surfaces.len() - 1)),
            _ => return,
        };
        cx.stop_propagation();
        cx.notify();
    }

    fn swept(&self, cell: (usize, usize)) -> bool {
        self.sweep.is_some_and(|(a, b)| {
            (a.0.min(b.0)..=a.0.max(b.0)).contains(&cell.0) && (a.1.min(b.1)..=a.1.max(b.1)).contains(&cell.1)
        })
    }
}

impl Render for Matrix {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        let focused = self.focus.is_focused(window);
        let min = crate::theme::registry::registry().host.accessibility.min_text_contrast;
        // Every column is at least as wide as its longest ink name, so the columns line up and a narrow block scrolls
        // the matrix sideways rather than squeezing it.
        let column = theme.space("12") * 2.;
        let head = |text: String| theme.text("mono-sm").apply(div()).flex_1().min_w(column).text_color(theme.color("ink-muted")).child(text);
        let rows = self.inks.iter().enumerate().map(|(row, ink)| {
            let cells = self.surfaces.iter().enumerate().map(|(col, surface)| {
                let ratio = contrast(theme.color(ink), theme.color(surface));
                let cursor = focused && self.cursor == (row, col);
                let cell = div().id(("cell", row * self.surfaces.len() + col)).debug_selector(|| format!("cell-{row}-{col}"))
                    .flex_1().min_w(column).flex().items_center().gap(theme.space("2")).h(theme.space("8")).px(theme.space("2"))
                    .rounded(theme.length("radius-xs")).bg(theme.color(surface))
                    .border(theme.focus_width())
                    .border_color(theme.color(if cursor { "focus" } else if self.swept((row, col)) { "primary" } else { surface }))
                    .on_mouse_down(MouseButton::Left, cx.listener(move |matrix, _: &MouseDownEvent, _, cx| {
                        matrix.sweep = Some(((row, col), (row, col)));
                        matrix.sweeping = true;
                        cx.notify();
                    }))
                    .on_mouse_move(cx.listener(move |matrix, event: &MouseMoveEvent, _, cx| {
                        if let (true, Some((start, _))) = (matrix.sweeping && event.dragging(), matrix.sweep) {
                            matrix.sweep = Some((start, (row, col)));
                            cx.notify();
                        }
                    }))
                    .child(theme.text("label-md").apply(div()).text_color(theme.color(ink)).child("Aa"))
                    .child(theme.text("mono-sm").apply(div()).text_color(theme.color(if ratio >= min { ink } else { "failure" }))
                        .child(format!("{ratio:.1}")));
                labelled(cell, Role::Cell, format!("{ink} on {surface}, {ratio:.1} to 1"))
            });
            div().flex().items_center().gap(theme.space("1"))
                .child(head(ink.clone()))
                .children(cells)
        });
        let (row, col) = self.cursor;
        let pair = format!("{} on {}", self.inks[row], self.surfaces[col]);
        let swept = self.sweep.map_or(0, |(a, b)| (a.0.abs_diff(b.0) + 1) * (a.1.abs_diff(b.1) + 1));
        div().id("contrast-matrix").track_focus(&self.focus).min_w_full().h_full().flex().flex_col().gap(theme.space("1")).p(theme.space("2"))
            .on_key_down(cx.listener(Self::on_key))
            .on_mouse_up(MouseButton::Left, cx.listener(|matrix, _, _, cx| {
                matrix.sweeping = false;
                cx.notify();
            }))
            .child(div().flex().gap(theme.space("1")).child(head(String::new()))
                .children(self.surfaces.iter().map(|surface| head(surface.clone()))))
            .children(rows)
            .child(theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary"))
                .child(format!("{pair} · {swept} selected")))
    }
}

/// The proof's window: a toolbar of plugin controls over the page.
pub struct PluginProof {
    pub page: Entity<Page>,
    /// The toolbar's tab stops, in the order it draws them: toggle, fail, fixture, undo.
    pub tools: [FocusHandle; 4],
}

impl PluginProof {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let tools = std::array::from_fn(|_| cx.focus_handle().tab_stop(true));
        Self { page: cx.new(|cx| Page::new(page_specs(), cx)), tools }
    }

    /// The fixture outcome after the audit's current one, ending on none.
    fn next_outcome(&self, cx: &mut Context<Self>) {
        let current = self.page.read(cx).blocks[AUDIT].read(cx).outcome;
        let next = match current {
            None => Some(OUTCOMES[0]),
            Some(outcome) => OUTCOMES.iter().skip_while(|known| **known != outcome).nth(1).copied(),
        };
        self.page.update(cx, |page, cx| page.set_outcome(AUDIT, next, cx));
    }
}

/// A toolbar control: a tab stop that draws its focus ring while focused.
fn tool(id: &'static str, words: String, focus: &FocusHandle, window: &Window, theme: &ThemeSnapshot) -> gpui::Stateful<gpui::Div> {
    theme.text("label-md").apply(div().id(id)).track_focus(focus)
        .relative().flex().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-xs")).bg(theme.color("elevated")).text_color(theme.color("on-elevated"))
        .hover(|style| style.bg(theme.color("hover")))
        .active(|style| style.bg(theme.color("pressed")))
        .child(words)
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-xs"), theme).debug_selector(|| "tool-ring".into())))
}

fn outcome_words(outcome: Option<Outcome>) -> &'static str {
    match outcome {
        None => "None",
        Some(Outcome::Unavailable) => "Unavailable",
        Some(Outcome::Disabled) => "Disabled",
        Some(Outcome::Offline) => "Offline",
        Some(Outcome::Repair) => "Repair",
        Some(Outcome::Loading) => "Loading",
        Some(Outcome::Error) => "Error",
    }
}

impl Render for PluginProof {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let [toggle_focus, fail_focus, fixture_focus, undo_focus] = &self.tools;
        let status = cx.try_global::<Plugins>().and_then(|plugins| plugins.status(STITCH)).cloned();
        let outcome = self.page.read(cx).blocks[AUDIT].read(cx).outcome;
        let toggle = match status {
            Some(Status::Enabled) => "Turn off Stitch Sync",
            _ => "Turn on Stitch Sync",
        };
        let tools = [
            labelled(tool("toggle", toggle.into(), toggle_focus, window, &theme).on_click(cx.listener(|_, _, _, cx| {
                let enabled = cx.try_global::<Plugins>().and_then(|plugins| plugins.status(STITCH)) == Some(&Status::Enabled);
                plugin_host::set_enabled(STITCH, !enabled, cx);
            })), Role::Button, toggle),
            labelled(tool("fail", "Fail Stitch Sync".into(), fail_focus, window, &theme).on_click(cx.listener(|_, _, _, cx| {
                plugin_host::fail(STITCH, "Worker exited after a 30 s timeout", cx);
            })), Role::Button, "Fail Stitch Sync"),
            labelled(tool("fixture", format!("Audit fixture: {}", outcome_words(outcome)), fixture_focus, window, &theme)
                .on_click(cx.listener(|proof, _, _, cx| proof.next_outcome(cx))), Role::Button, "Next audit fixture"),
            labelled(tool("undo", "Undo".into(), undo_focus, window, &theme)
                .on_click(cx.listener(|proof, _, _, cx| proof.page.update(cx, |page, cx| page.undo(cx)))), Role::Button, "Undo"),
        ];
        let toolbar = div().flex().flex_none().items_center().gap(theme.space("2")).px(theme.space("6")).py(theme.space("3"))
            .bg(theme.color("sidebar")).border_b(theme.layout("hairline")).border_color(theme.color("divider"))
            .child(theme.text("title-md").apply(div()).text_color(theme.color("on-sidebar")).mr(theme.space("4")).child("Plugin host proof"))
            .children(tools);
        label_root(tab_root(div()).size_full().flex().flex_col().bg(theme.color("window")).font_family(theme.family("body"))
            .child(toolbar)
            .child(div().flex_1().min_h(px(0.)).child(self.page.clone())))
    }
}

#[cfg(test)]
mod tests;
