//! Where a Page belongs and whether it is archived, whether a report is open, and the chosen look of a Ship and its
//! Voyages. Crew-messaging build only, at schema 11, and not approved for real data. The owner and the Ship's live
//! First mate call these, checked in the Engine as for Pages. Every write needs the envelope's idempotency key.
use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Deserializer, Serialize};

use super::{Operation, PageParagraph, PageRead, Permission};
use crate::reports::{ExpiredReport, ListReports, Report, ReportRow, ShowReport};

/// What a Page belongs to in its Ship. A Page nobody moved belongs to the Ship.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Place {
    Ship {},
    /// A Mission's slug, as in a Voyage's scope `mission:<slug>`.
    Mission { id: String },
    /// A Voyage's slug.
    Voyage { id: String },
}

/// A Page's place and whether it is archived.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Arrangement {
    /// One more with each change; 0 until the first. Send it as `base`.
    pub number: u64,
    pub place: Place,
    pub archived: bool,
    /// Who made the last change, as `kind:id`, and when; null until the first.
    pub by: Option<String>,
    pub at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ArrangeChange {
    Move { place: Place },
    Archive {},
    Unarchive {},
}

/// `pages.arrange` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageArrange {
    pub ship: String,
    pub page: String,
    /// The arrangement's `number` the change was made from.
    pub base: u64,
    pub change: ArrangeChange,
}

/// `pages.arrange` result. With a `conflict`, nothing was changed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageArranged {
    pub id: String,
    pub page: String,
    /// What holds now.
    pub arrangement: Arrangement,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict: Option<ArrangeConflict>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ArrangeConflict {
    pub base: Arrangement,
    pub proposed: ArrangeChange,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ArchivedPages {
    #[default]
    Hide,
    Include,
    Only,
}

/// `pages.list` version 3 input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PageListV3 {
    pub ship: String,
    /// At most this many rows; default 50, at most 1000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// Only Pages after this one in the list: the last reply's `next_before`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    /// Only Pages that belong exactly here. A Mission's do not include its Voyages'.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place: Option<Place>,
    #[serde(default)]
    pub archived: ArchivedPages,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageRowV3 {
    pub page: String,
    pub title: String,
    pub revision: u64,
    pub saved_by: String,
    pub saved_at: String,
    pub arrangement: Arrangement,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageListingV3 {
    pub pages: Vec<PageRowV3>,
    /// Send this as `before` for the next page; null when no Page follows.
    pub next_before: Option<String>,
}

/// `pages.read` version 3 result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PageShownV3 {
    pub ship: String,
    pub page: String,
    pub revision: u64,
    pub title: String,
    pub paragraphs: Vec<PageParagraph>,
    pub saved_by: String,
    pub saved_at: String,
    /// The Page's arrangement now, whichever revision was read. Null for a reader the owner shared one revision with.
    pub arrangement: Option<Arrangement>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ReportState {
    Open,
    Resolved,
}

/// `reports.resolve` input: `resolved` false opens the report again.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ResolveReport {
    pub report: u64,
    pub resolved: bool,
}

/// `reports.resolve` result: what holds now. When the report was already so, `state_by` is whoever made it so first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportStateNow {
    pub report: u64,
    pub state: ReportState,
    /// `kind:id`; null for a report nobody has resolved.
    pub state_by: Option<String>,
    pub state_at: Option<String>,
}

/// `reports.list` version 2 input.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListReportsV2 {
    /// At most this many rows; default 50, at most 1000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// Only reports numbered below this, for paging.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<u64>,
    /// Only reports from builds on this channel.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
    /// Only reports in this state, which leaves out every removed one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<ReportState>,
}

impl From<ListReports> for ListReportsV2 {
    fn from(v1: ListReports) -> Self {
        Self { limit: v1.limit, before: v1.before, channel: v1.channel, state: None }
    }
}

/// A [`ReportRow`] with its state. All three are null for a removed report.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportRowV2 {
    #[serde(flatten)]
    pub row: ReportRow,
    pub state: Option<ReportState>,
    pub state_by: Option<String>,
    pub state_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportListV2 {
    pub reports: Vec<ReportRowV2>,
    /// Send this as `before` for the next page; null when no older report matches.
    pub next_before: Option<u64>,
}

/// `reports.show` version 2 result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ReportShownV2 {
    Kept(Box<ReportV2>),
    Expired(ExpiredReport),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ReportV2 {
    #[serde(flatten)]
    pub report: Report,
    pub state: ReportState,
    pub state_by: Option<String>,
    pub state_at: Option<String>,
}

/// The largest look, as JSON.
pub const LOOK_MAX_BYTES: usize = 4096;
/// The most parts a look has, and the most entries in one choice.
pub const LOOK_MAX_ITEMS: usize = 32;

