//! A client of Marlotte's Engine: calls on `POST /v1/call` and the `GET /v1/events` stream, over
//! the socket file in the Engine's home, and starting `marlotte-fleetd` when no Engine answers. The app
//! and the `marlotte` CLI link this crate and `marlotte-engine-api`, never the store, so neither
//! compiles SQLite. The design is `docs/fleet/api.md`.

pub mod bound_thread;
mod bundle;
mod error;
mod lifecycle;
mod start;
mod stream;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use http_body_util::{BodyExt, Full};
use hyper::body::Bytes;
use hyper::header::{CONTENT_TYPE, HOST};
use hyper::{Request, StatusCode};
use hyper_util::rt::TokioIo;
use marlotte_engine_api::{catalogue, Call, Reply, CALLER_HEADER};
use tokio::net::UnixStream;

pub use bundle::{build_mismatch, build_of, installed_app, sha256_hex};
pub use error::ClientError;
pub use lifecycle::{
    launchd_domain, launchd_pid, Launchctl, LaunchctlOutput, Restarted, Stopped, SystemLaunchctl, LAUNCHD_LABEL,
    STOP_WAIT,
};
pub use start::{find_engined, Started, ENGINED, ENGINED_NOT_FOUND, START_WAIT};
pub use stream::{EventStream, StreamItem};

/// The environment variable that moves the Engine's home, as tests do.
pub const HOME_ENV: &str = "MARLOTTE_FLEET_HOME";
/// The environment variable naming who calls, as `kind:id`, such as `agent:8b03ffe6`.
pub const CALLER_ENV: &str = "MARLOTTE_CALLER";

/// The longest socket path macOS binds: `sun_path` is 104 bytes, one of them the closing NUL.
pub const SOCKET_PATH_MAX: usize = 103;
/// Why an Engine last refused to start, written in its home before it exits on a failure and removed once it listens.
pub const REFUSED_FILE: &str = "fleet.refused";

/// `MARLOTTE_FLEET_HOME`, else `~/Library/Application Support/Marlotte/Fleet/`. The same rule as
/// `marlotte_engine::default_home`, kept here so a client links no store.
pub fn default_home() -> Result<PathBuf, ClientError> {
    if let Some(home) = std::env::var_os(HOME_ENV).filter(|home| !home.is_empty()) {
        return Ok(PathBuf::from(home));
    }
    standard_home().ok_or(ClientError::NoHome)
}

/// This Mac's own Engine home, `~/Library/Application Support/Marlotte/Fleet/` under `HOME`, whatever
/// `MARLOTTE_FLEET_HOME` says. `None` when `HOME` is not set.
pub fn standard_home() -> Option<PathBuf> {
    let user = std::env::var_os("HOME").filter(|home| !home.is_empty())?;
    Some(standard_home_in(Path::new(&user)))
}

/// The Engine home of the user whose home folder is `user_home`.
pub fn standard_home_in(user_home: &Path) -> PathBuf {
    user_home.join("Library/Application Support/Marlotte/Fleet")
}

/// Whether `home` is [`standard_home`], as named or as it resolves, such as through `MARLOTTE_FLEET_HOME` naming it.
pub fn is_standard_home(home: &Path) -> bool {
    standard_home().is_some_and(|standard| same_place(home, &standard))
}

