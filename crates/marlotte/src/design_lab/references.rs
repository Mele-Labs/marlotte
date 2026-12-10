//! The reference crops rendered from the frozen design-system ZIP by `design/fixtures/visual-check/capture.cjs`, read
//! from the manifest stored beside them.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::LazyLock;

use serde::Deserialize;

pub const RENDERED: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/reference/rendered");

#[derive(Deserialize)]
pub struct Manifest {
    pub zip_sha256: String,
    pub offline: Offline,
    pub references: Vec<Reference>,
}

#[derive(Deserialize)]
pub struct Offline {
    /// What the specimens asked for and did not get.
    pub blocked: Vec<String>,
    /// The faces the text was set in, by glyph count.
    pub fonts_used: BTreeMap<String, u64>,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Reference {
    pub id: String,
    pub component: String,
    pub state: String,
    pub theme: String,
    /// Named only by references that show crew art, or its absence.
    pub character_art: Option<bool>,
    pub specimen: String,
    pub device_scale: f32,
    /// In CSS pixels, which are points.
    pub crop: Crop,
    /// How far the crop reaches past the component on every side, for a ring or handle drawn past it.
    #[serde(default)]
    pub outset: f32,
    pub png: String,
    /// Where the reference sets text, in points from the crop's top-left.
    pub text_boxes: Vec<[f32; 4]>,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Crop {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

impl Reference {
    pub fn path(&self) -> PathBuf {
        PathBuf::from(RENDERED).join(&self.png)
    }
}

pub fn manifest() -> &'static Manifest {
    static MANIFEST: LazyLock<Manifest> = LazyLock::new(|| {
        serde_json::from_str(include_str!("../../design/reference/rendered/manifest.json")).expect("the reference manifest is valid JSON")
    });
    &MANIFEST
}

/// The reference for a component in a state and theme, if one was rendered. One that shows crew art matches only
/// the same character-art preference.
pub fn find(component: &str, state: &str, theme: &str, character_art: bool) -> Option<&'static Reference> {
    manifest().references.iter().find(|reference| {
        reference.component == component && reference.state == state && reference.theme == theme
            && reference.character_art.is_none_or(|shown| shown == character_art)
    })
}
