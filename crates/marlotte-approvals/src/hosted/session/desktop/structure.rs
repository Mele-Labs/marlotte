//! The owner's crew structure for the enrolled Ship, through the client enrollment supplied.
use super::DesktopHost;
use marlotte_engine_api::Structure;
use marlotte_engine_client::structure::{
    CrewStructureClient, StructureChange, StructureError, StructureSave,
};

impl DesktopHost {
    fn structure(&self) -> Result<CrewStructureClient, StructureError> {
        // Nothing is sent for an enrollment that no longer holds.
        self.verify().map_err(|_| StructureError::Unavailable)?;
        CrewStructureClient::new(self.app.client.clone(), self.app.ship.clone())
    }

    pub async fn read_structure(&self) -> Result<Structure, StructureError> {
        let chart = self.structure()?.read().await?;
        self.verify().map_err(|_| StructureError::Unavailable)?;
        Ok(chart)
    }

    /// An error means this call saved nothing. Once the change is sent, its outcome is reported
    /// even if enrollment has since failed, because an error would deny a saved change.
    pub async fn save_structure(
        &self,
        change: StructureChange,
    ) -> Result<StructureSave, StructureError> {
        self.structure()?.save(change).await
    }
}

#[cfg(test)]
pub(super) mod tests;
