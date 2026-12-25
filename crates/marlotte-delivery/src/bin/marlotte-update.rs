//! The updater beside the desktop app, in `Marlotte.app/Contents/MacOS`. See `marlotte_delivery::helper`. It works on
//! the app it is in and no other, and takes the build's name from that app.

use std::process::ExitCode;

use marlotte_delivery::{helper, installed_app};

fn build(app: &std::path::Path) -> Option<String> {
    let body = std::fs::read(app.join("Contents/Resources/build.json")).ok()?;
    serde_json::from_slice::<serde_json::Value>(&body).ok()?.get("build")?.as_str().map(str::to_string)
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let installed = std::env::current_exe().ok().and_then(|exe| installed_app(&exe)).and_then(|app| Some((build(&app)?, app)));
    let Some((build, app)) = installed else {
        eprintln!("marlotte-update works only from inside Marlotte.app");
        return ExitCode::from(64);
    };
    match helper::run(&args, app, &build, &helper::System, &mut std::io::stdin().lock(), &mut std::io::stdout()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("marlotte-update: {error}");
            ExitCode::FAILURE
        }
    }
}
