#!/bin/zsh
# Builds the gpui side from a clean export of HEAD, in release, and copies the binaries to /tmp/framework-test/bin.
#   design-lab           the example as committed: the owner's side-by-side run.
#   design-lab-measured  the same file with three edits, for scripted measurement only: the window opens without
#                        focus, the app does not activate, and the first frame appends "painted <epoch ms>" to
#                        $MARLOTTE_PAINT_MARK. Nothing in crates/marlotte/src changes.
set -euo pipefail
repo=${0:A:h:h:h:h}
export_dir=/tmp/marlotte-gpui-test
rm -rf $export_dir && mkdir -p $export_dir
git -C $repo archive HEAD | tar -x -C $export_dir
ex=$export_dir/crates/marlotte/examples
python3 - "$ex/design-lab.rs" "$ex/design-lab-measured.rs" <<'PY'
import sys
src, dst = sys.argv[1:]
s = open(src).read()
def swap(old, new):
    global s
    assert s.count(old) == 1, old
    s = s.replace(old, new)
swap("focus: !scripted,", "focus: false,")
swap("        if !scripted {\n            cx.activate(true);\n        }\n", "")
swap("        if scripted {\n            cx.spawn(", """        if let Ok(mark) = std::env::var("MARLOTTE_PAINT_MARK") {
            cx.update_window(handle, |_, window, _| window.on_next_frame(move |_, _| {
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or_default();
                use std::io::Write;
                if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&mark) {
                    let _ = writeln!(file, "painted {now}");
                }
            })).ok();
        }
        if scripted {
            cx.spawn(""")
open(dst, "w").write(s)
PY
cd $export_dir
# The build stays in /tmp: nothing is written in the repository outside spikes/.
CARGO_TARGET_DIR=/tmp/framework-test/gpui-target cargo build --release -p marlotte --example design-lab --example design-lab-measured
mkdir -p /tmp/framework-test/bin
cp /tmp/framework-test/gpui-target/release/examples/design-lab /tmp/framework-test/gpui-target/release/examples/design-lab-measured /tmp/framework-test/bin/
git -C $repo rev-parse HEAD > /tmp/framework-test/bin/gpui-commit.txt
