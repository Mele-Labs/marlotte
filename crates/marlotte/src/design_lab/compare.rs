//! Runs the visual-check comparator, `design/fixtures/visual-check/check.py`, on a native capture and its reference.
//! The comparator scores layout and colour outside the reference's text and reports the text apart; its own
//! docstring says how.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

pub const CHECK: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/visual-check/check.py");
/// The least score, in percent, at which a native capture is within tolerance of its reference. Provisional
/// (authority.md, Provisional).
pub const TOLERANCE: f32 = 99.0;
/// Where the Lab writes native captures and difference images.
pub const OUT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/design-lab");

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Score {
    /// The share of compared pixels outside the text that match, as a percentage.
    pub score: f32,
    pub layout_colour: LayoutColour,
    pub text: Text,
    /// Where layout and colour differ, as `[x, y, width, height]` in points from the crop's top-left.
    pub regions: Vec<[f32; 4]>,
    /// What differs only by a known substitution, by role: the specimens' stale colour against the registry's.
    #[serde(default)]
    pub explained: BTreeMap<String, Explained>,
    pub diff: Option<PathBuf>,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Explained {
    pub pixels: u64,
    /// Text boxes whose ink differs only by the substitution.
    pub ink: Vec<[f32; 4]>,
    pub regions: Vec<[f32; 4]>,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct LayoutColour {
    pub compared: u64,
    pub different: u64,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Text {
    pub boxes: usize,
    pub pixels: u64,
    pub different: u64,
    /// Text boxes whose mean colour differs, so wrong ink shows up though glyphs are never scored.
    pub ink_differs: Vec<[f32; 4]>,
}

/// Compares `native`, captured at `native_scale` pixels per point, with `reference` at `reference_scale`, masking the
/// reference's text `boxes`, and writes the difference image to `diff`.
pub fn run(reference: &Path, reference_scale: f32, native: &Path, native_scale: f32, boxes: &[[f32; 4]], diff: &Path) -> Result<Score, String> {
    let boxes_path = diff.with_extension("boxes.json");
    std::fs::write(&boxes_path, serde_json::to_vec(boxes).map_err(|why| why.to_string())?)
        .map_err(|why| format!("{}: {why}", boxes_path.display()))?;
    let output = Command::new("python3").arg("-I").arg(CHECK).arg(reference).arg(native)
        .arg("--boxes").arg(&boxes_path)
        .arg("--scale").arg(reference_scale.to_string())
        .arg("--native-scale").arg(native_scale.to_string())
        .arg("--diff").arg(diff)
        .output()
        .map_err(|why| format!("python3 did not start: {why}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
    }
    serde_json::from_slice(&output.stdout).map_err(|why| format!("the comparator's report: {why}"))
}
