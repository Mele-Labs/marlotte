//! Reads a repository's pull requests from GitHub, for real, and prints the answers. With a number, also that pull
//! request's description, checks and deployments, and the first page of its discussion and changed files. The
//! checkout's `origin` has to be the repository named.
//!
//!     cargo run -p marlotte-github --features by-hand --example read -- CHECKOUT OWNER/NAME [NUMBER]

use std::num::NonZeroU32;
use std::path::Path;
use std::process::ExitCode;

use marlotte_github::{FilePage, Reader, Recorded, Repository, Want};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (checkout, name, number) = match args.as_slice() {
        [checkout, name] => (checkout, name, None),
        [checkout, name, number] if number.parse::<NonZeroU32>().is_ok() => (checkout, name, number.parse().ok()),
        _ => {
            eprintln!("usage: read CHECKOUT OWNER/NAME [NUMBER]");
            return ExitCode::from(64);
        }
    };
    let Some(recorded) = Recorded::by_hand(name) else {
        eprintln!("{name:?} is not OWNER/NAME");
        return ExitCode::from(64);
    };
    let repository = match Repository::of(Path::new(checkout), &recorded) {
        Ok(repository) => repository,
        Err(why) => {
            eprintln!("No repository to read: {why:?}");
            return ExitCode::FAILURE;
        }
    };
    let reader = Reader::new();
    show(&reader.pulls(&repository, Want::Again));
    if let Some(number) = number {
        show(&reader.pull(&repository, number, Want::Again));
        show(&reader.comments(&repository, number, None, Want::Again));
        show(&reader.reviews(&repository, number, None, Want::Again));
        show(&reader.threads(&repository, number, None, Want::Again));
        show(&reader.files(&repository, number, FilePage::FIRST, Want::Again));
        show(&reader.checks(&repository, number, Want::Again));
        show(&reader.deployments(&repository, number, Want::Again));
    }
    ExitCode::SUCCESS
}

/// As ASCII, so nothing in a title can move the cursor or reorder the text.
fn show(answer: &impl serde::Serialize) {
    let text = serde_json::to_string_pretty(answer).expect("an answer is plain data");
    let mut units = [0; 2];
    for c in text.chars() {
        match c {
            '\n' | ' '..='~' => print!("{c}"),
            _ => c.encode_utf16(&mut units).iter().for_each(|unit| print!("\\u{unit:04x}")),
        }
    }
    println!();
}
