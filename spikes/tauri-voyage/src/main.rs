//! The Tauri side of the framework test: a Rust core that owns the data and the window, and the system WKWebView
//! drawing `ui/`. The core hands the page every fixture before its first script runs, so the page never waits on
//! IPC to draw.
//!
//! Flags: `--theme midnight|fieldnotes`, `--place above-deck|engine-room|design-lab`, `--stress` (2,000 feed rows),
//! `--component ID --state NAME --mode preview|compare|states|specification`, `--reduce-motion`,
//! `--mark PATH` (append `painted <epoch ms>` to PATH at the first frame with content), `--quit-after-paint`,
//! `--shot PATH` (write the page as a PNG a moment after first paint, then quit).

use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const DATA: &str = include_str!("../gen/data.json");
const CONTRAST_ARTIFACT: &str = include_str!("../artifacts/contrast.html");

fn epoch_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or_default()
}

struct Launch {
    mark: Option<String>,
    quit_after_paint: bool,
    shot: Option<String>,
}

/// The page calls this on its first animation frame after the feed is in the DOM.
#[tauri::command]
fn painted(app: tauri::AppHandle, launch: tauri::State<Launch>, since_navigation_ms: f64) {
    let now = epoch_ms();
    if let Some(path) = &launch.mark {
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "painted {now} {since_navigation_ms:.1}");
        }
    }
    if launch.quit_after_paint {
        app.exit(0);
    }
    if let Some(path) = launch.shot.clone() {
        // Long enough for the images and the artifact frame to load.
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(1500));
            if let Some(window) = app.get_webview_window("main") {
                let app = app.clone();
                let _ = window.with_webview(move |webview| snapshot(webview, path, app));
            }
        });
    }
}

/// WKWebView's own snapshot of what it draws, the same pixels a window capture would hold. Works with the screen
/// locked, where `screencapture` gets nothing.
#[cfg(target_os = "macos")]
fn snapshot(webview: tauri::webview::PlatformWebview, path: String, app: tauri::AppHandle) {
    use objc2::runtime::{AnyObject, Bool};
    use objc2::{class, msg_send};
    let view = webview.inner() as *mut AnyObject;
    let done = block2::RcBlock::new(move |image: *mut AnyObject, _error: *mut AnyObject| unsafe {
        if !image.is_null() {
            let tiff: *mut AnyObject = msg_send![image, TIFFRepresentation];
            let rep: *mut AnyObject = msg_send![class!(NSBitmapImageRep), imageRepWithData: tiff];
            let none: *mut AnyObject = msg_send![class!(NSDictionary), dictionary];
            // NSBitmapImageFileTypePNG
            let png: *mut AnyObject = msg_send![rep, representationUsingType: 4usize, properties: none];
            let c = std::ffi::CString::new(path.clone()).unwrap_or_default();
            let file: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()];
            let _: Bool = msg_send![png, writeToFile: file, atomically: Bool::YES];
        }
        app.exit(0);
    });
    unsafe {
        let _: () = msg_send![view, takeSnapshotWithConfiguration: std::ptr::null_mut::<AnyObject>(), completionHandler: &*done];
    }
}

#[cfg(not(target_os = "macos"))]
fn snapshot(_webview: tauri::webview::PlatformWebview, _path: String, app: tauri::AppHandle) {
    app.exit(0);
}

