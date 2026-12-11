# Framework test: gpui or Tauri v2

Marlotte's Voyage screen and Design Lab, built twice from the same fixtures, packs and tokens. The gpui side is the
committed `design-lab` example at 7fe732b, unchanged. The Tauri side is this folder: a Rust core, the system
WKWebView, and plain HTML, CSS and JS with no bundler.

Everything below was measured on one Mac (Darwin 27) with the screen locked the whole session. Read the caveats
before reading the numbers.

## Numbers

Release builds. Each case ran once to warm the page cache (that run is discarded), then 5 cold launches. The table
gives the medians.

| | gpui Voyage | gpui Lab | Tauri Voyage | Tauri Lab | Tauri 2,000 rows | Tauri Waterline |
|---|---|---|---|---|---|---|
| Launch to first paint | 226 ms | 228 ms | 353 ms | 670 ms (361 to 1,138) | 432 ms | 323 ms |
| RSS 3 s after paint | 107 MB | 108 MB | 233 MB | 278 MB | 293 MB | 237 MB |
| Footprint (Activity Monitor) | 124 MB | 120 MB | 334 MB | 346 MB | 394 MB | 482 MB |
| RSS / footprint after 4 s of scrolling | n/a | n/a | n/a | n/a | 299 / 397 MB | n/a |
| Idle CPU over 10 s | 0.3 % | 0.3 % | 1.0 % | 0.9 % | n/a | n/a |
| Processes counted | 1 | 1 | 4 | 4 | 4 | 4 |
| Frame time median / p95 / max | not measurable | not measurable | n/a | n/a | 17 / 18 / 19 ms, 0 of 241 over 20 ms | 17 / 19 / 23 ms, 2 of 244 over 20 ms |

| Size | gpui `design-lab` | Tauri `tauri-voyage` |
|---|---|---|
| Binary | 18.2 MB (14.8 MB stripped) | 19.1 MB (15.7 MB stripped) |
| Of which UI and images | compiled in | about 7.4 MB embedded (ui/, mostly crew portraits) |
| Runtime it relies on | none | the system's WebKit |

The Tauri memory figures add up the app and the WebKit processes that started with it (WebContent, Networking,
GPU). gpui is one process.

## Method

- `tools/measure.py` launches each case behind the frontmost app, waits for the app's first-paint mark, then reads
  `ps` RSS and `footprint -p` for the process family, and CPU seconds over the next 10 s. Each window is killed after
  its run.
- First paint. The Tauri page reports its first `requestAnimationFrame` after load through the `painted` command.
  gpui has no such signal, so `tools/build-gpui.sh` builds a second copy, `design-lab-measured`, with three edits to
  the example file only: no focus, no activation, and `on_next_frame` writes the mark. `crates/marlotte/src` is
  untouched.
- Frames. `--measure scroll` scrolls the 2,000-row feed 60 px per frame for 4 s, bouncing at the ends;
  `--measure waterline` crosses the Waterline 10 times, alternating down and up, and records 400 ms of each. The page records its own rAF intervals. gpui exposes no per-frame timing without code changes, so its
  frame row is empty.
- Shots. `tools/shots.sh` has each app draw its own window to a PNG in-process: gpui `--shot`, and WKWebView's
  `takeSnapshot` for Tauri. Nothing comes to the front.

### Caveats from the locked screen

- With the display asleep, rAF falls back to 60 Hz, so the frame medians read 17 ms and not the panel's rate. They
  show that nothing stalls; they say nothing about 120 Hz smoothness.
- WKWebView treats a window nobody can see as hidden and stops painting it. For scripted runs only (`--measure`,
  `--mark`, `--shot`), the core turns off WKWebView's window-occlusion detection. A normal launch does not. gpui
  paints under the lock without help.
- `screencapture` gets nothing while the screen is locked, hence the in-process shots.
- Focus behaviour, the real focus ring on screen, and VoiceOver are unverified on both sides.
- The behaviour checks (Waterline interrupt and reverse, theme switch keeping scroll, focus and draft, drag and
  undo) ran in headless Chromium against the same files. In WebKit they were checked only through snapshots.

## Fit zoom of small specimens

In the gpui Lab, Width Fit shows a 48 pt avatar at 1× in the top-left of a 1134 × 576 pt canvas. The Tauri Lab
draws it at 400%, centred (`shots/*.crew-avatar.neutral.preview.*`).

