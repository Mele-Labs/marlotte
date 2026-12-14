//! `settings.get` and `settings.set`, and the settings Engine has.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const ATTACHMENTS_MAX_BYTES: &str = "retention.attachments_max_bytes";
pub const REPORT_MAX_AGE_DAYS: &str = "retention.report_max_age_days";

/// A setting Engine has: its key, default and the whole numbers it accepts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SettingSpec {
    pub key: &'static str,
    pub default: u64,
    pub min: u64,
    pub max: u64,
}

pub const SETTINGS: [SettingSpec; 2] = [
    SettingSpec {
        key: ATTACHMENTS_MAX_BYTES,
        default: 2 * 1024 * 1024 * 1024,
        min: 1,
        max: i64::MAX as u64,
    },
    SettingSpec {
        key: REPORT_MAX_AGE_DAYS,
        default: 90,
        min: 1,
        max: 36_500,
    },
];

impl SettingSpec {
    pub fn find(key: &str) -> Option<&'static SettingSpec> {
        SETTINGS.iter().find(|spec| spec.key == key)
    }
}

/// `settings.get` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Settings {
    pub settings: Vec<Setting>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Setting {
    pub key: String,
    pub value: Value,
    pub default: Value,
}

/// `settings.set` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SetSetting {
    pub key: String,
    pub value: Value,
}

/// `settings.set` result, and the `settings.changed` event's data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SettingChanged {
    pub key: String,
    pub value: Value,
    pub previous: Value,
}
