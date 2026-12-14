//! The running service: the listeners and the hourly sweep, over one [`Engine`].

use std::future::Future;
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use marlotte_engine::Engine;
use tokio::sync::watch;
use tokio::time::MissedTickBehavior;

use crate::instance::Instance;
use crate::listeners::socket::SocketListener;
use crate::log::log;
use crate::routes::{self, AppState};

/// How often Engine sweeps for retention, beside the sweep after each `reports.create`. It is
/// The Engine's only timer.
pub const SWEEP_EVERY: Duration = Duration::from_secs(60 * 60);

/// The Engine bound to its socket, ready to serve.
pub struct Server {
    engine: Arc<Engine>,
    socket: SocketListener,
    _instance: Instance,
}

impl Server {
    /// Binds `<engine home>/fleet.sock`. `instance` is the home's lock, held until the server
    /// ends; only its holder may replace a stale socket. Call inside a tokio runtime.
    pub fn bind(engine: Arc<Engine>, instance: Instance) -> io::Result<Self> {
        if instance.home() != engine.home() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "The lock held is for another Engine home.",
            ));
        }
        let socket = SocketListener::bind(engine.home())?;
        Ok(Self {
            engine,
            socket,
            _instance: instance,
        })
    }

    pub fn socket_path(&self) -> &Path {
        self.socket.path()
    }

    /// Serves until `shutdown` completes, then closes open event streams, removes the socket
    /// and lets go of the lock.
    pub async fn run(self, shutdown: impl Future<Output = ()> + Send + 'static) -> io::Result<()> {
        let (stop, stopping) = watch::channel(false);
        let state = AppState {
            engine: self.engine.clone(),
            stopping,
        };
        let sweeping = tokio::spawn(sweep_hourly(self.engine.clone()));
        let served = self
            .socket
            .serve(routes::router(state), async move {
                shutdown.await;
                let _ = stop.send(true);
            })
            .await;
        sweeping.abort();
        served
    }
}

/// Sweeps once at start, catching up on time Engine was not running, then every hour.
async fn sweep_hourly(engine: Arc<Engine>) {
    let mut every_hour = tokio::time::interval(SWEEP_EVERY);
    every_hour.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        every_hour.tick().await;
        let engine = engine.clone();
        match tokio::task::spawn_blocking(move || engine.sweep()).await {
            Ok(Ok(swept)) if !swept.expired.is_empty() || !swept.pruned.is_empty() => log(format!(
                "The sweep removed reports {:?} and pruned the attachments of {:?}.",
                swept.expired, swept.pruned
            )),
            Ok(Ok(_)) => {}
            Ok(Err(error)) => log(format!("The sweep failed: {error}")),
            Err(_) => log("The sweep failed."),
        }
    }
}