/// How a Ship or a Voyage is drawn, as someone chose it. The Engine checks its shape and size and never reads a name
/// or value in it, so new artwork needs no new Engine.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Look {
    /// The artwork's own version, from 1. The app decides what it means.
    pub v: u32,
    /// By name, such as `world`, `scene`, `vessel` or `crew`.
    pub parts: BTreeMap<String, LookPart>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LookPart {
    pub choice: LookChoice,
    /// Whether the app keeps this part when it draws the others again.
    pub locked: bool,
}

/// A name, named traits, or a list of them such as one for each crew member.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum LookChoice {
    One(String),
    Traits(BTreeMap<String, String>),
    Each(Vec<BTreeMap<String, String>>),
}

/// `looks.set` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SetLook {
    pub ship: String,
    /// The Voyage's slug; left out for the Ship's own look.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voyage: Option<String>,
    /// The `number` the change was made from; 0 when no look was ever saved.
    pub base: u64,
    /// Null clears the choice, and the app draws from the id again. It must be sent.
    #[serde(deserialize_with = "sent")]
    #[schemars(required)]
    pub look: Option<Look>,
}

/// An optional value whose field must be there, so leaving it out never clears a look or a layout.
fn sent<'de, D: Deserializer<'de>, T: Deserialize<'de>>(de: D) -> Result<Option<T>, D::Error> {
    Option::deserialize(de)
}

/// One saved look.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SavedLook {
    /// Null for the Ship's own.
    pub voyage: Option<String>,
    /// One more with each change; 0 when none was ever saved. Send it as `base`.
    pub number: u64,
    /// Null when no choice holds.
    pub look: Option<Look>,
    pub by: Option<String>,
    pub at: Option<String>,
}

/// `looks.set` result. With a `conflict`, nothing was changed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LookSet {
    pub id: String,
    /// What holds now.
    pub saved: SavedLook,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict: Option<LookConflict>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LookConflict {
    pub base: SavedLook,
    pub proposed: Option<Look>,
}

/// `looks.list` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListLooks {
    pub ship: String,
    /// At most this many rows; default 200, at most 1000.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// The last reply's `next_after`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
}

impl ListLooks {
    pub const DEFAULT_LIMIT: u32 = 200;
    pub const MAX_LIMIT: u32 = 1000;
}

/// `looks.list` result: the Ship's own first, then its Voyages' by slug. A Voyage nobody ever chose one for is left out, and one cleared since has a null `look`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Looks {
    pub looks: Vec<SavedLook>,
    /// Send this as `after` for the next page; null when none follows.
    pub next_after: Option<String>,
}

/// The largest layout, as JSON.
pub const LAYOUT_MAX_BYTES: usize = 16 * 1024;
/// The most blocks a layout has, and the most things one block names.
pub const LAYOUT_MAX_BLOCKS: usize = 32;
/// The largest column, order, width or height.
pub const LAYOUT_MAX_CELL: u32 = 9_999;

/// How a Voyage's overview is arranged. The Engine checks its shape and size and never reads a name or value in it, so
/// a new kind of block needs no new Engine. It gives no access: what a block shows is read with the usual calls.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    /// The arrangement's own version, from 1. The app decides what it means.
    pub v: u32,
    /// None is a layout too: an overview with no blocks.
    pub blocks: Vec<LayoutBlock>,
}

/// One block. The app decides what the four numbers count and what to do where two blocks meet.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LayoutBlock {
    /// Its own name in this layout. No two blocks share one.
    pub id: String,
    /// Such as `page`, `pull-requests`, `plan` or `conversation`.
    pub kind: String,
    /// By name, what it shows, such as a `page` and its `paragraphs`. Empty when the kind says it all. Whether any of it
    /// exists is not checked.
    pub shows: BTreeMap<String, LayoutShows>,
    pub column: u32,
    pub order: u32,
    pub width: u32,
    pub height: u32,
}

/// One name, or a list such as a Page's paragraph ids.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum LayoutShows {
    One(String),
    Each(Vec<String>),
}

/// `layouts.set` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SetLayout {
    pub ship: String,
    /// The Voyage's slug; left out for the layout new Voyages in the Ship start from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voyage: Option<String>,
    /// The `number` the change was made from; 0 when no layout was ever saved.
    pub base: u64,
    /// Null returns to the default. It must be sent.
    #[serde(deserialize_with = "sent")]
    #[schemars(required)]
    pub layout: Option<Layout>,
}

/// One saved layout.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SavedLayout {
    /// Null for the one new Voyages start from.
    pub voyage: Option<String>,
    /// One more with each change; 0 when none was ever saved. Send it as `base`.
    pub number: u64,
    /// Null when the default holds.
    pub layout: Option<Layout>,
    pub by: Option<String>,
    pub at: Option<String>,
}

/// `layouts.set` result. With a `conflict`, nothing was changed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LayoutSet {
    pub id: String,
    /// What holds now.
    pub saved: SavedLayout,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict: Option<LayoutConflict>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LayoutConflict {
    pub base: SavedLayout,
    pub proposed: Option<Layout>,
}

