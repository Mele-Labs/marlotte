//! Marlotte: the Mac app, drawn with gpui. For now it holds the Voyage row and its interchange proof.

pub mod app;
pub mod design_lab;
pub mod fleet;
pub mod glyphs;
pub mod inspector;
pub mod labels;
pub mod plugin_host;
pub mod plugin_proof;
pub mod shared_states;
pub mod theme;
pub mod theme_proof;
pub mod toast;
pub mod view_state;
pub mod voyage_row_fixture;
pub mod voyage_slice;

#[cfg(test)]
mod interchange_fixture;
