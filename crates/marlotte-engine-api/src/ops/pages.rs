//! The Ship's Pages. Only a crew-messaging build registers these operations,
//! and they are not approved for real data. Identity is resolved by the host.
//! A reader is the target of a sharing decision, never the identity of the
//! caller.
//!
//! What the Engine holds to (docs/contracts/app.md, Document journey):
//! 1. No asserted socket grants. Saving and listing need the authenticated
//!    Ship owner or that Ship's live First mate, and only the owner shares.
//!    The caller is resolved at dispatch, and a reader's exact revision grant
//!    is checked in the transaction, again before any replay.
//! 2. Every save needs the envelope's idempotency key. Limits are enforced
//!    before committing, including space for both versions on a conflict.
//!    Restore appends a new revision. A conflict is never a successful edit.
//! 3. Tests cover denial, cross-Ship isolation, replay and restart. Never
//!    migrate private drafts silently. A Voyage links to a Ship Page without
//!    owning its contents.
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

/// `pages.list` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageList {
    pub ship: String,
    /// At most this many rows; default 50, at most 1000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// Only Pages after this one in the list: the last reply's `next_before`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
}

impl PageList {
    pub const DEFAULT_LIMIT: u32 = 50;
    pub const MAX_LIMIT: u32 = 1000;
}

/// A Page at its newest revision, without its text.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageRow {
    pub page: String,
    pub title: String,
    pub revision: u64,
    /// When that revision was saved.
    pub saved_at: String,
}

/// `pages.list` result, newest Page first by creation. An edit never moves a Page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageListing {
    pub pages: Vec<PageRow>,
    /// Send this as `before` for the next page; null when no Page follows.
    pub next_before: Option<String>,
}

/// `pages.read` version 2 result: version 1's, with who saved the revision and when.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageShown {
    pub ship: String,
    pub page: String,
    pub revision: u64,
    pub title: String,
    pub paragraphs: Vec<PageParagraph>,
    /// `kind:id`, such as `person:owner` or `agent:first-mate@atlas`. Set by the Engine from the caller.
    pub saved_by: String,
    pub saved_at: String,
}

/// A [`PageRow`] with who saved that revision.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageRowV2 {
    pub page: String,
    pub title: String,
    pub revision: u64,
    /// `kind:id`, as in [`PageShown`].
    pub saved_by: String,
    pub saved_at: String,
}

/// `pages.list` version 2 result, in version 1's order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageListingV2 {
    pub pages: Vec<PageRowV2>,
    /// Send this as `before` for the next page; null when no Page follows.
    pub next_before: Option<String>,
}

// No static permission is sufficient here. Registration requires the
// Engine checks above, including the binding epoch for a shared read.
operation!(
    /// Read a specific Ship Page as its owner, its Ship's First mate or an explicitly permitted reader.
    PagesRead, "pages.read", 1, None, false, PageRead, PageVersion
);
operation!(
    /// Version 1, with who saved the revision and when.
    PagesReadV2, "pages.read", 2, None, false, PageRead, PageShown
);
operation!(
    /// The owner's or First mate's mutation; only the owner shares. Keyed by the call envelope's idempotency key.
    PagesSave, "pages.save", 1, None, true, PageSave, PageReceipt
);
operation!(
    /// One Ship's Pages, for its owner or First mate: titles and revisions, no text.
    PagesList, "pages.list", 1, None, false, PageList, PageListing
);
operation!(
    /// Version 1, with who saved each newest revision.
    PagesListV2, "pages.list", 2, None, false, PageList, PageListingV2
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
    fn operations_are_versioned_and_in_the_crew_builds_catalogue() {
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
        let list = crate::OpInfo::of::<PagesList>();
        assert_eq!(
            (list.name.as_str(), list.v, list.mutating),
            ("pages.list", 1, false)
        );
        let served: Vec<_> = crate::catalogue()
            .operations
            .into_iter()
            .filter(|op| op.name.starts_with("pages."))
            .collect();
        let (read2, list2) = (crate::OpInfo::of::<PagesReadV2>(), crate::OpInfo::of::<PagesListV2>());
        assert_eq!((read2.v, list2.v), (2, 2));
        let (read3, list3, arrange) = (
            crate::OpInfo::of::<crate::PagesReadV3>(),
            crate::OpInfo::of::<crate::PagesListV3>(),
            crate::OpInfo::of::<crate::PagesArrange>(),
        );
        assert_eq!(served, [read, read2, save, list, list2, read3, list3, arrange]);
        for schema in [
            schemars::schema_for!(PageSave),
            schemars::schema_for!(PageRead),
            schemars::schema_for!(PageList),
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
