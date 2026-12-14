//! The Engine's listeners: each one accepts connections on its own transport and serves the same
//! routes (`POST /v1/call`, `GET /v1/events`, `GET /v1/health`).
//!
//! A listener's one other job is to resolve who is calling. It turns what its transport knows,
//! such as the socket's peer uid and the `Marlotte-Caller` header, into a
//! [`marlotte_engine::api::Caller`], or refuses the request before any route runs. The routes read
//! that caller from the request and hand it to `dispatch` unchanged, so permissions, receipts and
//! the event stream's `events.read` check are the same for every listener.
//!
//! Today there is `socket`, `<home>/fleet.sock`, for this Mac's user. The network listener for
//! Pocket and paired Macs is designed in `docs/fleet/api.md`, "The network listener, next slice":
//! a TLS listener on a TCP port whose caller is `{ kind, id, via: network, device }`, resolved
//! from a paired device's key, holding the grants that device was paired with. It is a module
//! beside `socket` with the same shape: bind, a layer that resolves the caller, and
//! `routes` served behind it. `Server::run` starts it beside the socket; no
//! route, operation or other listener changes.

pub(crate) mod socket;
