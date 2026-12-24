//! How the owner arranged the enrolled Ship's Voyage overviews. The caller names a Voyage, an
//! arrangement and an idempotency key, never a Ship or a credential.
use super::{DesktopHost, PageError};
use marlotte_engine_api::{Layout, LayoutSet, Layouts, LayoutsList, LayoutsSet, ListLayouts, SetLayout};

impl DesktopHost {
    /// The Ship's own arrangement and this Voyage's, whichever were ever saved.
    pub async fn list_layouts(&self, voyage: String) -> Result<Layouts, PageError> {
        let input = ListLayouts {
            ship: self.app.ship.clone(),
            voyage: Some(voyage.clone()),
            limit: None,
            after: None,
        };
        let list = self.read_page_op::<LayoutsList>(input).await?;
        let asked = list.layouts.iter().all(|l| l.voyage.as_ref().is_none_or(|v| *v == voyage));
        asked.then_some(list).ok_or(PageError::Unavailable)
    }

    /// Without a Voyage, it is the Ship's own. The answer may hold a conflict, in which case nothing
    /// was saved. After `Unknown`, only the same change under the same key may be sent again.
    pub async fn set_layout(
        &self,
        voyage: Option<String>,
        base: u64,
        layout: Option<Layout>,
        key: String,
    ) -> Result<LayoutSet, PageError> {
        let input = SetLayout { ship: self.app.ship.clone(), voyage, base, layout };
        self.verify().map_err(|_| PageError::Unavailable)?;
        let said = self.send_page::<LayoutsSet>(&input, Some(key)).await?;
        answers(&said, &input).then_some(said).ok_or(PageError::Unknown)
    }
}

/// Whether the answer is for this change: the next number, the same one when nothing differed, or a
/// conflict that returns what was sent.
fn answers(said: &LayoutSet, input: &SetLayout) -> bool {
    let (saved, base) = (&said.saved, input.base);
    saved.voyage == input.voyage
        && match &said.conflict {
            None => {
                saved.layout == input.layout && (saved.number == base || base.checked_add(1) == Some(saved.number))
            }
            Some(conflict) => conflict.proposed == input.layout && conflict.base.number == base && saved.number != base,
        }
}

#[cfg(test)]
mod tests;
