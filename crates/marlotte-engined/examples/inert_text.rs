//! Fixed C4 test executable. No arguments, command interpretation or provider.
use std::fs::{self, File};
use std::io::{self, BufRead, Read, Write};
use std::path::PathBuf;
use std::time::{Duration, Instant};

const LINE: &[u8] = b"How can I tell two pages with the same title apart?\n";

fn main() -> io::Result<()> {
    let evidence = PathBuf::from(std::env::var_os("C3_WITNESS").expect("test witness"));
    let mode = std::env::var("C3_CASE").expect("test case");
    let pid = std::process::id();
    let marker = |name: &str| evidence.join(format!("{name}.{pid}"));
    File::create_new(marker("start"))?;
    let deadline = Instant::now() + Duration::from_secs(8);
    while !marker("registered").exists() {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(10));
    }
    let mut output = io::stdout().lock();
    File::create_new(marker("ready"))?;
    let mut input = io::stdin().lock();
    if matches!(
        mode.as_str(),
        "wire" | "pressure" | "cancel_output" | "truncated"
    ) {
        let mut request = [0; 8];
        input.read_exact(&mut request)?;
        assert_eq!(&request, b"\xff\0\nnext\n");
        fs::write(marker("count"), request.len().to_string())?;
        io::stderr().write_all(b"decoy\n")?;
        output.write_all(b"\xff")?;
        output.flush()?;
        output.write_all(b"\0\r\n\nx\nx\n")?;
        if mode == "truncated" {
            output.write_all(b"tail")?
        }
        output.flush()?;
        assert_eq!(input.read(&mut [0; 1])?, 0);
        return Ok(());
    }
    let mut line = Vec::new();
    (&mut input).take(53).read_until(b'\n', &mut line)?;
    fs::write(marker("count"), line.len().to_string())?;
    if line.is_empty() {
        return Ok(());
    }
    if line != LINE {
        File::create_new(marker("rejected"))?;
        std::process::exit(3);
    }
    if !matches!(mode.as_str(), "stop_after" | "lost_write") {
        output.write_all(b"ack\nstarted\n")?;
        if mode == "saturation" {
            output.write_all(&[b'x'; 256])?;
        } else {
            output.write_all(b"answer result\ncompleted\n")?;
        }
        output.flush()?;
    }
    // Remain under host ownership until input closes. A second delivery fails.
    assert_eq!(input.read(&mut [0; 1])?, 0);
    Ok(())
}
