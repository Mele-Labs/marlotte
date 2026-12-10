//! Writes the test-pattern packs under `design/fixtures/test-pattern/`: abstract shapes and pip counts that prove
//! mixing, intrinsic aspect, bounded animation with a poster, and every fallback step. They are not crew art. Also
//! writes `evidence.png`, the captured image the theme proof keeps byte for byte across a switch.
//!
//! `cargo run --example make-test-packs`

use std::path::{Path, PathBuf};

use image::{Rgba, RgbaImage};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/test-pattern");
const INK: Rgba<u8> = Rgba([0x8f, 0xa3, 0xb3, 0xff]);
const MARK: Rgba<u8> = Rgba([0xe3, 0xb4, 0x7d, 0xff]);
const FIELD: Rgba<u8> = Rgba([0x26, 0x3a, 0x46, 0xff]);

/// What a test-pattern frame draws: a frame, `pips` dots for the role's number, and a mark for the state.
#[derive(Clone, Copy)]
enum Mark {
    Disc,
    Ring,
    /// A bar at this fraction across.
    Bar(f32),
    Diamond,
}

fn draw(width: u32, height: u32, pips: u32, mark: Mark) -> RgbaImage {
    let mut image = RgbaImage::from_pixel(width, height, FIELD);
    let (w, h) = (width as f32, height as f32);
    for (x, y, pixel) in image.enumerate_pixels_mut() {
        let (x, y) = (x as f32 + 0.5, y as f32 + 0.5);
        if x < 3. || y < 3. || x > w - 3. || y > h - 3. {
            *pixel = INK;
        }
        let pip_y = h - 14.;
        for pip in 0..pips {
            let pip_x = 14. + pip as f32 * 14.;
            if (x - pip_x).powi(2) + (y - pip_y).powi(2) < 25. {
                *pixel = INK;
            }
        }
        let (cx, cy, r) = (w / 2., h * 0.42, w.min(h) * 0.28);
        let d = ((x - cx).powi(2) + (y - cy).powi(2)).sqrt();
        let on = match mark {
            Mark::Disc => d < r,
            Mark::Ring => d < r && d > r * 0.7,
            Mark::Bar(at) => (x - (12. + at * (w - 24.))).abs() < 5. && (y - cy).abs() < r,
            Mark::Diamond => (x - cx).abs() + (y - cy).abs() < r,
        };
        if on {
            *pixel = MARK;
        }
    }
    image
}

/// Saves `image` and returns its manifest entry.
fn media(dir: &Path, name: &str, image: &RgbaImage) -> Map<String, Value> {
    let path = dir.join(name);
    image.save(&path).expect("the pattern saves");
    let digest = Sha256::digest(std::fs::read(&path).expect("the pattern reads back"));
    let sha256: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
    let mut entry = Map::new();
    entry.insert("path".into(), name.into());
    entry.insert("media_type".into(), "image/png".into());
    entry.insert("width".into(), image.width().into());
    entry.insert("height".into(), image.height().into());
    entry.insert("sha256".into(), sha256.into());
    entry
}

fn still(dir: &Path, name: &str, image: RgbaImage, fit: &str) -> Value {
    let mut entry = media(dir, name, &image);
    entry.insert("fit".into(), fit.into());
    entry.into()
}

/// An illustration's still, with the accessible description every illustration asset carries.
fn described(dir: &Path, name: &str, image: RgbaImage, fit: &str, description: &str) -> Value {
    let mut entry = still(dir, name, image, fit);
    entry["description"] = description.into();
    entry
}

fn write_pack(id: &str, label: &str, kind: &str, features: &[&str], assets: impl FnOnce(&Path) -> Value) {
    let dir = PathBuf::from(ROOT).join(id);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("the pack directory");
    let manifest = json!({
        "format": {"major": 1, "minor": 0},
        "id": id,
        "version": "1.0.0",
        "kind": kind,
        "label": label,
        "registry": [1],
        "required_features": features,
        "assets": assets(&dir),
        "author": "Marlotte engineering",
        "attribution": "Test pattern: generated geometric shapes, not crew or illustration art",
        "redistribution": "Test fixture only; do not ship",
    });
    let text = serde_json::to_string_pretty(&manifest).expect("a manifest serializes") + "\n";
    std::fs::write(dir.join("pack.json"), text).expect("the manifest writes");
    println!("wrote {}", dir.display());
}

fn main() {
    // Portrait 3:4, with first-mate.working a six-frame loop and a separate poster.
    write_pack("test-pattern-crew-a", "Test pattern A", "crew", &["crew.animation"], |dir| {
        let (w, h) = (96, 128);
        let frames: Vec<Value> = (0..6)
            .map(|frame| media(dir, &format!("first-mate-working-{frame}.png"), &draw(w, h, 1, Mark::Bar(frame as f32 / 5.))).into())
            .collect();
        json!({
            "first-mate.neutral": still(dir, "first-mate-neutral.png", draw(w, h, 1, Mark::Disc), "contain"),
            "first-mate.working": {
                "frames": frames,
                "frame_ms": 120,
                "poster": media(dir, "first-mate-working-poster.png", &draw(w, h, 1, Mark::Bar(0.5))),
                "fit": "contain",
            },
            "navigator.neutral": still(dir, "navigator-neutral.png", draw(w, h, 2, Mark::Disc), "contain"),
            "navigator.thinking": still(dir, "navigator-thinking.png", draw(w, h, 2, Mark::Ring), "contain"),
        })
    });
    // Square, so swapping crew packs changes the intrinsic aspect.
    write_pack("test-pattern-crew-b", "Test pattern B", "crew", &[], |dir| {
        let side = 112;
        json!({
            "first-mate.neutral": still(dir, "first-mate-neutral.png", draw(side, side, 1, Mark::Diamond), "contain"),
            "first-mate.thinking": still(dir, "first-mate-thinking.png", draw(side, side, 1, Mark::Ring), "contain"),
            "bosun.neutral": still(dir, "bosun-neutral.png", draw(side, side, 3, Mark::Diamond), "contain"),
            "lookout.neutral": still(dir, "lookout-neutral.png", draw(side, side, 5, Mark::Diamond), "contain"),
        })
    });
    write_pack("test-pattern-illustration", "Test pattern illustration", "illustration", &[], |dir| {
        json!({
            "workspace.empty": described(dir, "workspace-empty.png", draw(320, 160, 4, Mark::Ring), "contain",
                "Test pattern: a ring on bands, standing in for an empty-workspace illustration"),
            "voyage.atmosphere": described(dir, "voyage-atmosphere.png", draw(640, 120, 6, Mark::Bar(0.25)), "cover",
                "Test pattern: a bar on bands, standing in for a voyage atmosphere banner"),
        })
    });
    draw(160, 100, 2, Mark::Ring).save(PathBuf::from(ROOT).join("evidence.png")).expect("the evidence saves");
}
