//! Marlotte's window: Above Deck, the Engine Room and the Design Lab in one shell, each keeping where it was left.
//! The Engine Room and the Lab are exposed in development builds, or where the person has turned the Design Lab
//! preview on in `previews.json`.

mod engine_room;
mod lab_nav;
pub mod router;
mod window;

use std::path::Path;

use gpui::{actions, point, px, size, App, AppContext, Bounds, KeyBinding, TitlebarOptions, WindowBounds, WindowHandle, WindowOptions};
use serde::Deserialize;

use crate::{plugin_proof, theme};
use crate::voyage_row_fixture::load_fonts;
use crate::voyage_slice::{composition, shell};
pub use window::AppWindow;

actions!(marlotte_app, [
    /// ⌥⌘↑: Above Deck, from the Engine Room or the Design Lab.
    GoAboveDeck,
    /// ⌥⌘↓: the Engine Room, from Above Deck.
    GoEngineRoom,
    /// ⌘F: the Design Lab's search.
    FindInLab,
    /// ⇧⌘F: the Design Lab's specimen across the whole window, and back.
    ToggleFullCanvas,
]);

pub fn bind_keys(cx: &mut App) {
    shell::bind_keys(cx);
    cx.bind_keys([
        KeyBinding::new("alt-cmd-up", GoAboveDeck, None),
        KeyBinding::new("alt-cmd-down", GoEngineRoom, None),
        KeyBinding::new("cmd-f", FindInLab, None),
        KeyBinding::new("shift-cmd-f", ToggleFullCanvas, None),
    ]);
}

/// The preview settings, beside the appearance preference in the app's directory.
pub const PREVIEWS: &str = "previews.json";

/// Features a person turns on before they ship.
#[derive(Deserialize, Default, Debug, PartialEq)]
pub struct Previews {
    #[serde(default)]
    pub design_lab: bool,
}

impl Previews {
    /// What `app_dir` says. With nothing saved, or a file that doesn't read, every preview is off.
    pub fn read(app_dir: &Path) -> Self {
        std::fs::read(app_dir.join(PREVIEWS)).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default()
    }
}

/// Whether the Engine Room and the Design Lab are reachable: always in a development build, and in a release where
/// the person turned the preview on.
pub fn exposed(previews: &Previews) -> bool {
    cfg!(debug_assertions) || previews.design_lab
}

/// The appearance from `app_dir`, then the plugins, kinds and fonts the window draws: with the Lab, the plugin
/// proof's too, which its specimens draw.
pub fn prepare(app_dir: &Path, lab: bool, cx: &mut App) -> Result<(), String> {
    match theme::init(app_dir, cx) {
        Ok(None) => {}
        Ok(Some(report)) => eprintln!("marlotte: {report}"),
        Err(report) => return Err(format!("the appearance: {report}")),
    }
    if lab {
        plugin_proof::install(cx).map_err(|refusal| format!("the proof's plugins: {refusal:?}"))?;
    }
    composition::install(cx).map_err(|refusal| format!("the workspace's kinds: {refusal:?}"))?;
    load_fonts(cx).map_err(|why| format!("the fonts: {why}"))?;
    bind_keys(cx);
    Ok(())
}

/// Opens the window on Above Deck. `show` and `focus` are the launch's: a hidden run neither shows it nor takes focus.
pub fn open(app_dir: &Path, show: bool, focus: bool, cx: &mut App) -> Result<WindowHandle<AppWindow>, String> {
    let lab = exposed(&Previews::read(app_dir));
    prepare(app_dir, lab, cx)?;
    cx.open_window(
        WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(point(px(0.), px(40.)), size(px(1440.), px(900.))))),
            titlebar: Some(TitlebarOptions { title: Some("Marlotte".into()), ..Default::default() }),
            show,
            focus,
            ..Default::default()
        },
        move |window, cx| cx.new(|cx| AppWindow::new(lab, window, cx)),
    ).map_err(|why| format!("the window does not open: {why}"))
}

#[cfg(test)]
mod tests;
