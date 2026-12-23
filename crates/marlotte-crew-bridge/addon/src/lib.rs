//! The desktop's native crew addon. It opens the one Ship it was sealed to when it was built, which
//! must already be enrolled on the dogfood home. It never enrolls, creates or repairs anything.
//!
//! The seal is three public values, compiled in. Nothing at run time can supply or change them:
//!
//!     MARLOTTE_BRIDGE_HOME="/Users/NAME/Library/Application Support/Marlotte Dogfood/Fleet" \
//!     MARLOTTE_BRIDGE_SHIP=SHIP MARLOTTE_BRIDGE_REPO=/path/to/checkout \
//!     RUSTFLAGS="--cfg crew_messaging" cargo build --release --locked \
//!         --manifest-path crates/marlotte-crew-bridge/addon/Cargo.toml
//!
//! A build without them loads, and refuses to open. Signing the result, reviewing its digest and
//! packaging it are separate steps.
#[cfg(not(crew_messaging))]
compile_error!("the crew addon needs --cfg crew_messaging");
#[cfg(all(feature = "disposable-desktop", not(debug_assertions)))]
compile_error!("a test addon has no release build");

#[cfg(all(feature = "messaging-review", feature = "disposable-desktop"))]
compile_error!("connection review requires a sealed non-disposable build");

#[cfg(all(feature = "messaging-dialogue", feature = "disposable-desktop"))]
compile_error!("enrolled messaging cannot use disposable desktop");

mod credential;
use marlotte_approvals::Approvals;
use marlotte_crew_bridge::{install_desktop, NativeCrew};
use marlotte_engine_client::EngineClient;
use std::{path::Path, sync::Arc};

struct Seal {
    home: &'static str,
    ship: &'static str,
    repo: &'static str,
}

const SEAL: Option<Seal> = match (
    option_env!("MARLOTTE_BRIDGE_HOME"),
    option_env!("MARLOTTE_BRIDGE_SHIP"),
    option_env!("MARLOTTE_BRIDGE_REPO"),
) {
    (Some(home), Some(ship), Some(repo)) => Some(Seal { home, ship, repo }),
    (None, None, None) => None,
    _ => panic!("seal the home, the Ship and the repository together"),
};

/// JavaScript sees one message for every refusal, from `take_desktop`.
fn refused<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The enrolled Ship did not open")
}

fn open() -> napi::Result<NativeCrew> {
    let Seal { home, ship, repo } = SEAL.ok_or_else(|| refused(()))?;
    let (hosts, trees) = (
        format!("{home}.crew-hosts/{ship}"),
        format!("{home}.crew-worktrees/{ship}"),
    );
    let (hosts, trees) = (Path::new(&hosts), Path::new(&trees));
    let enrolled = |client: EngineClient| {
        let app = Approvals::open(client, ship.into(), hosts).map_err(refused)?;
        NativeCrew::open(Arc::new(app), hosts, Path::new(repo), trees)
    };
    // The target and its enrollment have to hold before the owner's credential is touched.
    drop(enrolled(EngineClient::at(home))?);
    let token = credential::owner(Path::new(home)).map_err(refused)?;
    enrolled(EngineClient::at(home).with_owner_token(token))
}

#[napi::module_init]
fn init() {
    assert!(install_desktop(open));
}
