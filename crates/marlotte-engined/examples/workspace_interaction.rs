//! Disposable development entry. An attended build cannot fall back to a fixture.
#![allow(unexpected_cfgs)]
#[cfg(all(
    d3_probe,
    not(all(
        s6_live,
        s67_presend,
        s51_supervised,
        s5_offline,
        not(c2_fixture),
        not(d22_attended)
    ))
))]
compile_error!("D3 qualification requires the zero-turn supervised installed profile");
#[cfg(all(
    d3_assignment,
    any(
        all(s6_live, not(d3_mounted)),
        not(d22_desktop),
        not(s51_supervised),
        not(s5_offline)
    )
))]
compile_error!("D3 requires the supervised offline desktop fixture");
#[cfg(all(d3_native, not(d3_assignment)))]
compile_error!("native development replay requires the offline assignment profile");
#[cfg(s5_offline)]
#[allow(dead_code, unused_imports)]
#[path = "execution_host/channel.rs"]
mod channel;
#[cfg(s5_offline)]
#[path = "execution_host/codex_text.rs"]
mod codex_text;
#[cfg(s5_offline)]
#[cfg_attr(d22_desktop, allow(dead_code))]
#[path = "workspace_interaction/run.rs"]
mod run;
#[cfg(all(
    d3_mounted,
    not(all(s6_live, d3_native, d3_assignment, any(c2_fixture, d3_attended)))
))]
compile_error!("D3 requires exactly one enrolled execution route");
#[cfg(all(
    d3_attended,
    any(not(d3_mounted), c2_fixture, d22_attended, d3_probe, s67_presend)
))]
compile_error!("The single-use native assignment cannot mix with a fixture or another grant");
#[cfg(all(s5_offline, s51_supervised, s6_live, not(d3_mounted)))]
fn main() -> std::process::ExitCode {
    run::attended::main()
}
#[cfg(all(d22_desktop, s6_live, not(d3_mounted)))]
compile_error!("desktop fixture cannot enable provider operation");
#[cfg(all(d22_desktop, s5_offline, s51_supervised, any(d3_mounted, not(s6_live))))]
fn main() -> std::process::ExitCode {
    #[cfg(d3_assignment)]
    let result = run::assignment::run_assignment();
    #[cfg(not(d3_assignment))]
    let result = run::desktop::desktop();
    match result {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(reason) => {
            eprintln!("held {reason:?}");
            std::process::ExitCode::FAILURE
        }
    }
}
#[cfg(all(s5_offline, not(s6_live), not(d22_desktop)))]
fn main() {
    run::run()
}
#[cfg(not(s5_offline))]
fn main() {
    eprintln!("Disabled. Use the S5 offline development runner.");
}
