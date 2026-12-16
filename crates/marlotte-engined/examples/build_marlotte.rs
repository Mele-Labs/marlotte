//! Development only. Inherited owner pipes, never a registered daemon route.
#![allow(unexpected_cfgs)]
#[cfg(not(all(unix, d22_desktop, build_voyage)))]
fn main() {
    std::process::exit(64)
}

#[cfg(all(unix, d22_desktop, build_voyage))]
fn main() -> std::process::ExitCode {
    if offline::run().is_err() {
        std::process::ExitCode::FAILURE
    } else {
        std::process::ExitCode::SUCCESS
    }
}

#[cfg(all(unix, d22_desktop, build_voyage))]
mod offline {
    #[cfg(any(s6_live, d22_attended, d3_assignment, d3_mounted))]
    compile_error!("Build Marlotte requires an isolated offline profile");
    use marlotte_engine::{api::interaction::build::*, interaction::build::Build};
    use marlotte_engine_client::interaction::build::Client;
    use serde_json::json;
    use std::io::{self, BufRead, Read, Write};

    fn send(out: &mut impl Write, value: serde_json::Value) -> io::Result<()> {
        writeln!(out, "{value}")?;
        out.flush()
    }
    pub fn run() -> io::Result<()> {
        let args: Vec<_> = std::env::args_os().skip(1).collect();
        let [mode, dir, scope] = args.as_slice() else {
            return Err(io::ErrorKind::InvalidInput.into());
        };
        let fresh = match mode.to_str() {
            Some("create") => true,
            Some("open") => false,
            _ => return Err(io::ErrorKind::InvalidInput.into()),
        };
        let scope = scope.to_str().ok_or(io::ErrorKind::InvalidInput)?;
        let mut out = io::stdout().lock();
        let mut input = io::stdin().lock();
        let Ok(port) = Build::open(dir.as_ref(), scope, fresh) else {
            send(&mut out, json!({"ok":false,"error":"held"}))?;
            return Err(io::ErrorKind::InvalidData.into());
        };
        let mut client = Client::new(port, scope.into());
        loop {
            let mut line = Vec::new();
            if input.by_ref().take(1025).read_until(b'\n', &mut line)? == 0 {
                return Ok(());
            }
            if line.len() > 1024 || !line.ends_with(b"\n") {
                send(&mut out, json!({"ok":false,"error":"invalid"}))?;
                return Err(io::ErrorKind::InvalidInput.into());
            }
            let result = serde_json::from_slice::<Request>(&line)
                .map_err(|_| Refusal::Invalid)
                .and_then(|request| client.call(request));
            match result {
                Ok(reply) => send(
                    &mut out,
                    json!({"ok":true,"objective":reply.objective,"state":reply.state,"replayed":reply.replayed}),
                )?,
                Err(error) => {
                    send(&mut out, json!({"ok":false,"error":error}))?;
                    if error == Refusal::Held {
                        return Err(io::ErrorKind::InvalidData.into());
                    }
                }
            }
        }
    }
}