/// `layouts.list` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListLayouts {
    pub ship: String,
    /// Only this Voyage's, with the Ship's own before it: all one overview needs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voyage: Option<String>,
    /// At most this many rows; default 20, at most 100.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
    /// The last reply's `next_after`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
}

impl ListLayouts {
    pub const DEFAULT_LIMIT: u32 = 20;
    pub const MAX_LIMIT: u32 = 100;
}

/// `layouts.list` result: the Ship's own first, then its Voyages' by slug. A Voyage nobody ever arranged is left out,
/// and one returned to the default has a null `layout`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Layouts {
    pub layouts: Vec<SavedLayout>,
    /// Send this as `after` for the next page; null when none follows.
    pub next_after: Option<String>,
}

operation!(
    /// Version 2, with where the Page belongs and whether it is archived.
    PagesReadV3, "pages.read", 3, None, false, PageRead, PageShownV3
);
operation!(
    /// One Ship's Pages with where each belongs. Leaves archived ones out unless asked.
    PagesListV3, "pages.list", 3, None, false, PageListV3, PageListingV3
);
operation!(
    /// Moves a Page to its Ship, a Mission or a Voyage, or archives or unarchives it. Its revisions are untouched.
    PagesArrange, "pages.arrange", 1, None, true, PageArrange, PageArranged
);
operation!(
    /// Version 1, with each report's state.
    ReportsListV2, "reports.list", 2, Some(Permission::ReportsRead), false, ListReportsV2, ReportListV2
);
operation!(
    /// Version 1, with the report's state.
    ReportsShowV2, "reports.show", 2, Some(Permission::ReportsRead), false, ShowReport, ReportShownV2
);
operation!(
    /// Resolves a report or opens it again, for the owner or First mate. An open report never expires.
    ReportsResolve, "reports.resolve", 1, None, true, ResolveReport, ReportStateNow
);
operation!(
    /// Saves or clears the chosen look of a Ship or one of its Voyages.
    LooksSet, "looks.set", 1, None, true, SetLook, LookSet
);
operation!(
    /// The chosen looks in one Ship.
    LooksList, "looks.list", 1, None, false, ListLooks, Looks
);
operation!(
    /// Saves how a Voyage's overview is arranged, or what new Voyages in the Ship start from, or returns to the default.
    LayoutsSet, "layouts.set", 1, None, true, SetLayout, LayoutSet
);
operation!(
    /// The saved layouts in one Ship.
    LayoutsList, "layouts.list", 1, None, false, ListLayouts, Layouts
);

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json, to_value};

    #[test]
    fn a_place_a_change_and_a_look_read_and_write_as_they_are_documented() {
        for place in [json!({"kind":"ship"}), json!({"kind":"mission","id":"m"}), json!({"kind":"voyage","id":"v"})] {
            let change = json!({"ship":"atlas","page":"pg_1","base":0,"change":{"kind":"move","place":place}});
            assert_eq!(to_value(from_value::<PageArrange>(change.clone()).unwrap()).unwrap(), change);
        }
        for bad in [json!({"kind":"ship","id":"x"}), json!({"kind":"mission"}), json!({"kind":"fleet"})] {
            assert!(from_value::<Place>(bad.clone()).is_err(), "{bad}");
        }
        let look = json!({"v":1,"parts":{
            "world":{"choice":"space","locked":true},
            "scene":{"choice":{"place":"crater","sky":"stars"},"locked":false},
            "crew":{"choice":[{"species":"cat"},{"species":"frog"}],"locked":false}}});
        let set = json!({"ship":"atlas","voyage":"v","base":0,"look":look});
        assert_eq!(to_value(from_value::<SetLook>(set.clone()).unwrap()).unwrap(), set);
        assert_eq!(from_value::<SetLook>(json!({"ship":"atlas","base":0,"look":null})).unwrap().look, None);
        assert!(from_value::<SetLook>(json!({"ship":"atlas","base":0})).is_err(), "leaving look out clears nothing");
        let required = to_value(schemars::schema_for!(SetLook)).unwrap()["required"].clone();
        assert!(required.as_array().unwrap().contains(&json!("look")), "{required}");

        let set = json!({"ship":"atlas","voyage":"v","base":0,"layout":{"v":1,"blocks":[
            {"id":"b1","kind":"page","shows":{"page":"pg_1","paragraphs":["p_1","p_2"]},"column":0,"order":0,"width":2,"height":3},
            {"id":"b2","kind":"plan","shows":{},"column":2,"order":0,"width":1,"height":1}]}});
        assert_eq!(to_value(from_value::<SetLayout>(set.clone()).unwrap()).unwrap(), set);
        assert!(from_value::<SetLayout>(json!({"ship":"atlas","base":0})).is_err(), "leaving layout out clears nothing");
        let required = to_value(schemars::schema_for!(SetLayout)).unwrap()["required"].clone();
        assert!(required.as_array().unwrap().contains(&json!("layout")), "{required}");
    }
}
