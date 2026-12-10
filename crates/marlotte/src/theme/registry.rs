//! Semantic registry version 1: the appearance roles a pack binds, the host-owned type scale and invariants, the
//! crew roles and states, and the illustration slots. `design/registry/v1.json` is the one source; the interchange
//! checker reads the same file.

use std::collections::BTreeMap;
use std::sync::LazyLock;

use serde::Deserialize;

pub const VERSION: u32 = 1;

#[derive(Deserialize)]
pub struct Registry {
    pub version: u32,
    pub appearance: BTreeMap<String, Role>,
    /// The type scale. Sizes, weights and line heights are the host's; a pack only names the families.
    pub text: BTreeMap<String, TextStep>,
    pub host: Host,
    pub crew: Crew,
    pub illustration: BTreeMap<String, Slot>,
}

#[derive(Deserialize)]
pub struct Role {
    #[serde(rename = "type")]
    pub kind: TokenType,
    pub required: bool,
    /// The role an optional binding takes its value from when a pack leaves it out.
    pub fallback: Option<String>,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum TokenType {
    Color,
    Length,
    Weight,
    /// A preference-ordered list of family names.
    Family,
}

#[derive(Deserialize)]
pub struct TextStep {
    /// `display`, `body` or `mono`: which `family.*` role sets the face.
    pub family: String,
    pub size: f32,
    pub weight: f32,
    pub line_height: f32,
}

/// Constraints no pack can change.
#[derive(Deserialize)]
pub struct Host {
    pub spacing: BTreeMap<String, f32>,
    pub layout: BTreeMap<String, f32>,
    pub motion: Motion,
    pub accessibility: Accessibility,
}

/// Host transitions: named curves and a duration scale. Every motion can be interrupted, and under Reduce Motion it
/// does not move. Crew and illustration playback runs on the pack's own `frame_ms`, not on this.
#[derive(Deserialize)]
pub struct Motion {
    /// Cubic-bezier control points `[x1, y1, x2, y2]`; `linear` is `[0, 0, 1, 1]`.
    pub curves: BTreeMap<String, [f32; 4]>,
    pub durations_ms: BTreeMap<String, u64>,
    /// Each host transition's step on the duration scale. Pointer resize and drag are direct manipulation, at 0.
    pub transitions: BTreeMap<String, String>,
    /// Export durations on no step of the scale, kept until design maps them.
    pub unmapped_ms: BTreeMap<String, u64>,
}

#[derive(Deserialize)]
pub struct Accessibility {
    pub min_text_contrast: f32,
    pub min_ui_contrast: f32,
    pub focus_ring_width: f32,
    /// The gap between a control and its focus ring, so the ring sits against the surface rather than a fill.
    pub focus_ring_offset: f32,
}

#[derive(Deserialize)]
pub struct Crew {
    pub roles: BTreeMap<String, CrewRole>,
    pub states: Vec<String>,
}

/// A role's accessible name and monogram, which no pack can change.
#[derive(Deserialize)]
pub struct CrewRole {
    pub name: String,
    pub monogram: String,
}

/// An illustration slot. Every v1 slot is optional decoration that collapses when no pack fills it.
#[derive(Deserialize)]
pub struct Slot {
    pub required: bool,
    pub fallback: String,
}

impl Registry {
    /// Whether `key` is a registered `role.state`.
    pub fn is_crew_key(&self, key: &str) -> bool {
        key.split_once('.').is_some_and(|(role, state)| {
            self.crew.roles.contains_key(role) && self.crew.states.iter().any(|known| known == state)
        })
    }
}

pub fn registry() -> &'static Registry {
    static REGISTRY: LazyLock<Registry> = LazyLock::new(|| {
        let registry: Registry = serde_json::from_str(include_str!("../../design/registry/v1.json"))
            .expect("the semantic registry is valid JSON");
        assert_eq!(registry.version, VERSION);
        registry
    });
    &REGISTRY
}
