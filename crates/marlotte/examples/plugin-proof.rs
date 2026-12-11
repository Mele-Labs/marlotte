//! The plugin host proof in a real window. Drag a block by its handle or resize it by the strip under it; Tab to a
//! handle and use Space, the arrows and Space again, or Escape to put it back; Command-Z undoes. Enter on the
//! contrast matrix moves focus into it and Escape back out. The toolbar turns Stitch Sync off, fails it, and steps
//! the audit through its fixture outcomes.
//!
//! `cargo run --example plugin-proof [-- --disable | --fail | --outcome NAME | --inspect PLACE | --hold | --enter]`
//! sets up one scene to look at: a plugin off or failed, a shared state, the inspector open, the audit held over
//! the first place from the keyboard, or focus inside the matrix. `--shot PATH` renders the window's scene to a PNG
//! once it has settled and quits.

use gpui::{point, px, size, App, AppContext, Bounds, TitlebarOptions, WindowBounds, WindowOptions};
use marlotte::plugin_host;
use marlotte::plugin_proof::{install, PluginProof, AUDIT, STITCH};
use marlotte::shared_states::Outcome;
use marlotte::theme;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = move |name: &str| args.iter().position(|arg| arg == name).map(|at| args.get(at + 1).cloned().unwrap_or_default());
    gpui_platform::application().run(move |cx: &mut App| {
        let app_dir = std::env::temp_dir().join("marlotte-plugin-proof");
        match theme::init(&app_dir, cx) {
            Ok(None) => {}
            Ok(Some(report)) => eprintln!("{report}"),
            Err(report) => panic!("{report}"),
        }
        install(cx).expect("the proof's plugins register");
        if arg("--disable").is_some() {
            plugin_host::set_enabled(STITCH, false, cx);
        }
        if arg("--fail").is_some() {
            plugin_host::fail(STITCH, "Worker exited after a 30 s timeout", cx);
        }
        let outcome = arg("--outcome").map(|name| serde_json::from_value::<Outcome>(name.into()).expect("an outcome: unavailable, offline, repair, loading or error"));
        let inspect = arg("--inspect").map(|place| place.parse::<usize>().expect("a place"));
        let (hold, enter) = (arg("--hold").is_some(), arg("--enter").is_some());
        let shot = arg("--shot");
        let handle = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds::new(point(px(0.), px(40.)), size(px(1440.), px(900.))))),
                titlebar: Some(TitlebarOptions { title: Some("Marlotte plugin host proof".into()), ..Default::default() }),
                ..Default::default()
            },
            move |window, cx| cx.new(|cx| {
                let proof = PluginProof::new(cx);
                proof.page.update(cx, |page, cx| {
                    let audit = page.blocks[AUDIT].clone();
                    page.set_outcome(AUDIT, outcome, cx);
                    if let Some(place) = inspect {
                        page.inspect(page.blocks[place].clone(), None, window, cx);
                    } else if hold {
                        window.focus(&audit.read(cx).handle.clone(), cx);
                        page.grab(audit.entity_id(), false, cx);
                        page.aim(0, cx);
                    } else if enter {
                        window.focus(&audit.read(cx).content.clone(), cx);
                    }
                });
                proof
            }),
        ).expect("the window opens");
        cx.activate(true);
        if let Some(path) = shot {
            cx.spawn(async move |cx| {
                cx.background_executor().timer(std::time::Duration::from_millis(1500)).await;
                handle.update(cx, |_, window, cx| {
                    let image = window.render_to_image().expect("the scene renders");
                    image.save(&path).expect("the shot saves");
                    eprintln!("{path}: {}x{} at scale {}", image.width(), image.height(), window.scale_factor());
                    cx.quit();
                }).expect("the window is open");
            }).detach();
        }
    });
}
