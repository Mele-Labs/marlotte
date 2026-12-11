//! The slice's workspace fixture: the project, the Voyage, the sidebar's places and the four blocks with their kinds,
//! columns and order. Counts and content are fixture data, never worked out.

use std::sync::LazyLock;

use serde::Deserialize;

use crate::plugin_host::Source;

pub const WORKSPACE: &str = include_str!("../../design/fixtures/voyage-slice/workspace.json");

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Workspace {
    pub app: String,
    pub project: String,
    pub voyage: Voyage,
    pub places: Vec<Place>,
    pub blocks: Vec<Block>,
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Voyage {
    pub id: String,
    pub code: String,
    pub name: String,
    pub title: String,
}

/// A sidebar place. One without `enabled` is drawn disabled, with `why`.
#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Place {
    pub id: String,
    pub label: String,
    /// The sidebar glyph's name, one of [`crate::glyphs::Glyph::PLACES`].
    pub glyph: String,
    pub count: Option<u32>,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub why: Option<String>,
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Block {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub source: Source,
    pub column: Column,
    /// A plugin block's plugin; a host kind has none.
    #[serde(default)]
    pub plugin: Option<String>,
    #[serde(default)]
    pub resources: Vec<Resource>,
    /// A crew note's words, as the action card draws them.
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Column {
    Left,
    Right,
}

/// A durable resource reference, as a resource row draws it.
#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Resource {
    pub id: String,
    /// The short reference in the chip, such as `pr/42`.
    pub reference: String,
    pub title: String,
    pub meta: Vec<String>,
    /// Its action's words.
    pub action: String,
    /// Why its action is disabled in the slice, where it is.
    pub action_why: Option<String>,
}

pub fn workspace() -> &'static Workspace {
    static PARSED: LazyLock<Workspace> = LazyLock::new(|| serde_json::from_str(WORKSPACE).expect("the workspace fixture is JSON"));
    &PARSED
}
