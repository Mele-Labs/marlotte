//! Unpacks the Voyage row fixture's WOFF2 fonts into `OUT_DIR` as TrueType, which gpui's text system reads.

use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("cargo sets the manifest directory"));
    let out = PathBuf::from(env::var("OUT_DIR").expect("cargo sets the output directory"));
    println!("cargo:rerun-if-changed=build.rs");

    let fixture = manifest.join("design/fixtures/voyage-row");
    for name in ["mona-sans", "commissioner"] {
        let source = fixture.join(format!("{name}.woff2"));
        println!("cargo:rerun-if-changed={}", source.display());
        let compressed = fs::read(source).expect("the Voyage row font is readable");
        let font = wuff::decompress_woff2(&compressed).expect("the Voyage row font is valid");
        fs::write(out.join(format!("{name}.ttf")), font).expect("the Voyage row font is unpacked");
    }
}
