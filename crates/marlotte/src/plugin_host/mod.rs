//! The plugin host: a plugin registers component kinds, and the host draws every block of those kinds inside its own
//! wrapper. A kind is a manifest and a render description the host draws from the instance's fields, with at most
//! one bounded custom-view part whose content the plugin draws and whose gestures it owns. Everything outside that
//! part is the host's: the drag gutter and handle, selection, placement, resize, inspection, focus entry and exit,
//! accessible names, and the shared states drawn when a plugin is disabled, has failed, or a fixture asks for one.
//!
//! Assumption: this is a proof of host ownership, not a plugin runtime. Plugins are Rust values registered in
//! process; nothing is loaded dynamically, sandboxed, or fetched over the network. A plugin "fails" when the host is
//! told it did ([`fail`]) or when its custom view cannot be made.
//!
//! A block's instance is a version 1 interchange document. The host keeps it whatever the plugin's state, and
//! [`page::Page::export`] writes it back with the current placement and size under the `marlotte.host` extension.

pub mod page;

use std::collections::BTreeMap;

use gpui::{AnyView, App, FocusHandle, Global};
use serde::Deserialize;
use serde_json::Value;

use crate::shared_states::{ink_on, Outcome};
use crate::theme::registry::{registry, TokenType};

/// The extension namespace the host writes placement and size under.
pub const HOST_NS: &str = "marlotte.host";
/// No kind may make a block shorter than the host needs for its header and a shared state.
pub const MIN_HEIGHT: f32 = 180.;
/// The host's own bounds for a block whose kind no installed plugin registers.
pub const MISSING_BOUNDS: (f32, f32) = (MIN_HEIGHT, 640.);

/// What a plugin declares, read from its JSON manifest.
#[derive(Deserialize, Debug)]
pub struct Manifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub kinds: Vec<Kind>,
    /// Whether these are kinds the host itself draws, with content it supplies (see [`page::Page::content`]). Their
    /// blocks name no plugin.
    #[serde(default)]
    pub host: bool,
}

#[derive(Deserialize, Debug)]
pub struct Kind {
    pub id: String,
    pub label: String,
    pub size: Size,
    /// What the host draws in the content slot, top to bottom, before any custom view.
    pub draw: Vec<Draw>,
    pub custom_view: Option<CustomPart>,
    /// Whether a block of this kind can have a second live view of its source, which Option-drag makes. A view draws
    /// the same source; it runs nothing again and makes no second resource.
    #[serde(default)]
    pub multi_view: bool,
    /// The shared states this kind's fixtures can ask for, named without declaring them again.
    #[serde(default)]
    pub fixtures: Vec<Outcome>,
}

/// Legal block heights, in points. Resizing is continuous between `min` and `max`.
#[derive(Deserialize, Debug, Clone, Copy)]
pub struct Size {
    pub min: f32,
    pub default: f32,
    pub max: f32,
}

/// One line of a kind's render description. `field` is a dotted path into the instance's `fields`.
#[derive(Deserialize, Debug)]
#[serde(tag = "draw", rename_all = "lowercase")]
pub enum Draw {
    /// The field's value in a registered type step and colour role.
    Text { part: String, field: String, text: String, color: String },
    /// The field's value as a status chip, coloured by the role its value maps to.
    Chip { part: String, field: String, tones: BTreeMap<String, String> },
}

/// The bounded part a plugin draws itself.
#[derive(Deserialize, Debug)]
pub struct CustomPart {
    pub part: String,
    /// The accessible name the host gives the region.
    pub label: String,
}

/// Where a block's content comes from: an instance's optional `source`, an additive interchange version 1 field. It
/// belongs to the block, so a second view of it carries the same source.
#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Source {
    pub uri: String,
    /// When the block takes new content from its source by itself. A block without one changes only when asked.
    #[serde(default)]
    pub updates: Option<Updates>,
}

/// A source's update rule, by name. The renderer supplies the words.
#[derive(Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Updates {
    OnSittingCompletion,
}

impl Updates {
    pub fn words(self) -> &'static str {
        match self {
            Updates::OnSittingCompletion => "Auto-updates on Sitting completion",
        }
    }
}

/// Makes a custom view from the instance's fields, drawn under the page's scope. The host owns the focus handle the
/// content must track, so it can move focus in and out.
pub type MakeView = fn(&Value, FocusHandle, crate::theme::Scope, &mut App) -> Result<AnyView, String>;

