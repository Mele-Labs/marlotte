//! Marlotte's side of Fleet: the wire types and the one feed the Voyage slice reads. The fixture player implements
//! the feed now; Marlotte's Fleet client implements it later, with no change to what reads it.

pub mod fixture;
pub mod wire;

use wire::{Call, Reply, Streamed};

/// The feed's own connection, not a Fleet event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Connection {
    Connected,
    /// Lost. Nothing arrives until it resubscribes.
    Interrupted,
    /// Resubscribing from the last cursor.
    Reconnecting,
    /// Back, after replaying what it missed or reporting a gap.
    Resumed,
}

/// One thing the feed hands over.
#[derive(Clone, Debug, PartialEq)]
pub enum Delivery {
    Streamed(Streamed),
    /// The reply to the call sent with this idempotency key.
    Reply { key: String, reply: Reply },
    Connection(Connection),
}

pub trait Feed {
    /// The next delivery, in order, if one has arrived.
    fn poll(&mut self) -> Option<Delivery>;
    /// Sends `call`. Its reply arrives through `poll`.
    fn call(&mut self, call: Call);
}
