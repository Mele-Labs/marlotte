//! The owner's Pages for the enrolled Ship, through the client enrollment supplied.
//! The caller names a Page, a revision, text and an idempotency key. It never names
//! a Ship or a credential, and nothing here shares a Page or restores one.
use super::DesktopHost;
use marlotte_engine_api::{
    Call, CallerKind, ErrorCode, Operation, PageChange, PageList, PageListing,
    PageListingV2, PageRead, PageReceipt, PageSave, PageShown, PageVersion, PagesList, PagesListV2,
    PagesRead, PagesReadV2, PagesSave, Reply, Via,
};
use marlotte_engine_client::ClientError;
use serde::Serialize;
use std::time::Duration;

/// A save that has not answered by then may still be made.
const WAIT: Duration = Duration::from_secs(10);

/// Never carries the Engine's text, a path or a credential.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum PageError {
    /// Nothing was sent, or a read's answer could not be trusted.
    Unavailable,
    /// This Engine has no Pages.
    Unsupported,
    /// The Engine refused the call and saved nothing.
    Refused { code: ErrorCode },
    /// The save may have been made. Only the same change under the same key may be sent again.
    Unknown,
}

/// A list that says who saved each revision, or an older Engine's, which can't.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum PagesListed {
    Signed(PageListingV2),
    Plain(PageListing),
}

/// A revision, and who saved it when the Engine can say.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PageFound {
    pub version: PageVersion,
    pub saved_by: Option<String>,
}

impl From<PageShown> for PageFound {
    fn from(shown: PageShown) -> Self {
        Self {
            version: PageVersion {
                ship: shown.ship,
                page: shown.page,
                revision: shown.revision,
                title: shown.title,
                paragraphs: shown.paragraphs,
            },
            saved_by: Some(shown.saved_by),
        }
    }
}

impl DesktopHost {
    /// One page of the list, newest first. `before` is the last reply's `next_before`.
    pub async fn list_pages(&self, before: Option<String>) -> Result<PagesListed, PageError> {
        let input = PageList {
            ship: self.app.ship.clone(),
            limit: Some(PageList::MAX_LIMIT),
            before,
        };
        match self.read_page_op::<PagesListV2>(input.clone()).await {
            Err(PageError::Unsupported) => self
                .read_page_op::<PagesList>(input)
                .await
                .map(PagesListed::Plain),
            said => said.map(PagesListed::Signed),
        }
    }

    pub async fn read_page(
        &self,
        page: String,
        revision: Option<u64>,
    ) -> Result<PageFound, PageError> {
        let input = PageRead {
            ship: self.app.ship.clone(),
            page: page.clone(),
            revision,
        };
        let found = match self.read_page_op::<PagesReadV2>(input.clone()).await {
            Err(PageError::Unsupported) => PageFound {
                version: self.read_page_op::<PagesRead>(input).await?,
                saved_by: None,
            },
            said => said?.into(),
        };
        let read = &found.version;
        let asked = read.ship == self.app.ship
            && read.page == page
            && revision.is_none_or(|revision| read.revision == revision);
        asked.then_some(found).ok_or(PageError::Unavailable)
    }

    /// A receipt may hold a conflict, in which case nothing was saved. Once sent, the outcome is
    /// reported even if enrollment has since failed, because an error would deny a saved change.
    pub async fn save_page(
        &self,
        change: PageChange,
        key: String,
    ) -> Result<PageReceipt, PageError> {
        if !matches!(change, PageChange::Create { .. } | PageChange::Edit { .. }) {
            return Err(PageError::Refused {
                code: ErrorCode::Forbidden,
            });
        }
        let input = PageSave {
            ship: self.app.ship.clone(),
            change,
        };
        self.verify().map_err(|_| PageError::Unavailable)?;
        let receipt = self.send_page::<PagesSave>(&input, Some(key)).await?;
        if answers(&receipt, &input) {
            Ok(receipt)
        } else {
            Err(PageError::Unknown)
        }
    }

    pub(super) async fn read_page_op<O: Operation>(&self, input: O::Input) -> Result<O::Output, PageError> {
        // Nothing is sent for an enrollment that no longer holds, and nothing is shown for one.
        self.verify().map_err(|_| PageError::Unavailable)?;
        let read = self
            .send_page::<O>(&input, None)
            .await
            .map_err(|error| match error {
                PageError::Unknown => PageError::Unavailable,
                error => error,
            })?;
        self.verify().map_err(|_| PageError::Unavailable)?;
        Ok(read)
    }

    pub(super) async fn send_page<O: Operation>(
        &self,
        input: &O::Input,
        key: Option<String>,
    ) -> Result<O::Output, PageError> {
        let mut call = Call::of::<O>(input);
        call.idempotency_key = key;
        match tokio::time::timeout(WAIT, self.app.client.call(call)).await {
            Ok(Ok(reply)) => answer::<O>(reply),
            Ok(Err(ClientError::NoHome | ClientError::Unreachable(_))) => {
                Err(PageError::Unavailable)
            }
            Ok(Err(ClientError::Rejected { status, error })) if status < 500 => {
                Err(refused(error.code))
            }
            Ok(Err(_)) | Err(_) => Err(PageError::Unknown),
        }
    }
}

fn refused(code: ErrorCode) -> PageError {
    match code {
        ErrorCode::UnknownOp => PageError::Unsupported,
        // A fault inside the Engine does not say what it kept.
        ErrorCode::Internal => PageError::Unknown,
        code => PageError::Refused { code },
    }
}

/// Believes a reply only when its receipt is this operation's, made by the proved owner, and
/// agrees with it. A token that proves nobody is refused with a receipt that names no owner.
fn answer<O: Operation>(reply: Reply) -> Result<O::Output, PageError> {
    let receipt = &reply.receipt;
    let caller = &receipt.caller;
    let by_owner = receipt.id.starts_with("rc_")
        && caller.kind == CallerKind::Person
        && caller.id == "owner"
        && caller.via == Via::Socket
        && caller.authenticated
        && caller.binding.is_none()
        && receipt.owner_channel.as_deref() == Some("file");
    if receipt.op != O::NAME || receipt.v != Some(O::V) {
        return Err(PageError::Unknown);
    }
    match (reply.ok, reply.result, reply.error) {
        (true, Some(result), None) if by_owner && receipt.outcome == "ok" => {
            serde_json::from_value(result).map_err(|_| PageError::Unknown)
        }
        (false, None, Some(error))
            if receipt.outcome == error.code.as_str()
                && (by_owner || (error.code == ErrorCode::Forbidden && !caller.authenticated)) =>
        {
            Err(refused(error.code))
        }
        _ => Err(PageError::Unknown),
    }
}

/// Whether the receipt is for this change: the next revision of the same Page, or a conflict
/// that returns the Page as it stands.
fn answers(receipt: &PageReceipt, input: &PageSave) -> bool {
    let (page, base) = match &input.change {
        PageChange::Edit { page, base, .. } => (Some(page), *base),
        _ => (None, 0),
    };
    if page.is_some_and(|page| *page != receipt.page) {
        return false;
    }
    match &receipt.conflict {
        None => base.checked_add(1) == Some(receipt.revision),
        Some(conflict) => {
            page.is_some()
                && conflict.proposed == input.change
                && conflict.current.ship == input.ship
                && conflict.current.page == receipt.page
                && conflict.current.revision == receipt.revision
                && conflict.current.revision != base
        }
    }
}

#[cfg(test)]
pub(super) mod tests;
