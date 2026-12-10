//! The runtime theme proof in two real windows. The toolbar switches appearance, crew, illustration, character art
//! and Reduce Motion; type a draft, scroll the blocks and run the checks in either window, then switch and watch
//! both keep them. Crew and illustration art are test patterns, not crew art.
//!
//! `cargo run --example theme-proof`

use gpui::{point, px, size, App, AppContext, Bounds, TitlebarOptions, WindowBounds, WindowOptions};
use marlotte::theme;
use marlotte::theme_proof::{install_test_patterns, ThemeProof};

fn main() {
    gpui_platform::application().run(|cx: &mut App| {
        let app_dir = std::env::temp_dir().join("marlotte-theme-proof");
        match theme::init(&app_dir, cx) {
            Ok(None) => {}
            Ok(Some(report)) => eprintln!("{report}"),
            Err(report) => panic!("{report}"),
        }
        install_test_patterns(cx).expect("the test-pattern packs install");
        let evidence = ThemeProof::evidence();
        for (ix, x) in [20., 760.].into_iter().enumerate() {
            let evidence = evidence.clone();
            cx.open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(Bounds::new(point(px(x), px(60.)), size(px(720.), px(880.))))),
                    titlebar: Some(TitlebarOptions { title: Some(format!("Marlotte theme proof, window {}", ix + 1).into()), ..Default::default() }),
                    ..Default::default()
                },
                |window, cx| cx.new(|cx| {
                    let proof = ThemeProof::new(evidence, cx);
                    theme::follow_reduce_motion(window, cx);
                    window.focus(&proof.draft_focus, cx);
                    proof
                }),
            ).expect("the window opens");
        }
        cx.activate(true);
    });
}