pub(crate) fn same_place(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// How long an Engine that accepts connections may take to answer a call, or to open its event stream.
pub const ANSWER_WAIT: std::time::Duration = std::time::Duration::from_secs(10);

/// Talks to the Engine whose home is `home`. Each call opens its own connection to the socket.
#[derive(Clone)]
pub struct EngineClient {
    home: PathBuf,
    /// Who calls: one of `Marlotte-Caller`, `Marlotte-Owner` or `Marlotte-Binding`, with its value.
    caller: Option<(&'static str, String)>,
}

/// Names the header it sends, never a token.
impl std::fmt::Debug for EngineClient {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let caller = self.caller.as_ref().map(|(name, value)| match *name {
            CALLER_HEADER => format!("{name}: {value}"),
            _ => format!("{name}: <token>"),
        });
        f.debug_struct("EngineClient").field("home", &self.home).field("caller", &caller).finish()
    }
}

impl EngineClient {
    /// A client of the Engine in `home`, sending no `Marlotte-Caller` (Engine takes `person:owner`).
    pub fn at(home: impl Into<PathBuf>) -> Self {
        Self {
            home: home.into(),
            caller: None,
        }
    }

    /// A client of the Engine in [`default_home`], calling as `MARLOTTE_CALLER` when it is set.
    /// Touches nothing: the first call finds out whether the Engine runs.
    pub fn from_env() -> Result<Self, ClientError> {
        let caller = std::env::var(CALLER_ENV).ok().filter(|caller| !caller.is_empty());
        Ok(Self {
            home: default_home()?,
            caller: caller.map(|caller| (CALLER_HEADER, caller)),
        })
    }

    /// Calls as `caller`, `kind:id`, sent as the `Marlotte-Caller` header.
    pub fn with_caller(mut self, caller: impl Into<String>) -> Self {
        self.caller = Some((CALLER_HEADER, caller.into()));
        self
    }

    /// The header and value this client sends to say who calls, if any.
    pub(crate) fn caller_header(&self) -> Option<(&'static str, &str)> {
        self.caller.as_ref().map(|(name, value)| (*name, value.as_str()))
    }

    /// [`EngineClient::from_env`], once its socket accepts a connection.
    pub async fn connect() -> Result<Self, ClientError> {
        let client = Self::from_env()?;
        client.open().await?;
        Ok(client)
    }

    /// [`EngineClient::from_env`], starting `marlotte-fleetd` when no Engine answers: the one beside
    /// this program, else the one on `PATH`. Waits up to [`START_WAIT`] for it to answer.
    pub async fn connect_or_start() -> Result<Self, ClientError> {
        let client = Self::from_env()?;
        client.start_if_missing(find_engined().as_deref()).await?;
        Ok(client)
    }

    pub fn home(&self) -> &Path {
        &self.home
    }

    pub fn socket_path(&self) -> PathBuf {
        self.home.join("fleet.sock")
    }

    /// Whether an Engine accepts connections on the socket now.
    pub async fn is_running(&self) -> bool {
        UnixStream::connect(self.socket_path()).await.is_ok()
    }

    pub(crate) async fn open(&self) -> Result<UnixStream, ClientError> {
        let socket = self.socket_path();
        UnixStream::connect(&socket).await.map_err(|e| {
            ClientError::Unreachable(format!("The Engine isn't running: nothing answers on {} ({e}).", socket.display()))
        })
    }

    /// Runs one operation. An error reply is `Ok`, with `ok: false`; `Err` means the call never
    /// got a reply from the Engine. It waits [`ANSWER_WAIT`] for one. With none by then, or with the connection broken,
    /// a call that was sent and can change something is [`ClientError::OutcomeUnknown`].
    pub async fn call(&self, call: Call) -> Result<Reply, ClientError> {
        let op = call.op.clone();
        let sent = AtomicBool::new(false);
        // One that was never sent did nothing. An operation this client doesn't know may change something.
        // The catalogue calls `threads.mark_read` a read, since it takes no idempotency key, but it moves the read mark.
        let changes = || {
            sent.load(Ordering::Relaxed)
                && (op == "threads.mark_read"
                    || catalogue().operations.iter().find(|known| known.name == op).is_none_or(|known| known.mutating))
        };
        match tokio::time::timeout(ANSWER_WAIT, self.exchange(call, &sent)).await {
            Err(_) if changes() => Err(ClientError::OutcomeUnknown(format!(
                "The Engine took this and gave no answer in {} seconds, so whether it was done isn't known. Look before you send it again. {} may say why.",
                ANSWER_WAIT.as_secs(),
                self.home.join("fleet.log").display()
            ))),
            Err(_) => Err(self.not_answering()),
            Ok(Err(ClientError::Transport(broke))) if changes() => {
                Err(ClientError::OutcomeUnknown(format!("{broke} Whether this was done isn't known. Look before you send it again.")))
            }
            Ok(outcome) => outcome,
        }
    }

    pub(crate) fn not_answering(&self) -> ClientError {
        ClientError::NotAnswering(format!(
            "The Engine is running but isn't answering: it gave no answer in {} seconds. It was left as it is. Try again in a moment. {} may say why.",
            ANSWER_WAIT.as_secs(),
            self.home.join("fleet.log").display()
        ))
    }

    /// Sets `sent` once the Engine may have the call.
    async fn exchange(&self, call: Call, sent: &AtomicBool) -> Result<Reply, ClientError> {
        let body = serde_json::to_vec(&call).map_err(|e| ClientError::Transport(format!("The call did not encode: {e}.")))?;
        let mut request = Request::post("/v1/call")
            .header(HOST, "localhost")
            .header(CONTENT_TYPE, "application/json");
        if let Some((name, value)) = self.caller_header() {
            request = request.header(name, value);
        }
        let request = request
            .body(Full::new(Bytes::from(body)))
            .map_err(|e| ClientError::Transport(format!("The call could not be sent: {e}.")))?;

        let stream = self.open().await?;
        let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream))
            .await
            .map_err(transport)?;
        let exchange = async move {
            sent.store(true, Ordering::Relaxed);
            let response = sender.send_request(request).await.map_err(|e| {
                // hyper cancels a request that it had not begun to write.
                sent.store(!e.is_canceled(), Ordering::Relaxed);
                transport(e)
            })?;
            drop(sender);
            let status = response.status();
            let body = response.into_body().collect().await.map_err(transport)?.to_bytes();
            Ok::<_, ClientError>((status, body))
        };
        // The connection ends once the sender is dropped and the reply is read.
        let (outcome, _) = futures_util::future::join(exchange, connection).await;
        let (status, body) = outcome?;
        if status != StatusCode::OK {
            return Err(error::rejected(status.as_u16(), &body));
        }
        serde_json::from_slice(&body).map_err(|e| ClientError::Transport(format!("Engine's reply did not read: {e}.")))
    }
}

