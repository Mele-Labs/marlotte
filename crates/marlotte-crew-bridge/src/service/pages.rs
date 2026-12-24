//! `listPages`, `readPage`, `savePage` and `arrangePage`, in the Engine's field names. Every result has a
//! `state`. JS names a Page, text and an idempotency key. The Ship and the owner stay here.
use super::{fault, NativeCrew};
use marlotte_approvals::hosted::session::desktop::{ListedPages, PageError};
use marlotte_engine_api::{ArrangeChange, PageChange};
use napi_derive::napi;
use serde_json::{json, Value};

fn invalid<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The Page is not valid.")
}

/// The Engine's own key rule, checked here so that a bad key is never an unknown outcome.
pub(super) fn keyed(key: &str) -> bool {
    !key.is_empty() && key.len() <= 128 && key.bytes().all(|b| b.is_ascii_graphic())
}

/// The cast is exact in this range, and JS has no integer type to check instead.
pub(super) fn whole(n: f64) -> Option<u64> {
    (n.fract() == 0.0 && (1.0..=9007199254740991.0).contains(&n)).then_some(n as u64)
}

fn plain(key: &str) -> napi::Result<()> {
    if !keyed(key) {
        return Err(invalid(()));
    }
    Ok(())
}

fn checked(change: &str, key: &str) -> napi::Result<PageChange> {
    plain(key)?;
    match serde_json::from_str(change).map_err(invalid)? {
        change @ (PageChange::Create { .. } | PageChange::Edit { .. }) => Ok(change),
        _ => Err(invalid(())),
    }
}

pub(super) fn told<T>(read: Result<T, PageError>, ok: impl FnOnce(T) -> Value) -> napi::Result<Value> {
    match read {
        Ok(value) => Ok(ok(value)),
        Err(error) => serde_json::to_value(error).map_err(fault),
    }
}

#[napi]
impl NativeCrew {
    /// `{state: "ok", list, places}`, whose rows have `saved_by` when the Engine can say, or `{state: "unavailable" | "unsupported" | "refused"}`.
    /// `places` says whether each row has its arrangement.
    #[napi]
    pub async fn list_pages(&self, before: Option<String>) -> napi::Result<Value> {
        told(
            self.host.list_pages(before).await,
            |list| json!({ "state": "ok", "places": matches!(list, ListedPages::Placed(_)), "list": list }),
        )
    }

    /// `{state: "ok", version, saved_by, saved_at}`, or as `listPages`. The last two are null from an older Engine. No revision means the latest.
    #[napi]
    pub async fn read_page(&self, page: String, revision: Option<f64>) -> napi::Result<Value> {
        let revision = revision
            .map(|n| whole(n).ok_or_else(|| invalid(())))
            .transpose()?;
        told(
            self.host.read_page(page, revision).await,
            |found| json!({ "state": "ok", "version": found.version, "saved_by": found.saved_by, "saved_at": found.saved_at }),
        )
    }

    /// `change` is a `create` or an `edit` as JSON text, because napi's own JSON value would
    /// panic on a BigInt and recurse without limit. Resolves to `{state: "saved", receipt}`,
    /// `{state: "conflict", receipt}`, `{state: "unknown"}`, or an outcome that saved nothing.
    #[napi]
    pub async fn save_page(&self, change: String, key: String) -> napi::Result<Value> {
        let change = checked(&change, &key)?;
        told(self.host.save_page(change, key).await, |receipt| {
            let state = if receipt.conflict.is_some() {
                "conflict"
            } else {
                "saved"
            };
            json!({ "state": state, "receipt": receipt })
        })
    }

    /// `change` is a `move`, an `archive` or an `unarchive` as JSON text, and `base` the number it
    /// was made from. Resolves to `{state: "arranged" | "conflict", arrangement}`, or as `savePage`.
    #[napi]
    pub async fn arrange_page(
        &self,
        page: String,
        base: f64,
        change: String,
        key: String,
    ) -> napi::Result<Value> {
        plain(&key)?;
        let change: ArrangeChange = serde_json::from_str(&change).map_err(invalid)?;
        if base.fract() != 0.0 || !(0.0..=9007199254740991.0).contains(&base) {
            return Err(invalid(()));
        }
        told(
            self.host.arrange_page(page, base as u64, change, key).await,
            |now| {
                let state = if now.conflict.is_some() {
                    "conflict"
                } else {
                    "arranged"
                };
                json!({ "state": state, "arrangement": now.arrangement })
            },
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_whole_create_or_edit_under_a_plain_key_is_read() {
        let create = r#"{"kind":"create","title":"<b>T</b>","paragraphs":["One"]}"#;
        assert!(checked(create, "k-1").is_ok());
        for key in ["", "a b", "é", &"k".repeat(129)] {
            assert!(checked(create, key).is_err(), "{key}");
        }
        for change in [
            "",
            "[]",
            r#"{"kind":"create","title":"T"}"#,
            r#"{"kind":"create","title":"T","paragraphs":[],"ship":"other"}"#,
            r#"{"kind":"restore","page":"p","base":2,"revision":1}"#,
            r#"{"kind":"share","page":"p","base":1,"reader":{"binding":"b","epoch":1},"allow":true}"#,
        ] {
            assert!(checked(change, "k-1").is_err(), "{change}");
        }
    }

    #[test]
    fn an_outcome_names_its_state_and_nothing_private() {
        let told = |error| told(Err::<(), _>(error), |()| json!({})).unwrap();
        assert_eq!(told(PageError::Unknown), json!({"state":"unknown"}));
        assert_eq!(told(PageError::Unsupported), json!({"state":"unsupported"}));
        assert_eq!(
            told(PageError::Refused {
                code: marlotte_engine_api::ErrorCode::TooLarge
            }),
            json!({"state":"refused","code":"too_large"})
        );
    }
}
