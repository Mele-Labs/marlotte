//! Marlotte.app's executable. `--hidden` opens the window without showing it or taking focus; `--smoke` opens it
//! hidden, prints the build as one line of JSON and quits.

use gpui::{div, prelude::*, px, rgb, size, App, Bounds, Context, SharedString, TitlebarOptions, Window, WindowBounds, WindowOptions};
use marlotte_app::{BuildInfo, Launch};

fn main() {
    let launch = Launch::parse(std::env::args().skip(1));
    let build = BuildInfo::current();
    gpui_platform::application().run(move |cx: &mut App| {
        open_main_window(cx, &build, launch.show, launch.show);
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

/// The app's main window. Until the Design Lab merges (pull request 5) it is a plain window naming the build.
///
/// SWAP: this is the one place that changes then, to open the Design Lab's entry (`marlotte::workspace::open`) with
/// the same `show` and `focus`, so `--hidden` and `--smoke` keep never showing a window or taking focus.
fn open_main_window(cx: &mut App, build: &BuildInfo, show: bool, focus: bool) {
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
