//! `listLayouts` and `setLayout`, in the Engine's field names. Every result has a `state`, as in
//! `pages`. JS names a Voyage, an arrangement and an idempotency key.
use super::{
    pages::{keyed, told},
    NativeCrew,
};
use marlotte_engine_api::SetLayout;
use napi_derive::napi;
use serde_json::{json, Map, Value};

fn invalid<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The arrangement is not valid.")
}

fn checked(change: &str, key: &str) -> napi::Result<SetLayout> {
    let mut sent: Map<String, Value> = serde_json::from_str(change).map_err(invalid)?;
    // The host names the Ship, so a caller that does is wrong.
    if !keyed(key) || sent.insert("ship".into(), json!("")).is_some() {
        return Err(invalid(()));
    }
    serde_json::from_value(sent.into()).map_err(invalid)
}

#[napi]
impl NativeCrew {
    /// `{state: "ok", list}`: the Ship's own arrangement and this Voyage's, whichever were ever saved.
    #[napi]
    pub async fn list_layouts(&self, voyage: String) -> napi::Result<Value> {
        told(self.host.list_layouts(voyage).await, |list| json!({ "state": "ok", "list": list }))
    }

    /// `change` is `{voyage?, base, layout}` as JSON text. `{state: "saved", saved}`, `{state:
    /// "conflict", saved}` with what holds instead, `{state: "unknown"}`, or an outcome that saved nothing.
    #[napi]
    pub async fn set_layout(&self, change: String, key: String) -> napi::Result<Value> {
        let SetLayout { voyage, base, layout, .. } = checked(&change, &key)?;
        told(self.host.set_layout(voyage, base, layout, key).await, |said| {
            json!({ "state": if said.conflict.is_some() { "conflict" } else { "saved" }, "saved": said.saved })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::checked;

    #[test]
    fn a_change_says_what_it_clears_and_names_no_ship() {
        assert!(checked(r#"{"voyage":"v","base":0,"layout":{"v":1,"blocks":[]}}"#, "k").unwrap().layout.is_some());
        assert!(checked(r#"{"base":3,"layout":null}"#, "k").unwrap().layout.is_none());
        for change in ["", "[]", r#"{"base":3}"#, r#"{"base":-1,"layout":null}"#, r#"{"ship":"s","base":0,"layout":null}"#, r#"{"base":0,"layout":{}}"#] {
            assert!(checked(change, "k").is_err(), "{change}");
        }
        assert!(checked(r#"{"base":3,"layout":null}"#, "").is_err());
    }
}
