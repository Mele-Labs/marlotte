//! The Design Lab in a real window: pick a component and state in the catalogue, a theme, width, Reduce Motion and
//! packs in the toolbar, and press Compare to score the native component against its reference.
//!
//! `cargo run --example design-lab [-- --component ID --state NAME --theme midnight|fieldnotes --width POINTS|reference
//! --reduce-motion --character-art off --crew expedition|gap|a|b|none --illustration [follow|none|PACK-ID] --compare]` sets up one view.
//! A bare `--illustration` picks the test pattern; `--crew gap` is the shipped crew with one portrait taken out. `--report PATH` writes
//! Compare's score as JSON, and `--shot PATH` renders the window to a PNG once it has settled (and Compare has
//! finished) and quits. `--app` opens the app's window instead, on `--place`, with the review on `--mode` and This
//! preview open with `--preview open`. `--help`, or a flag it does not know, prints the flags and quits without
//! opening a window.

use std::time::Duration;

use gpui::{point, px, size, AnyWindowHandle, App, AppContext, Bounds, MouseMoveEvent, PlatformInput, TitlebarOptions, WindowBounds, WindowOptions};
use marlotte::app::router::{Context as Where, Place};
use marlotte::app::{bind_keys, AppWindow};
use marlotte::design_lab::chrome::Mode;
use marlotte::design_lab::launch::{app_dir, fail, prepare, running, sweep_stale};
use marlotte::design_lab::review::Popup;
use marlotte::design_lab::{catalogue, portraits, render_now, Comparing, DesignLab, Width};
use marlotte::theme::{self, IllustrationPick, PackRef};
use marlotte::theme_proof::{CREW_A, CREW_B, ILLUSTRATION};
use marlotte::voyage_slice::composition;

const USAGE: &str = "cargo run -p marlotte --example design-lab -- [flags]

  --component ID           a catalogue entry
  --state NAME             one of its states
  --theme midnight|fieldnotes
  --width POINTS|reference
  --crew expedition|gap|a|b|none
                           gap is the shipped crew with one portrait taken out
  --illustration [follow|none|PACK-ID]
                           bare, the test pattern
  --character-art off
  --reduce-motion
  --compare                score the native component against its reference
  --app                    the app's window, from Above Deck, in place of the Lab alone
  --place above-deck|engine-room|design-lab
                           where the app's window opens, with --app
  --mode preview|compare|states|specification
                           the review's view, with --app
  --preview open           This preview's popover open, with --app
  --report PATH            write Compare's score as JSON, hidden, and quit
  --shot PATH              render to a PNG, hidden, and quit
  --help                   print this and quit

Without --report or --shot the Lab opens a window and takes focus.";

/// The flags that take a value, and those that take none.
const VALUED: &[&str] = &[
    "--component", "--state", "--theme", "--width", "--crew", "--character-art", "--report", "--shot", "--place", "--mode", "--preview",
];
const BARE: &[&str] = &["--reduce-motion", "--compare", "--app"];