/// The page reports a number it measured (frame times), written beside the paint mark.
#[tauri::command]
fn report(launch: tauri::State<Launch>, line: String) {
    if let Some(path) = &launch.mark {
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{line}");
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |name: &str| args.iter().position(|a| a == name).map(|at| args.get(at + 1).cloned().unwrap_or_default());
    let flag = |name: &str| args.iter().any(|a| a == name);
    let launch_args = serde_json::json!({
        "theme": arg("--theme"),
        "place": arg("--place"),
        "stress": flag("--stress"),
        "component": arg("--component"),
        "state": arg("--state"),
        "mode": arg("--mode"),
        "reduceMotion": flag("--reduce-motion"),
        "measure": arg("--measure"),
    });
    // A script error reaches the mark file, so a scripted run that never paints says why.
    let errors = "window.addEventListener('error',function(e){var i=window.__TAURI_INTERNALS__;\
        if(i)i.invoke('report',{line:'error '+e.message+' '+e.filename+':'+e.lineno});});\
        document.addEventListener('DOMContentLoaded',function(){var i=window.__TAURI_INTERNALS__;\
        if(i)i.invoke('report',{line:'loaded '+document.visibilityState+' '+innerWidth+'x'+innerHeight+' outer '+outerWidth+'x'+outerHeight+' screen '+screen.availWidth+'x'+screen.availHeight+' '+performance.now().toFixed(1)});});\
        document.addEventListener('visibilitychange',function(){var i=window.__TAURI_INTERNALS__;\
        if(i)i.invoke('report',{line:'visibility '+document.visibilityState+' '+performance.now().toFixed(1)});});";
    let init = format!("window.__DATA__={DATA};window.__LAUNCH__={launch_args};{errors}");
    let measuring = flag("--measure") || arg("--mark").is_some() || arg("--shot").is_some();
    let launch = Launch { mark: arg("--mark"), quit_after_paint: flag("--quit-after-paint"), shot: arg("--shot") };

    let builder = tauri::Builder::default();
    // Tao activates the app at launch by default; this leaves the person's frontmost app in front.
    #[cfg(target_os = "macos")]
    let builder = builder.activate_ignoring_other_apps(false);
    builder
        .manage(launch)
        .invoke_handler(tauri::generate_handler![painted, report])
        // Agent artifacts get their own origin and their own policy: inline script and style, nothing fetched, no
        // way to reach the app's IPC.
        .register_uri_scheme_protocol("artifact", |_ctx, request| {
            let found = request.uri().path() == "/contrast.html";
            tauri::http::Response::builder()
                .status(if found { 200 } else { 404 })
                .header("Content-Type", "text/html; charset=utf-8")
                .header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'")
                .body(if found { CONTRAST_ARTIFACT.as_bytes().to_vec() } else { Vec::new() })
                .unwrap_or_default()
        })
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Regular);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Marlotte")
                .inner_size(1440.0, 900.0)
                .min_inner_size(360.0, 480.0)
                .position(0.0, 0.0)
                // A launch never takes focus from the person: the window opens behind whatever they are using.
                .focused(false)
                .initialization_script(&init)
                .build()?;
            // WKWebView stops requestAnimationFrame for a window nobody can see (behind other apps, or the screen
            // locked). A scripted run opens behind everything, so it turns occlusion detection off; a normal launch
            // keeps it.
            #[cfg(target_os = "macos")]
            if measuring {
                let _ = app.get_webview_window("main").map(|w| w.with_webview(|wv| unsafe {
                    let view = wv.inner() as *mut objc2::runtime::AnyObject;
                    let _: () = objc2::msg_send![view, _setWindowOcclusionDetectionEnabled: false];
                    // WebKit reads the flag on its next visibility change, so make one.
                    let _: () = objc2::msg_send![view, setHidden: true];
                    let _: () = objc2::msg_send![view, setHidden: false];
                }));
            }
            // The menu bar. Edit has no Undo item, so ⌘Z reaches the page, which undoes a block move.
            let item = |id: &str, text: &str, keys: Option<&str>| {
                let b = MenuItemBuilder::with_id(id, text);
                match keys { Some(k) => b.accelerator(k), None => b }.build(app)
            };
            let app_menu = SubmenuBuilder::new(app, "Marlotte").hide().separator().quit().build()?;
            let edit = SubmenuBuilder::new(app, "Edit").cut().copy().paste().select_all().build()?;
            let view = SubmenuBuilder::new(app, "View")
                .item(&item("midnight", "Midnight", None)?)
                .item(&item("fieldnotes", "Fieldnotes", None)?)
                .separator()
                .item(&item("above", "Above Deck", Some("CmdOrCtrl+Alt+Up"))?)
                .item(&item("below", "Engine Room", Some("CmdOrCtrl+Alt+Down"))?)
                .separator()
                .item(&item("stress", "Feed with 2,000 rows", None)?)
                .build()?;
            app.set_menu(MenuBuilder::new(app).items(&[&app_menu, &edit, &view]).build()?)?;
            app.on_menu_event(|app, event| {
                let js = match event.id().as_ref() {
                    "midnight" => "app.setTheme('midnight')",
                    "fieldnotes" => "app.setTheme('fieldnotes')",
                    "above" => "app.go('above')",
                    "below" => "app.go('below')",
                    "stress" => "app.stress(true)",
                    _ => return,
                };
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.eval(js);
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the app runs");
}