/// The crew credentials, built only under `--cfg crew_messaging` (crew-messaging plan §3.13.3).
#[allow(unexpected_cfgs)]
mod credentials {
    #[cfg(crew_messaging)]
    mod crew {
        use super::super::*;
        use marlotte_engine_api::{BINDING_HEADER, OWNER_HEADER};

        impl EngineClient {
            /// Calls as the owner, presenting the owner token as `Marlotte-Owner` in place of any caller.
            pub fn with_owner_token(mut self, token: impl Into<String>) -> Self {
                self.caller = Some((OWNER_HEADER, token.into().trim().to_owned()));
                self
            }

            /// Calls as a crew binding, presenting its token as `Marlotte-Binding` in place of any caller.
            pub fn with_binding_token(mut self, token: impl Into<String>) -> Self {
                self.caller = Some((BINDING_HEADER, token.into().trim().to_owned()));
                self
            }
        }
    }
}

/// The owner's crew structure, built only under `--cfg crew_messaging`, as the owner credential it needs is.
#[allow(unexpected_cfgs)]
pub mod structure {
    #[cfg(crew_messaging)]
    mod owner;
    #[cfg(crew_messaging)]
    pub use owner::{CrewStructureClient, StructureChange, StructureError, StructureSave};
}

/// The owner's release of a role's holder, built only under `--cfg crew_messaging` for the same reason.
#[allow(unexpected_cfgs)]
pub mod release {
    #[cfg(crew_messaging)]
    mod holder;
    #[cfg(crew_messaging)]
    pub use holder::{CrewReleaseClient, HolderRelease, HolderShown, ReleaseError, Seat, SeatShown};
}

#[allow(unexpected_cfgs)]
mod owner_calls {
    #[cfg(crew_messaging)]
    pub(crate) mod dialogue;
    #[cfg(crew_messaging)]
    mod call;
    #[cfg(crew_messaging)]
    pub(crate) use call::{Answer, OwnerCalls};
}

#[allow(unexpected_cfgs)]
pub mod owner_dialogue {
    #[cfg(crew_messaging)]
    pub use super::owner_calls::dialogue::{OwnerDialogue,Wake,Watch};
}

fn transport(e: hyper::Error) -> ClientError {
    ClientError::Transport(format!("The connection to the Engine failed: {e}."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn with_no_home_folder_there_is_no_engine_to_look_for() {
        let saved = (std::env::var_os(HOME_ENV), std::env::var_os("HOME"));
        std::env::remove_var(HOME_ENV);
        std::env::remove_var("HOME");
        let found = default_home();
        let client = EngineClient::from_env();
        std::env::set_var("HOME", "/Users/someone");
        let fallback = default_home();
        std::env::set_var(HOME_ENV, "/tmp/mf-moved");
        let moved = default_home();
        for (name, value) in [(HOME_ENV, saved.0), ("HOME", saved.1)] {
            match value {
                Some(value) => std::env::set_var(name, value),
                None => std::env::remove_var(name),
            }
        }

        assert_eq!(found, Err(ClientError::NoHome));
        assert_eq!(client.unwrap_err().to_string(), "Can't find a home folder: set MARLOTTE_FLEET_HOME.");
        assert!(!ClientError::NoHome.is_unreachable());
        assert_eq!(fallback, Ok(PathBuf::from("/Users/someone/Library/Application Support/Marlotte/Fleet")));
        assert_eq!(moved, Ok(PathBuf::from("/tmp/mf-moved")));
    }
}
pub mod qualified;

#[doc(hidden)]
pub mod interaction;
