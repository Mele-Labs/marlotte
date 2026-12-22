//! `readStructure()` and `saveStructure(change)`, in the Engine's field names.
//! JS names roles and a revision. The Ship, the owner and the idempotency key stay here.
use super::{fault, NativeCrew};
use marlotte_engine_client::structure::StructureChange;
use napi::bindgen_prelude::Either3;
use napi_derive::napi;
use serde_json::{Map, Value};
use std::collections::HashMap;

type Words = HashMap<String, String>;
/// Every field JS sent, so that one this build does not know is refused instead of dropped.
/// napi's own JSON value would panic on a BigInt and recurse without limit.
type Change = HashMap<String, Either3<f64, Vec<Words>, Words>>;

fn invalid<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The change is not valid.")
}

fn words(row: Words) -> Value {
    row.into_iter()
        .map(|(key, value)| (key, value.into()))
        .collect::<Map<_, _>>()
        .into()
}

fn checked(change: Change) -> napi::Result<StructureChange> {
    let mut fields = Map::new();
    for (key, value) in change {
        let value = match value {
            // The cast is exact in this range, and JS has no integer type to check instead.
            Either3::A(n) if n.fract() == 0.0 && (0.0..=f64::from(u32::MAX)).contains(&n) => {
                (n as u32).into()
            }
            Either3::A(_) => return Err(invalid(())),
            Either3::B(rows) => rows.into_iter().map(words).collect(),
            Either3::C(row) => words(row),
        };
        fields.insert(key, value);
    }
    serde_json::from_value(fields.into()).map_err(invalid)
}

#[napi]
impl NativeCrew {
    #[napi]
    pub async fn read_structure(&self) -> napi::Result<Value> {
        let chart = self.host.read_structure().await.map_err(refused)?;
        serde_json::to_value(chart).map_err(fault)
    }

    /// Resolves to `{state: "saved", chart}`, `{state: "conflict"}` or `{state: "unknown"}`.
    /// It throws or rejects only when this call saved nothing.
    #[napi]
    pub async fn save_structure(&self, change: Change) -> napi::Result<Value> {
        let saved = self
            .host
            .save_structure(checked(change)?)
            .await
            .map_err(refused)?;
        serde_json::to_value(saved).map_err(fault)
    }
}

/// The client's messages are fixed. None repeats the Engine, a path or a credential.
fn refused(error: marlotte_engine_client::structure::StructureError) -> napi::Error {
    napi::Error::from_reason(error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(revision: f64, extra: Option<&str>) -> Change {
        let role = |rows: &[(&str, &str)]| -> Words {
            rows.iter()
                .map(|(k, v)| ((*k).into(), (*v).into()))
                .collect()
        };
        let mut change = Change::from([
            ("expected_revision".into(), Either3::A(revision)),
            (
                "roles".into(),
                Either3::B(vec![role(&[("id", "cr_a"), ("reports_to", "cr_b")])]),
            ),
        ]);
        if let Some(key) = extra {
            change.insert(key.into(), Either3::C(role(&[("ship", "fixture")])));
        }
        change
    }

    #[test]
    fn a_change_keeps_what_js_named() {
        let read = checked(change(4294967295.0, Some("scope"))).unwrap();
        assert_eq!(read.expected_revision, u32::MAX);
        assert_eq!(read.scope.unwrap().ship, "fixture");
        assert_eq!(read.roles[0].id, "cr_a");
        assert_eq!(read.roles[0].reports_to.as_deref(), Some("cr_b"));
    }

    #[test]
    fn an_inexact_revision_or_a_field_it_does_not_know_is_refused() {
        for n in [-1.0, 0.5, 4294967296.0, f64::NAN, f64::INFINITY] {
            assert!(checked(change(n, None)).is_err(), "{n}");
        }
        for key in ["ship", "idempotency_key", "token"] {
            assert!(checked(change(0.0, Some(key))).is_err(), "{key}");
        }
        let mut role = change(0.0, None);
        role.insert(
            "roles".into(),
            Either3::B(vec![[
                ("id".into(), "cr_a".into()),
                ("title".into(), "Captain".into()),
            ]
            .into()]),
        );
        assert!(checked(role).is_err());
    }
}
