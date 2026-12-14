//! The socket listener: `<home>/fleet.sock`, mode 0600, answering only the macOS user who owns
//! The Engine's home. A caller here is `{ kind, id, via: socket, uid }` and holds every permission.

use std::fs;
use std::future::Future;
use std::io;
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};

use axum::extract::connect_info::Connected;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::Response;
use axum::serve::IncomingStream;
use axum::Router;
use marlotte_engine::api::{parse_caller_header, Caller, ErrorCode, EngineError, CALLER_HEADER};
use tokio::net::UnixListener;

use crate::routes::refuse;

/// The bound socket, removed when it stops serving.
pub(crate) struct SocketListener {
    listener: UnixListener,
    path: PathBuf,
    /// The Engine's own user: the owner of its home folder.
    engine_uid: u32,
}

impl SocketListener {
    /// Binds `<home>/fleet.sock`, removing a stale one first, which only the holder of
    /// `fleet.lock` may do. Call inside a tokio runtime.
    pub fn bind(home: &Path) -> io::Result<Self> {
        let path = home.join("fleet.sock");
        match fs::remove_file(&path) {
            Ok(()) => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e),
        }
        let listener = UnixListener::bind(&path)?;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
        Ok(Self {
            listener,
            engine_uid: fs::metadata(home)?.uid(),
            path,
        })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Serves `routes` with each request's caller resolved, until `shutdown`, then removes the
    /// socket file.
    pub async fn serve(self, routes: Router, shutdown: impl Future<Output = ()> + Send + 'static) -> io::Result<()> {
        let app = routes.layer(middleware::from_fn_with_state(self.engine_uid, resolve));
        let served = axum::serve(self.listener, app.into_make_service_with_connect_info::<Peer>())
            .with_graceful_shutdown(shutdown)
            .await;
        let _ = fs::remove_file(&self.path);
        served
    }
}

/// What the socket knows of the process at the other end.
#[derive(Clone, Copy, Debug)]
struct Peer {
    uid: Option<u32>,
}

impl Connected<IncomingStream<'_, UnixListener>> for Peer {
    fn connect_info(stream: IncomingStream<'_, UnixListener>) -> Self {
        Self {
            uid: stream.io().peer_cred().ok().map(|cred| cred.uid()),
        }
    }
}

/// Puts the request's [`Caller`] in its extensions, or refuses it.
async fn resolve(
    State(engine_uid): State<u32>,
    ConnectInfo(peer): ConnectInfo<Peer>,
    mut request: Request,
    next: Next,
) -> Response {
    match caller(engine_uid, peer.uid, request.headers().get(CALLER_HEADER)) {
        Ok(caller) => {
            request.extensions_mut().insert(caller);
            next.run(request).await
        }
        Err((status, error)) => refuse(status, error),
    }
}

/// The socket's caller: another macOS user is refused before any call; the `Marlotte-Caller`
/// header names the kind and id, `person:owner` when absent.
fn caller(
    engine_uid: u32,
    peer_uid: Option<u32>,
    header: Option<&HeaderValue>,
) -> Result<Caller, (StatusCode, EngineError)> {
    if peer_uid != Some(engine_uid) {
        return Err((
            StatusCode::FORBIDDEN,
            EngineError::new(ErrorCode::Forbidden, "The Engine answers only the macOS user who runs it."),
        ));
    }
    let bad = |message: String| (StatusCode::BAD_REQUEST, EngineError::new(ErrorCode::BadInput, message));
    let header = header
        .map(|value| value.to_str())
        .transpose()
        .map_err(|_| bad(format!("The {CALLER_HEADER} header must be plain text.")))?;
    let (kind, id) = parse_caller_header(header).map_err(|e| bad(e.0))?;
    Ok(Caller::socket(kind, id, peer_uid))
}

#[cfg(test)]
mod tests {
    use marlotte_engine::api::{CallerKind, Grants, Via};

    use super::*;

    #[test]
    fn another_user_is_refused_before_any_call() {
        let header = HeaderValue::from_static("job:8b03ffe6");
        let (status, error) = caller(501, Some(502), Some(&header)).unwrap_err();
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(error, EngineError::new(ErrorCode::Forbidden, "The Engine answers only the macOS user who runs it."));
        assert_eq!(caller(501, None, None).unwrap_err().0, StatusCode::FORBIDDEN);
    }

    #[test]
    fn the_header_names_the_caller_and_the_socket_adds_the_uid() {
        let header = HeaderValue::from_static("job:8b03ffe6");
        let legacy = caller(501, Some(501), Some(&header)).unwrap();
        assert_eq!((legacy.kind, legacy.id.as_str(), legacy.via, legacy.uid), (CallerKind::LegacyJob, "8b03ffe6", Via::Socket, Some(501)));
        assert_eq!(legacy.grants, Grants::all());

        let owner = caller(501, Some(501), None).unwrap();
        assert_eq!((owner.kind, owner.id.as_str()), (CallerKind::Person, "owner"));
    }

    #[test]
    fn a_header_engine_cannot_read_is_a_bad_request() {
        let header = HeaderValue::from_static("robot:x");
        let (status, error) = caller(501, Some(501), Some(&header)).unwrap_err();
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::BadInput);
        assert!(error.message.contains("not a caller kind"), "{}", error.message);
    }
}
