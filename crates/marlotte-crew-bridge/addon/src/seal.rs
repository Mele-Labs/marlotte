//! Fixed build inputs shared by the native opener and offline setup.
pub(crate) struct Seal {
    pub(crate) home: &'static str,
    pub(crate) ship: &'static str,
    pub(crate) repo: &'static str,
}

pub(crate) const SEAL: Option<Seal> = match (
    option_env!("MARLOTTE_BRIDGE_HOME"),
    option_env!("MARLOTTE_BRIDGE_SHIP"),
    option_env!("MARLOTTE_BRIDGE_REPO"),
) {
    (Some(home), Some(ship), Some(repo)) => Some(Seal { home, ship, repo }),
    (None, None, None) => None,
    _ => panic!("seal the home, the Ship and the repository together"),
};
