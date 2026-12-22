//! A socket in front of the Engine's that loses the acknowledgement of one `threads.post`.
//!
//! An `EngineClient` at [`Relay::home`] reaches the Engine through it, one connection for each call and one for the
//! stream. Every byte passes unchanged, except once: the relay reads the Engine's whole answer to the first
//! `threads.post`, hands it to the test and, when the test says so, closes the connection with none of it sent on.

use tokio::io::{copy_bidirectional, AsyncReadExt, AsyncWriteExt};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::Notify;

use super::*;

/// What the relay saw, in order.
#[derive(Debug)]
pub(super) enum Passed {
    /// A call it is about to send on.
    Asked(Call),
    /// The Engine's answer to the first `threads.post`, held until [`Relay::lose`].
    Kept(Box<Reply>),
}

pub(super) struct Relay {
    // Dropped in this order: the thread, then the folder its socket is in.
    _worker: Worker<()>,
    pub(super) passed: Receiver<Passed>,
    lose: Arc<Notify>,
    dir: tempfile::TempDir,
}

impl Relay {
    pub(super) fn to(engine: PathBuf) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let (ready, listening) = channel();
        let (tell, passed) = channel();
        let lose = Arc::new(Notify::new());
        let (path, told) = (dir.path().join("fleet.sock"), lose.clone());
        let worker = Worker::run(move |stopped| {
            runtime().block_on(async move {
                let listener = UnixListener::bind(path).unwrap();
                ready.send(()).unwrap();
                tokio::select! {
                    _ = stopped => {}
                    () = accept(&listener, engine.join("fleet.sock"), tell, told) => {}
                }
            });
        });
        listening.recv_timeout(WAIT).expect("the relay listens");
        Self { _worker: worker, passed, lose, dir }
    }

    pub(super) fn home(&self) -> &Path {
        self.dir.path()
    }

    /// Closes the connection of the answer it keeps.
    pub(super) fn lose(&self) {
        self.lose.notify_one();
    }
}

async fn accept(listener: &UnixListener, engine: PathBuf, tell: Sender<Passed>, lose: Arc<Notify>) {
    let mut lost = false;
    loop {
        let (mut client, _) = listener.accept().await.unwrap();
        let Some((asked, body)) = message(&mut client).await else { continue };
        let call = serde_json::from_slice::<Call>(&body).ok();
        let loses = !lost && call.as_ref().is_some_and(|call| call.op == "threads.post");
        lost |= loses;
        if let Some(call) = call {
            let _ = tell.send(Passed::Asked(call));
        }
        // With no Engine the client's connection closes unanswered.
        let Ok(mut engine) = UnixStream::connect(&engine).await else { continue };
        let (tell, lose) = (tell.clone(), lose.clone());
        tokio::spawn(async move {
            if engine.write_all(&asked).await.is_err() {
                return;
            }
            if !loses {
                let _ = copy_bidirectional(&mut client, &mut engine).await;
                return;
            }
            let (_, answer) = message(&mut engine).await.expect("the Engine answers the post");
            let _ = tell.send(Passed::Kept(serde_json::from_slice(&answer).unwrap()));
            lose.notified().await;
            drop(client);
        });
    }
}

/// One whole HTTP message, and its body by `content-length`. `None` when the other side closes first.
async fn message(from: &mut UnixStream) -> Option<(Vec<u8>, Vec<u8>)> {
    let mut read = Vec::new();
    loop {
        if let Some(head) = read.windows(4).position(|end| end == b"\r\n\r\n") {
            let length = std::str::from_utf8(&read[..head]).unwrap().lines().find_map(|line| {
                let (name, value) = line.split_once(':')?;
                name.eq_ignore_ascii_case("content-length").then(|| value.trim().parse::<usize>().unwrap())
            });
            let body = head + 4;
            if read.len() >= body + length.unwrap_or(0) {
                let body = read[body..].to_vec();
                return Some((read, body));
            }
        }
        if from.read_buf(&mut read).await.ok()? == 0 {
            return None;
        }
    }
}
