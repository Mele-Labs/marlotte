//! `settings.get` and `settings.set`.

use marlotte_engine_api::{
    EngineError, NoInput, SetSetting, Setting, SettingChanged, SettingSpec, Settings, SETTINGS,
    SETTINGS_CHANGED,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

use crate::engine::Ctx;
use crate::store::Internal;

/// A setting's current value, or its default when never set.
pub(crate) fn read(conn: &Connection, key: &str) -> Result<u64, EngineError> {
    let spec = SettingSpec::find(key)
        .ok_or_else(|| EngineError::internal(format!("The Engine has no setting {key}.")))?;
    let stored = conn
        .prepare_cached("SELECT value FROM settings WHERE key = ?1")
        .and_then(|mut stmt| stmt.query_row([key], |row| row.get::<_, String>(0)).optional())
        .internal()?;
    match stored {
        None => Ok(spec.default),
        Some(json) => serde_json::from_str(&json).internal(),
    }
}

pub(crate) fn get(ctx: &mut Ctx<'_>, _: NoInput) -> Result<Settings, EngineError> {
    let settings = SETTINGS
        .iter()
        .map(|spec| {
            Ok(Setting {
                key: spec.key.to_owned(),
                value: read(ctx.db, spec.key)?.into(),
                default: spec.default.into(),
            })
        })
        .collect::<Result<_, EngineError>>()?;
    Ok(Settings { settings })
}

pub(crate) fn set(ctx: &mut Ctx<'_>, input: SetSetting) -> Result<SettingChanged, EngineError> {
    let Some(spec) = SettingSpec::find(&input.key) else {
        let keys: Vec<&str> = SETTINGS.iter().map(|spec| spec.key).collect();
        return Err(EngineError::bad_input(
            "key",
            format!("The Engine has no setting {}; it has {}.", input.key, keys.join(" and ")),
        ));
    };
    let value = input
        .value
        .as_u64()
        .filter(|value| (spec.min..=spec.max).contains(value))
        .ok_or_else(|| {
            EngineError::bad_input(
                "value",
                format!(
                    "{} takes a whole number from {} to {}.",
                    spec.key, spec.min, spec.max
                ),
            )
        })?;
    let previous = read(ctx.db, spec.key)?;
    if value != previous {
        ctx.db
            .prepare_cached(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            )
            .and_then(|mut stmt| stmt.execute(params![spec.key, value.to_string()]))
            .internal()?;
    }
    let changed = SettingChanged {
        key: spec.key.to_owned(),
        value: Value::from(value),
        previous: Value::from(previous),
    };
    if value != previous {
        ctx.emit(SETTINGS_CHANGED, &changed)?;
    }
    Ok(changed)
}
