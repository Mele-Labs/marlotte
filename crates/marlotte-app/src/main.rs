//! Marlotte.app's executable. `--hidden` opens the window without showing it or taking focus; `--smoke` opens it
//! hidden, prints the build as one line of JSON and quits.
//!
//! Run from an installed bundle, it also keeps itself up to date: it checks at launch whether the last switch started
//! properly, confirms this one did once its window is open, restarts Fleet if the switch changed it, and links
//! `~/.local/bin/marlotte` to the bundled CLI. A `cargo run` is in no bundle and does none of it, nor does `--smoke`.

use std::path::PathBuf;
use std::thread;

use gpui::{div, prelude::*, px, rgb, size, App, Bounds, Context, SharedString, TitlebarOptions, Window, WindowBounds, WindowOptions};
use marlotte_app::{restart_fleet_after_update, BuildInfo, Launch};
use marlotte_delivery::{data_dir, install_cli_link, installed_app, CliLink, Config, Parts, Updater};

/// The installed app and this Mac's data, which the updater works on.
#[derive(Clone)]
struct Delivery {
    app: PathBuf,
    data: PathBuf,
    build: String,
}

impl Delivery {
    /// `None` outside an installed bundle, or with no home folder to keep data in.
    fn current(build: &BuildInfo) -> Option<Self> {
        let app = installed_app(&std::env::current_exe().ok()?)?;
        Some(Self { app, data: data_dir()?, build: build.build.clone() })
    }

    /// An updater is not `Send`, so each thread makes its own.
    fn updater(&self) -> Updater {
        Updater::new(Config::new(self.data.clone(), self.app.clone()), self.build.clone(), Parts::system())
    }

    /// First thing at launch, before any window. A build that did not start last time puts the previous one back and
    /// relaunches it, so this one quits.
    fn on_launch(&self) {
        match self.updater().on_launch() {
            Ok(marlotte_delivery::Launch::Normal | marlotte_delivery::Launch::Pending) => {}
            Ok(marlotte_delivery::Launch::RolledBack(recovery)) => {
                eprintln!("marlotte: {}; relaunched {}", recovery.message(), recovery.restored);
                std::process::exit(0);
            }
            Err(error) => eprintln!("marlotte: update check at launch failed: {error}"),
        }
    }

    /// Once the main window is open. Confirming is a few small files; the Fleet restart can wait seconds, and the CLI
    /// link touches the home folder, so both run off the main thread. Nothing here stops the window.
    fn after_window_opens(&self) {
        if let Err(error) = self.updater().confirm_healthy() {
            eprintln!("marlotte: could not confirm this build started: {error}");
        }
        let delivery = self.clone();
        thread::spawn(move || {
            if let Err(error) = restart_fleet_after_update(&delivery.updater()) {
                eprintln!("marlotte: could not restart Fleet after the update: {error}");
            }
            match install_cli_link(&delivery.app) {
                Ok(CliLink::Foreign(path)) => eprintln!("marlotte: {} is not Marlotte's, so it was left alone", path.display()),
                Ok(_) => {}
                Err(error) => eprintln!("marlotte: could not link the marlotte command: {error}"),
            }
        });
    }
}

fn main() {
    let launch = Launch::parse(std::env::args().skip(1));
    let build = BuildInfo::current();
    let delivery = Delivery::current(&build).filter(|_| !launch.smoke);
    if let Some(delivery) = &delivery {
        delivery.on_launch();
    }
    gpui_platform::application().run(move |cx: &mut App| {
        open_main_window(cx, &build, launch.show, launch.show);
        // LATER: reopen the windows the last session saved (`Updater::take_session`) here, from the Design Lab shell's
        // window set (pull request 5), before the build is confirmed healthy.
        if let Some(delivery) = &delivery {
            delivery.after_window_opens();
        }
        if launch.smoke {
            println!("{}", build.json());
            cx.quit();
            return;
        }
        cx.on_window_closed(|cx, _| {
            if cx.windows().is_empty() {
                cx.quit();
            }
        })
        .detach();
        if launch.show {
            cx.activate(true);
        }
    });
}

/// The app's main window: Above Deck, with the Engine Room and the Design Lab below it. With no data folder, or a
/// window that does not open, it is a plain window naming the build. `show` and `focus` pass straight through, so
/// `--hidden` and `--smoke` never show a window or take focus.
fn open_main_window(cx: &mut App, build: &BuildInfo, show: bool, focus: bool) {
    let opened = match data_dir() {
        Some(data) => marlotte::app::open(&data, show, focus, cx).map(|_| ()),
        None => Err("no data folder".into()),
    };
    if let Err(why) = opened {
        eprintln!("marlotte: {why}; showing the build instead");
        open_build_window(cx, build, show, focus);
    }
}

fn open_build_window(cx: &mut App, build: &BuildInfo, show: bool, focus: bool) {
    let label: SharedString = build.label().into();
    cx.open_window(
        WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::centered(None, size(px(720.), px(450.)), cx))),
            titlebar: Some(TitlebarOptions { title: Some("Marlotte".into()), ..Default::default() }),
            show,
            focus,
            ..Default::default()
        },
        move |_, cx| cx.new(|_| BuildWindow { label }),
    )
    .expect("the window opens");
}

struct BuildWindow {
    label: SharedString,
}

impl Render for BuildWindow {
    fn render(&mut self, _window: &mut Window, _cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .bg(rgb(0x0b1020))
            .text_color(rgb(0xe6e9f2))
            .text_xl()
            .child(self.label.clone())
    }
}
