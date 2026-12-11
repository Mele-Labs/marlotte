//! Copies the design data the gpui crate reads (packs, registry, fixtures, references, motion tokens) into the
//! web UI, so both stacks draw from the same files. JSON goes into `gen/data.json`, which `main.rs` hands the page
//! before it loads; images go into `ui/gen/`, which Tauri embeds with the rest of `ui/`.

use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let here = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = here.join("../..").canonicalize().unwrap();
    let design = root.join("crates/marlotte/design");
    let motion = root.join("docs/design/motion-lab-v1.4");

    let json = |path: &Path| -> String {
        println!("cargo:rerun-if-changed={}", path.display());
        let text = fs::read_to_string(path).unwrap_or_else(|why| panic!("{}: {why}", path.display()));
        text.trim().to_owned()
    };
    let mut parts = Vec::new();
    let mut packs = Vec::new();
    for pack in ["midnight", "fieldnotes", "voyage-midnight", "voyage-fieldnotes", "expedition-crew"] {
        packs.push(format!("\"{pack}\":{}", json(&design.join(format!("packs/{pack}/pack.json")))));
    }
    parts.push(format!("\"packs\":{{{}}}", packs.join(",")));
    parts.push(format!("\"registry\":{}", json(&design.join("registry/v1.json"))));
    parts.push(format!("\"workspace\":{}", json(&design.join("fixtures/voyage-slice/workspace.json"))));
    parts.push(format!("\"pageFixture\":{}", json(&design.join("fixtures/plugin-host/page.json"))));
    parts.push(format!("\"pairings\":{}", json(&design.join("reference/pairings.json"))));
    parts.push(format!("\"rendered\":{}", json(&design.join("reference/rendered/manifest.json"))));
    parts.push(format!("\"motionTokens\":{}", json(&motion.join("motion-tokens.json"))));
    parts.push(format!("\"motionFixtures\":{}", json(&motion.join("fixtures.json"))));
    parts.push(format!("\"motionRefinements\":{}", json(&motion.join("refinement-fixtures.json"))));
    parts.push(format!("\"motionScenarios\":{}", json(&motion.join("scenario-contract.json"))));
    // The Engine's event script, one JSON object per line.
    let events = design.join("fixtures/voyage-slice/fleet-events.jsonl");
    println!("cargo:rerun-if-changed={}", events.display());
    let lines: Vec<String> = fs::read_to_string(&events).unwrap().lines().filter(|l| !l.trim().is_empty()).map(str::to_owned).collect();
    parts.push(format!("\"events\":[{}]", lines.join(",")));
    // The catalogue index, kept in step with `CATALOGUE` by a test in the crate.
    let components = root.join("docs/design/components.md");
    println!("cargo:rerun-if-changed={}", components.display());
    parts.push(format!("\"componentsMd\":{}", serde_json_string(&fs::read_to_string(&components).unwrap())));

    let gen = here.join("gen");
    fs::create_dir_all(&gen).unwrap();
    fs::write(gen.join("data.json"), format!("{{{}}}", parts.join(","))).unwrap();
    // The same data for a plain browser, outside ui/ so the app doesn't embed it twice.
    fs::write(gen.join("data.js"), format!("window.__DATA__={{{}}};", parts.join(","))).unwrap();

    let assets = here.join("ui/gen");
    for (from, to) in [
        (design.join("packs"), assets.join("packs")),
        (design.join("reference/rendered"), assets.join("rendered")),
    ] {
        copy_pngs(&from, &to);
    }
    tauri_build::build();
}

fn copy_pngs(from: &Path, to: &Path) {
    println!("cargo:rerun-if-changed={}", from.display());
    for entry in fs::read_dir(from).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            copy_pngs(&path, &to.join(entry.file_name()));
        } else if path.extension().is_some_and(|e| e == "png") {
            fs::create_dir_all(to).unwrap();
            let dest = to.join(entry.file_name());
            if fs::metadata(&dest).map(|m| m.len()).ok() != fs::metadata(&path).map(|m| m.len()).ok() {
                fs::copy(&path, &dest).unwrap();
            }
        }
    }
}

fn serde_json_string(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
