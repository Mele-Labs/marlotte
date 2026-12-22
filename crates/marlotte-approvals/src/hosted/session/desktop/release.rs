//! The owner's release of one role's holder in the enrolled Ship: a review, then a confirmation.
//! The review gives main a ticket for the binding it read. The binding itself stays here.
use super::DesktopHost;
use marlotte_engine_client::release::{
    CrewReleaseClient, HolderRelease, ReleaseError, Seat, SeatShown,
};
use serde::Serialize;
use std::{
    fmt,
    time::{Duration, Instant, SystemTime},
};

/// How long a review can be confirmed.
const LIFE: Duration = Duration::from_secs(60);

/// The one review that can still be confirmed.
pub(super) struct Review {
    ticket: String,
    seat: Seat,
    at: Instant,
    /// `Instant` stops while the Mac sleeps, and this clock can be set back. Either can expire it.
    clock: SystemTime,
}

impl Review {
    fn live(&self) -> bool {
        self.at.elapsed() < LIFE && self.clock.elapsed().is_ok_and(|age| age < LIFE)
    }
}

/// What main may show, and the ticket that confirms it. A vacant role has no ticket.
#[derive(Serialize)]
pub struct HolderReview {
    #[serde(flatten)]
    pub seat: SeatShown,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ticket: Option<String>,
}

/// This call released no one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HolderError {
    /// The ticket is unknown, used, expired or replaced by a later review.
    NotReviewed,
    Release(ReleaseError),
}

impl fmt::Display for HolderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotReviewed => f.write_str("Review the role again before releasing its holder."),
            Self::Release(error) => error.fmt(f),
        }
    }
}

impl std::error::Error for HolderError {}

impl From<ReleaseError> for HolderError {
    fn from(error: ReleaseError) -> Self {
        Self::Release(error)
    }
}

impl DesktopHost {
    fn enrolled(&self) -> Result<(), ReleaseError> {
        self.verify().map_err(|_| ReleaseError::Unavailable)
    }

    /// Reads the role, and only gives out what it read while enrollment still holds.
    async fn seat(&self, role: &str) -> Result<(CrewReleaseClient, Seat), ReleaseError> {
        self.enrolled()?;
        let client = CrewReleaseClient::new(self.app.client.clone(), self.app.ship.clone())?;
        let seat = client.seat(role).await?;
        self.enrolled()?;
        Ok((client, seat))
    }

    /// Takes the waiting review, so that no ticket is ever good twice.
    fn take_review(&self) -> Option<Review> {
        self.review.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    /// Who holds `role` now. Any earlier ticket stops working, even when this fails.
    pub async fn review_holder(&self, role: &str) -> Result<HolderReview, HolderError> {
        self.take_review();
        let (_, seat) = self.seat(role).await?;
        let shown = seat.shown();
        if seat.holder.is_none() {
            return Ok(HolderReview {
                seat: shown,
                ticket: None,
            });
        }
        let mut random = [0; 32];
        getrandom::getrandom(&mut random).map_err(|_| ReleaseError::Unavailable)?;
        let ticket: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
        *self.review.lock().unwrap_or_else(|e| e.into_inner()) = Some(Review {
            ticket: ticket.clone(),
            seat,
            at: Instant::now(),
            clock: SystemTime::now(),
        });
        Ok(HolderReview {
            seat: shown,
            ticket: Some(ticket),
        })
    }

    /// Releases the holder that `ticket` reviewed, if the role still reads the same. Trying uses
    /// up the waiting review, whatever the ticket and whatever comes of it.
    ///
    /// An error means this call released no one. Once the release is sent, its outcome is
    /// reported even if enrollment has since failed.
    pub async fn release_holder(&self, ticket: &str) -> Result<HolderRelease, HolderError> {
        let review = self
            .take_review()
            .filter(|review| review.ticket == ticket && review.live())
            .ok_or(HolderError::NotReviewed)?;
        let (client, now) = self.seat(&review.seat.role).await?;
        match &review.seat.holder {
            Some(holder) if now == review.seat => Ok(client.release(holder).await?),
            _ => Ok(HolderRelease::Changed),
        }
    }
}

#[cfg(test)]
mod tests;