pub struct Plugin {
    pub manifest: Manifest,
    pub view: Option<MakeView>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Status {
    Enabled,
    Disabled,
    Failed(String),
}

#[derive(Debug, PartialEq)]
pub enum Refusal {
    Unreadable(String),
    DuplicatePlugin(String),
    DuplicateKind(String),
    UnregisteredToken { kind: String, token: String },
    UnknownTextStep { kind: String, step: String },
    BadSize(String),
    /// A kind declares a custom view the plugin cannot make, or the other way round.
    CustomView(String),
}

struct Installed {
    plugin: Plugin,
    status: Status,
}

/// Every installed plugin, by ID.
#[derive(Default)]
pub struct Plugins {
    installed: BTreeMap<String, Installed>,
}

impl Global for Plugins {}

/// A registered kind and the plugin that registered it, as the host draws it now.
pub struct Found<'a> {
    pub kind: &'a Kind,
    pub plugin: &'a Manifest,
    pub status: &'a Status,
    pub view: Option<MakeView>,
}

impl Plugins {
    pub fn find(&self, kind: &str) -> Option<Found<'_>> {
        self.installed.values().find_map(|installed| {
            let found = installed.plugin.manifest.kinds.iter().find(|known| known.id == kind)?;
            Some(Found { kind: found, plugin: &installed.plugin.manifest, status: &installed.status, view: installed.plugin.view })
        })
    }

    pub fn status(&self, plugin: &str) -> Option<&Status> {
        self.installed.get(plugin).map(|installed| &installed.status)
    }
}

/// Reads a plugin manifest.
pub fn manifest(json: &str) -> Result<Manifest, Refusal> {
    serde_json::from_str(json).map_err(|why| Refusal::Unreadable(why.to_string()))
}

/// Installs `plugin`, enabled, after checking that every kind draws only with registered roles and steps (a chip's
/// tone with its ink pair too), keeps to legal sizes, and that its custom view and its view maker come together.
pub fn register(plugin: Plugin, cx: &mut App) -> Result<(), Refusal> {
    let plugins = cx.default_global::<Plugins>();
    let manifest = &plugin.manifest;
    if plugins.installed.contains_key(&manifest.id) {
        return Err(Refusal::DuplicatePlugin(manifest.id.clone()));
    }
    let appearance = &registry().appearance;
    let colour = |kind: &Kind, token: &str| match appearance.get(token) {
        Some(role) if role.kind == TokenType::Color => Ok(()),
        _ => Err(Refusal::UnregisteredToken { kind: kind.id.clone(), token: token.to_owned() }),
    };
    for kind in &manifest.kinds {
        if plugins.find(&kind.id).is_some() || manifest.kinds.iter().filter(|other| other.id == kind.id).count() > 1 {
            return Err(Refusal::DuplicateKind(kind.id.clone()));
        }
        let Size { min, default, max } = kind.size;
        if !(MIN_HEIGHT <= min && min <= default && default <= max) {
            return Err(Refusal::BadSize(kind.id.clone()));
        }
        for draw in &kind.draw {
            match draw {
                Draw::Text { text, color, .. } => {
                    if !registry().text.contains_key(text) {
                        return Err(Refusal::UnknownTextStep { kind: kind.id.clone(), step: text.clone() });
                    }
                    colour(kind, color)?;
                }
                Draw::Chip { tones, .. } => tones.values().try_for_each(|tone| {
                    colour(kind, tone)?;
                    colour(kind, &ink_on(tone))
                })?,
            }
        }
        if kind.custom_view.is_some() != plugin.view.is_some() {
            return Err(Refusal::CustomView(kind.id.clone()));
        }
    }
    plugins.installed.insert(manifest.id.clone(), Installed { plugin, status: Status::Enabled });
    Ok(())
}

/// Turns a plugin on or off for this project. Its blocks keep everything; the host draws them unavailable meanwhile.
pub fn set_enabled(plugin: &str, enabled: bool, cx: &mut App) {
    set_status(plugin, if enabled { Status::Enabled } else { Status::Disabled }, cx);
}

/// Marks a plugin failed, as when its view cannot be made. Its blocks keep everything, drawn unavailable.
pub fn fail(plugin: &str, why: impl Into<String>, cx: &mut App) {
    set_status(plugin, Status::Failed(why.into()), cx);
}

fn set_status(plugin: &str, status: Status, cx: &mut App) {
    if let Some(installed) = cx.default_global::<Plugins>().installed.get_mut(plugin) {
        installed.status = status;
    }
    cx.refresh_windows();
}

/// The value at a dotted `path` in `fields`, as text.
pub fn field_text(fields: &Value, path: &str) -> Option<String> {
    let value = path.split('.').try_fold(fields, |value, key| value.get(key))?;
    Some(match value {
        Value::String(text) => text.clone(),
        Value::Null => return None,
        other => other.to_string(),
    })
}

#[cfg(test)]
mod tests;
