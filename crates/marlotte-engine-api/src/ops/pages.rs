//! Local Ship Pages pilot. These types are intentionally not advertised in
//! the default catalogue. Only the enrolled disposable Engine registers them.
//! Identity is resolved by the host. A reader is the target of a sharing
//! decision, never the identity of the caller.
//!
//! Integration order (local pilot, docs/contracts/app.md, Document journey):
//! 1. Bind pages.read v1 (PageRead -> PageVersion) and pages.save v1
//!    (PageSave -> PageReceipt) to explicit checks like crew.set_structure. No asserted
//!    socket grants. Require the authenticated Ship owner for mutations.
//!    Resolve the caller at dispatch, then check membership and the exact
//!    revision grant in the transaction. Recheck before any receipt replay.
//! 2. Require the envelope idempotency key on every save. Enforce limits
//!    before committing, including space for both versions on a conflict.
//!    Restore appends a new revision. A conflict is never a successful edit.
//! 3. Expose operations in the catalogue only with authenticated integration
//!    tests for denial, cross-Ship isolation, replay and restart. Use the
//!    same client for the desktop and operator. Never migrate private drafts
//!    silently. A Voyage links to a Ship Page without owning its contents.
use super::{Operation, Permission};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageRead {
    pub ship: String,
    pub page: String,
    /// Latest by default. Granting one version does not grant a newer head.
    pub revision: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageSave {
    pub ship: String,
    pub change: PageChange,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum PageChange {
    Create {
        title: String,
        paragraphs: Vec<String>,
    },
    Edit {
        page: String,
        base: u64,
        title: String,
        paragraphs: Vec<PagePart>,
    },
    Share {
        page: String,
        base: u64,
        reader: PageReader,
        allow: bool,
    },
    Restore {
        page: String,
        base: u64,
        revision: u64,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageReader {
    pub binding: String,
    pub epoch: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PagePart {
    /// Absent or null requests a new identity. Existing IDs must belong to the base.
    pub id: Option<String>,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageParagraph {
    pub id: String,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageVersion {
    pub ship: String,
    pub page: String,
    pub revision: u64,
    pub title: String,
    pub paragraphs: Vec<PageParagraph>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageConflict {
    pub base: PageVersion,
    pub current: PageVersion,
    pub proposed: PageChange,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageReceipt {
    pub id: String,
    pub page: String,
    pub revision: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict: Option<PageConflict>,
}

// No static permission is sufficient here. Registration requires the
// Engine checks above, including the binding epoch for a shared read.
operation!(
    /// Read a specific Ship Page as its owner or an explicitly permitted reader.
    PagesRead, "pages.read", 1, None, false, PageRead, PageVersion
);
operation!(
    /// Owner-only mutation, keyed by the call envelope's idempotency key.
    PagesSave, "pages.save", 1, None, true, PageSave, PageReceipt
);

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json, to_value};

    #[test]
    fn private_creation_and_sharing_are_separate_requests() {
        let mut input = json!({"ship":"atlas","change":{"kind":"create","title":"Plan","paragraphs":["First"]}});
        let save: PageSave = from_value(input.clone()).unwrap();
        assert_eq!(to_value(save).unwrap(), input);
        input["change"]["reader"] = json!({"binding":"bd_abc","epoch":1});
        assert!(from_value::<PageSave>(input).is_err());

        let mut share = json!({"ship":"atlas","change":{"kind":"share","page":"page1","base":2,
          "reader":{"binding":"bd_abc","epoch":1},"allow":true}});
        let save: PageSave = from_value(share.clone()).unwrap();
        assert_eq!(to_value(save).unwrap(), share);
        share["change"]["reader"]
            .as_object_mut()
            .unwrap()
            .remove("epoch");
        assert!(from_value::<PageSave>(share).is_err());
    }

    #[test]
    fn request_cannot_supply_the_authenticated_caller_or_a_different_ship() {
        let mut read = json!({"ship":"atlas","page":"page1","revision":3});
        assert!(from_value::<PageRead>(read.clone()).is_ok());
        read["authenticated"] = json!(true);
        assert!(from_value::<PageRead>(read).is_err());
        let mut save = json!({"ship":"atlas","change":{"kind":"restore","page":"page1","base":4,"revision":1}});
        assert!(from_value::<PageSave>(save.clone()).is_ok());
        save["change"]["ship"] = json!("other");
        assert!(from_value::<PageSave>(save).is_err());
    }

    #[test]
    fn stale_edit_preserves_identity_and_both_versions() {
        let base = PageVersion {
            ship: "atlas".into(),
            page: "page1".into(),
            revision: 3,
            title: "Plan".into(),
            paragraphs: vec![PageParagraph {
                id: "p1".into(),
                text: "Base".into(),
            }],
        };
        let mut current = base.clone();
        current.revision = 4;
        current.paragraphs[0].text = "Their edit".into();
        let proposed: PageChange = from_value(
            json!({"kind":"edit","page":"page1","base":3,"title":"Updated",
            "paragraphs":[{"id":"p1","text":"My edit"},{"id":null,"text":"Addition"}]}),
        )
        .unwrap();
        let receipt = PageReceipt {
            id: "result1".into(),
            page: "page1".into(),
            revision: 4,
            conflict: Some(PageConflict {
                base,
                current,
                proposed,
            }),
        };
        let body = to_value(&receipt).unwrap();
        assert_eq!(from_value::<PageReceipt>(body.clone()).unwrap(), receipt);
        assert!(body["conflict"]["proposed"]["paragraphs"][1]["id"].is_null());
        assert!(from_value::<PageParagraph>(json!({"text":"Unidentified"})).is_err());
    }

    #[test]
    fn disposable_operations_are_versioned_and_absent_from_the_default_catalogue() {
        let read = crate::OpInfo::of::<PagesRead>();
        let save = crate::OpInfo::of::<PagesSave>();
        assert_eq!(
            (read.name.as_str(), read.v, read.mutating),
            ("pages.read", 1, false)
        );
        assert_eq!(
            (save.name.as_str(), save.v, save.mutating),
            ("pages.save", 1, true)
        );
        assert!(!crate::catalogue()
            .operations
            .iter()
            .any(|op| op.name.starts_with("pages.")));
        for schema in [
            schemars::schema_for!(PageSave),
            schemars::schema_for!(PageRead),
        ] {
            let schema = to_value(schema).unwrap();
            assert_eq!(schema["additionalProperties"], false);
            assert!(schema["required"]
                .as_array()
                .unwrap()
                .contains(&json!("ship")));
        }
    }
}