/// Why `args` can't set up a view, if it can't: `--help`, or the first argument the Lab does not know.
fn refused(args: &[String]) -> Option<String> {
    let mut at = 0;
    while let Some(arg) = args.get(at) {
        match arg.as_str() {
            "--help" | "-h" => return Some(String::new()),
            flag if VALUED.contains(&flag) => at += 1,
            "--illustration" if args.get(at + 1).is_some_and(|next| !next.starts_with("--")) => at += 1,
            flag if flag == "--illustration" || BARE.contains(&flag) => {}
            unknown => return Some(format!("design-lab: unknown argument {unknown}\n\n")),
        }
        at += 1;
    }
    None
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(why) = refused(&args) {
        // Before the application starts, so nothing opens.
        let code = if why.is_empty() { 0 } else { 2 };
        eprintln!("{why}{USAGE}");
        std::process::exit(code);
    }
    let arg = move |name: &str| args.iter().position(|arg| arg == name).map(|at| args.get(at + 1).cloned().unwrap_or_default());
    gpui_platform::application().run(move |cx: &mut App| {
        // Nothing in here panics: a panic unwinds through AppKit's launch event and aborts without its message.
        let app_dir = app_dir(std::process::id());
        if let Some(out) = app_dir.parent() {
            sweep_stale(out, running);
        }
        prepare(&app_dir, cx);

        let mut selection = theme::current(cx).selection.clone();
        if let Some(id) = arg("--theme") {
            selection.explicit.appearance = Some(PackRef::new(&id, theme::BUILT_IN_VERSION));
        }
        selection.explicit.crew = match arg("--crew").as_deref() {
            Some("expedition") => Some(portraits::shipped()),
            Some("gap") => Some(PackRef::new(portraits::GAP, "1.0.0")),
            Some("none") => None,
            Some("a") => Some(PackRef::new(CREW_A, "1.0.0")),
            Some("b") => Some(PackRef::new(CREW_B, "1.0.0")),
            _ => selection.explicit.crew,
        };
        selection.explicit.illustration = match arg("--illustration").as_deref() {
            None => selection.explicit.illustration,
            Some("follow") => IllustrationPick::Follow,
            Some("none") => IllustrationPick::Off,
            Some(id) if id.is_empty() || id.starts_with("--") => IllustrationPick::Pack(PackRef::new(ILLUSTRATION, "1.0.0")),
            Some(id) => IllustrationPick::Pack(PackRef::new(id, theme::BUILT_IN_ILLUSTRATION_VERSION)),
        };
        if arg("--character-art").as_deref() == Some("off") {
            selection.character_art = false;
        }
        theme::select(selection, cx).unwrap_or_else(|report| fail(format!("the selection: {report}")));
        if arg("--reduce-motion").is_some() {
            cx.set_reduce_motion(true);
        }

        let (component, state) = (arg("--component"), arg("--state"));
        let width = arg("--width").map(|width| match width.as_str() {
            "reference" => Width::Reference,
            points => Width::Fixed(points.parse().unwrap_or_else(|_| fail(format!("--width {points}: a width in points, or reference")))),
        });
        let (compare_now, report, shot) = (arg("--compare").is_some(), arg("--report"), arg("--shot"));
        let scripted = report.is_some() || shot.is_some();
        let app_mode = arg("--app").is_some();
        let place = arg("--place");
        let mode = arg("--mode").map(|id| Mode::ALL.into_iter().find(|mode| mode.id() == id)
            .unwrap_or_else(|| fail(format!("--mode {id}: preview, compare, states or specification"))));
        let preview = match arg("--preview").as_deref() {
            None => false,
            Some("open") => true,
            Some(other) => fail(format!("--preview {other}: open")),
        };
        if !app_mode && (place.is_some() || mode.is_some() || preview) {
            fail("--place, --mode and --preview are the app window's: add --app");
        }
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(point(px(0.), px(40.)), size(px(1440.), px(900.))))),
            titlebar: Some(TitlebarOptions { title: Some(if app_mode { "Marlotte" } else { "Marlotte Design Lab" }.into()), ..Default::default() }),
            // A scripted run renders offscreen: it never shows a window or takes focus from the person.
            focus: !scripted,
            show: !scripted,
            ..Default::default()
        };
        let (handle, app, lab): (AnyWindowHandle, _, _) = if app_mode {
            composition::install(cx).unwrap_or_else(|refusal| fail(format!("the workspace's kinds: {refusal:?}")));
            bind_keys(cx);
            let handle = cx.open_window(options, |window, cx| cx.new(|cx| AppWindow::new(true, window, cx)))
                .unwrap_or_else(|why| fail(format!("the window does not open: {why}")));
            let (app, lab) = handle.update(cx, |app, _, cx| (cx.entity(), app.lab.as_ref().map(|lab| lab.design_lab.clone())))
                .unwrap_or_else(|why| fail(format!("the window closed: {why}")));
            (handle.into(), Some(app), lab.unwrap_or_else(|| fail("the app's window has no Design Lab")))
        } else {
            let handle = cx.open_window(options, |window, cx| cx.new(|cx| {
                let lab = DesignLab::new(window, cx);
                theme::follow_reduce_motion(window, cx);
                lab
            })).unwrap_or_else(|why| fail(format!("the window does not open: {why}")));
            let lab = handle.update(cx, |_, _, cx| cx.entity()).unwrap_or_else(|why| fail(format!("the window closed: {why}")));
            (handle.into(), None, lab)
        };
        cx.update_window(handle, |_, window, cx| {
            let entry = component.map(|component| catalogue::entry(&component).unwrap_or_else(|| fail(format!("{component} is not in the catalogue"))));
            if let Some(app) = &app {
                let router = app.read(cx).router.clone();
                router.update(cx, |router, cx| {
                    match place.as_deref().unwrap_or("above-deck") {
                        "above-deck" => router.go(Where::AboveDeck),
                        "engine-room" => router.open(Place::EngineRoom),
                        "design-lab" => match entry {
                            Some(entry) => {
                                router.open(Place::DesignLab(entry.id.into()));
                                router.set_expanded(Where::DesignLab, entry.family, true);
                            }
                            None => router.go(Where::DesignLab),
                        },
                        other => fail(format!("--place {other}: above-deck, engine-room or design-lab")),
                    }
                    cx.notify();
                });
            }
            if let Some(entry) = entry {
                lab.update(cx, |lab, cx| lab.show(entry.id, state.as_deref().unwrap_or(entry.states[0]), window, cx));
            }
            if let Some(width) = width {
                lab.update(cx, |lab, cx| lab.set_width(width, cx));
            }
            if scripted {
                // The window opens wherever the person's pointer is, so a scripted view moves it to the window's
                // corner, off the native frame, and draws the component as it is when not hovered.
                let away = MouseMoveEvent { position: point(px(0.), px(0.)), ..Default::default() };
                window.dispatch_event(PlatformInput::MouseMove(away), cx);
            }
            if compare_now {
                // After the first frame, so the native frame has bounds to capture.
                let lab = lab.clone();
                window.on_next_frame(move |window, cx| lab.update(cx, |lab, cx| lab.compare(window, cx)));
            }
            if let Some(review) = app.as_ref().and_then(|app| app.read(cx).lab.as_ref()).map(|lab| lab.review.clone()) {
                // After the first frame too, since Compare captures the frame.
                window.on_next_frame(move |window, cx| review.update(cx, |review, cx| {
                    if let Some(mode) = mode {
                        review.set_mode(mode, window, cx);
                    }
                    if preview {
                        review.toggle(Popup::Preview, window, cx);
                    }
                }));
            }
        }).unwrap_or_else(|why| fail(format!("the window closed: {why}")));
        if !scripted {
            cx.activate(true);
        }
        if scripted {
            cx.spawn(async move |cx| {
                // Compare has started by now if it was asked for; wait for it to finish.
                cx.background_executor().timer(Duration::from_millis(500)).await;
                while lab.read_with(cx, |lab, _| matches!(lab.comparing, Some(Comparing::Running))) {
                    cx.background_executor().timer(Duration::from_millis(250)).await;
                }
                if let Some(path) = &report {
                    let json = lab.read_with(cx, |lab, _| match &lab.comparing {
                        Some(Comparing::Scored { score, .. }) => serde_json::to_value(score).unwrap_or_else(|why| fail(format!("the score: {why}"))),
                        Some(Comparing::Failed(why)) => serde_json::json!({ "error": why.to_string() }),
                        _ => serde_json::json!({ "error": "not compared" }),
                    });
                    std::fs::write(path, json.to_string()).unwrap_or_else(|why| fail(format!("{path}: {why}")));
                }
                if let Some(path) = &shot {
                    // One draw starts the images loading, the second draws them.
                    for _ in 0..2 {
                        cx.update_window(handle, |_, window, cx| render_now(window, cx).map(drop))
                            .unwrap_or_else(|why| fail(format!("the window closed: {why}")))
                            .unwrap_or_else(|why| fail(format!("the window does not render: {why}")));
                        cx.background_executor().timer(Duration::from_millis(500)).await;
                    }
                    cx.update_window(handle, |_, window, cx| {
                        let image = render_now(window, cx).unwrap_or_else(|why| fail(format!("the window does not render: {why}")));
                        image.save(path).unwrap_or_else(|why| fail(format!("{path}: {why}")));
                        eprintln!("{path}: {}x{} at scale {}", image.width(), image.height(), window.scale_factor());
                    }).unwrap_or_else(|why| fail(format!("the window closed: {why}")));
                }
                std::fs::remove_dir_all(&app_dir).ok();
                cx.update(|cx| cx.quit());
            }).detach();
        }
    });
}
