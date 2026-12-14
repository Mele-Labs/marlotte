//! Marlotte.app's launcher: which build this binary is, and how it was asked to start. The window is `main.rs`'s.

mod engine;

pub use engine::restart_engine_after_update;

/// The build this binary is. A Nightly's are stamped at compile time through `MARLOTTE_BUILD`, `MARLOTTE_CHANNEL` and
/// `MARLOTTE_COMMIT`, the same values `scripts/bundle-app` writes into the bundle; a plain `cargo build` is a dev build.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuildInfo {
    /// The release tag, such as `build-42-a681ef3`.
    pub build: String,
    pub channel: String,
    pub commit: String,
}

impl BuildInfo {
    pub fn current() -> Self {
        Self::from_parts(option_env!("MARLOTTE_BUILD"), option_env!("MARLOTTE_CHANNEL"), option_env!("MARLOTTE_COMMIT"))
    }

    /// A part that is unset or empty is a dev build's.
    pub fn from_parts(build: Option<&str>, channel: Option<&str>, commit: Option<&str>) -> Self {
        let part = |value: Option<&str>, default: &str| value.filter(|value| !value.is_empty()).unwrap_or(default).to_string();
        Self { build: part(build, "dev"), channel: part(channel, "dev"), commit: part(commit, "unknown") }
    }

    /// The line the window shows, such as `Marlotte · Nightly build-42-a681ef3`.
    pub fn label(&self) -> String {
        let mut channel = self.channel.chars();
        let channel: String = channel.next().map(|first| first.to_uppercase().chain(channel).collect()).unwrap_or_default();
        if self.build == "dev" {
            format!("Marlotte · {channel} build")
        } else {
            format!("Marlotte · {channel} {}", self.build)
        }
    }

    /// One line of JSON, what `--smoke` prints.
    pub fn json(&self) -> String {
        serde_json::json!({ "build": self.build, "channel": self.channel, "commit": self.commit }).to_string()
    }
}

/// How the app was asked to start.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Launch {
    /// `--hidden` and `--smoke` open the window without showing it or taking focus.
    pub show: bool,
    /// `--smoke` prints the build and quits once the window has opened.
    pub smoke: bool,
}

impl Launch {
    /// Arguments it does not know are ignored: macOS passes its own to an app it launches.
    pub fn parse(args: impl IntoIterator<Item = String>) -> Self {
        let (mut hidden, mut smoke) = (false, false);
        for arg in args {
            match arg.as_str() {
                "--hidden" => hidden = true,
                "--smoke" => smoke = true,
                _ => {}
            }
        }
        Self { show: !hidden && !smoke, smoke }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| arg.to_string()).collect()
    }

    #[test]
    fn an_unstamped_build_is_dev() {
        let info = BuildInfo::from_parts(None, Some(""), None);
        assert_eq!(info, BuildInfo { build: "dev".into(), channel: "dev".into(), commit: "unknown".into() });
        assert_eq!(info.label(), "Marlotte · Dev build");
    }

    #[test]
    fn a_nightly_names_its_tag() {
        let info = BuildInfo::from_parts(Some("build-42-a681ef3"), Some("nightly"), Some("a681ef3c0ffee"));
        assert_eq!(info.label(), "Marlotte · Nightly build-42-a681ef3");
        let json: serde_json::Value = serde_json::from_str(&info.json()).unwrap();
        assert_eq!(json, serde_json::json!({ "build": "build-42-a681ef3", "channel": "nightly", "commit": "a681ef3c0ffee" }));
        assert!(!info.json().contains('\n'));
    }

    #[test]
    fn hidden_and_smoke_never_show_the_window() {
        assert_eq!(Launch::parse(args(&[])), Launch { show: true, smoke: false });
        assert_eq!(Launch::parse(args(&["--hidden"])), Launch { show: false, smoke: false });
        assert_eq!(Launch::parse(args(&["--smoke"])), Launch { show: false, smoke: true });
        assert_eq!(Launch::parse(args(&["-NSDocumentRevisionsDebugMode", "YES"])), Launch { show: true, smoke: false });
    }
}