| | Tauri | gpui-pre 0.3.11 |
|---|---|---|
| What it took | About 12 lines in `ui/labapp.js` `layout()` and 1 CSS rule. Fit measures the specimen, picks a zoom in quarter steps up to 4× so it fills about 75% of the stage, and sets CSS `zoom`. The caption reads "48 × 48 pt · shown at 400%". | Not done. No subtree scale exists. |
| Crispness | CSS `zoom` lays the subtree out again at the larger size, so text, borders and glyphs render sharp. Portraits come from 512 px sources and stay sharp at 4×. | n/a |
| Route to the same thing | n/a | `TransformationMatrix` applies only to SVGs and sprites (`Svg::with_transformation`), so it cannot scale a component. `Window::with_rem_size` (window.rs:3376) rescales rems in a subtree, but Marlotte sizes everything in pixels: 197 `px(...)` calls in `crates/marlotte/src` at 7fe732b and 0 `rems(...)`. Specimen zoom would need those sizes moved to rems or to a theme-wide zoom factor (the coordinator's estimate: about 101 literals on the specimen path), then a re-check of every component at each scale. |

## What each side lacks

### gpui (`design-lab --app`, as committed)

- No activity feed and no 2,000-row stress mode, so scroll and memory under load can't be compared.
- No Waterline crossing animation and no row arrival motion.
- No in-window theme switch: the theme is a launch flag, so keeping scroll, focus and draft across a switch can't
  be tested.
- No sandboxed artifact frame. gpui has no web content at all.
- No first-frame signal and no frame timing hooks.
- No Fit zoom (above).
- No catalogue overview. `--place design-lab` opens on the first component (Segmented control); Component catalogue
  is a heading in the sidebar tree, not a page. `shots/gpui.lab.*` is therefore that component page.
- gpui does have block drag with keyboard moves, the undo toast, ⌘Z, and Reduce Motion.

### Tauri (this folder)

- Higher cost: about 2.2× the RSS and 2.7× the footprint, 4 processes, and 130 to 440 ms slower to first paint. Lab
  launch varies widely (361 to 1,138 ms).
- The artifact iframe reloads when its block is moved, because WebKit reloads a frame when it moves in the DOM.
- The textarea likely loses native undo: the app menu has no Undo item, so that ⌘Z reaches the block-move undo in
  JS.
- WKWebView keeps 32 pt of the 900 pt window, so the page is 1440 × 868. Shots are cropped to the page.
- Scripted runs need the occlusion opt-out (above).
- Tauri hashes its inline scripts into the CSP, which also disables `'unsafe-inline'` for a `srcdoc` frame. The
  artifact is served from its own `artifact://` origin with its own CSP (`artifacts/contrast.html`).
- Lab gaps seen in review and not fixed: the voyage-row specimen has a fixed 816 px width; the segmented control's
  focus ring differs from gpui's; the disabled presets look the same as enabled ones; "Last seen" has no time zone;
  in Fieldnotes the contrast audit is still labelled "Midnight"; the crew have no thinking or working poses; the
  running glyph's arc is off; Midnight outline-variant is 1.48:1; Fieldnotes code-* tokens hold Midnight values.
  The last two come from the packs and show in both apps.
- The Motion Lab studies (01, 08, 11, 12, 14) are labelled Simulated.
- No UX review was run on either side. VoiceOver is unverified.

## Launch

```sh
# gpui, as committed (built by tools/build-gpui.sh from a clean export of HEAD)
cd /tmp/marlotte-gpui-test && /tmp/framework-test/bin/design-lab --app [--theme fieldnotes] [--place design-lab]

# Tauri
cd spikes/tauri-voyage && CARGO_TARGET_DIR=target cargo build --release
spikes/tauri-voyage/target/release/tauri-voyage [--theme fieldnotes] [--place design-lab] [--stress]
#   Lab deep link: --place design-lab --component crew-avatar --state neutral --mode preview|compare|states|specification
#   In the app: ⌥⌘↑ / ⌥⌘↓ cross the Waterline, ⇧⌘F full canvas, View menu for theme and the 2,000-row feed.
```

## Tools

| Script | Does |
|---|---|
| `tools/build-gpui.sh` | Exports HEAD to /tmp/marlotte-gpui-test and builds `design-lab` and `design-lab-measured` into /tmp. |
| `tools/measure.py [--runs 5] [case ...]` | The numbers above. Writes /tmp/framework-test/results.json. |
| `tools/shots.sh` (`SIDES=gpui\|tauri`) | Both apps, both themes, into /tmp/framework-test/shots: `<side>.<view>.<theme>.png` for voyage, lab, and 5 components in Preview and Compare. |
| `tools/croptop.swift` | Keeps the top N rows of a PNG, used to crop Tauri shots to the page. |
