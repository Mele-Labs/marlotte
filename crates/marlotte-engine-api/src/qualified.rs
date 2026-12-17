//! A-005 closed profile. No entry in the v1 catalogue.
use crate::{Cursor, Event, Report, ReportCreatedData, REPORT_CREATED, SUMMARY_MAX_CHARS};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::HashSet;

pub const MAX: usize = 65536;
pub const SNAP: &str = "snapshot";
pub const NEXT: &str = "events.since";
pub const SHOW: &str = "reports.show";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Failure {
    Denied,
    Legacy,
    Unsupported,
    Foreign,
    Diverged,
    Behind,
    NoProof,
    Unavailable,
    Integrity,
    Gap,
    Coverage,
    Interrupted,
}
use Failure::*;
pub type Check<T> = Result<T, Failure>;
pub fn require(ok: bool, why: Failure) -> Check<()> {
    if ok {
        Ok(())
    } else {
        Err(why)
    }
}
pub fn token(s: &str) -> bool {
    s.len() == 32
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
pub fn encode<T: Serialize>(value: &T) -> Check<Vec<u8>> {
    let sorted = serde_json::to_value(value).map_err(|_| Integrity)?;
    serde_json::to_vec(&sorted).map_err(|_| Integrity)
}
/// This private codec requires canonical input. Round-trip equality also rejects
/// duplicate keys and unrecognized fields inside the more permissive v1 types.
pub fn decode<T: DeserializeOwned + Serialize>(bytes: &[u8]) -> Check<T> {
    require(bytes.len() <= MAX + 4096, Interrupted)?;
    let v: T = serde_json::from_slice(bytes).map_err(|_| Interrupted)?;
    require(encode(&v)? == bytes, Interrupted)?;
    Ok(v)
}
macro_rules! record {
    ($name:ident { $($field:ident:$ty:ty),* })=>{
        #[derive(Clone,Debug,PartialEq,Serialize,Deserialize)]
        #[serde(deny_unknown_fields,rename_all="camelCase")]
        pub struct $name { $(pub $field:$ty),* }
    }
}
record!(Head {
    engine: String,
    history: String,
    writer: String,
    scope: String,
    commit: String,
    position: u64
});
record!(Reference {
    origin_engine: String,
    origin_history: String,
    logical: String,
    revision: String,
    integrity: String
});
record!(Row {
    position: u64,
    event: Event,
    reference: Reference,
    report: Report
});
record!(Item {
    reference: Reference,
    report: Report
});
record!(Call {
    v: u32,
    op: String,
    request: String,
    principal: String,
    recipient: String,
    scope: String,
    epoch: u64,
    projection: String,
    input: Input
});
record!(Answer {
    v: u32,
    op: String,
    request: String,
    epoch: u64,
    head: Head,
    result: Output
});
record!(ErrorBody { error: Failure });

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub enum Input {
    Show { prior: Head, reference: Reference },
    Since { prior: Head },
    Snapshot {},
}
impl Input {
    pub fn op(&self) -> &'static str {
        match self {
            Self::Show { .. } => SHOW,
            Self::Since { .. } => NEXT,
            Self::Snapshot {} => SNAP,
        }
    }
    pub fn prior(&self) -> Option<&Head> {
        match self {
            Self::Show { prior, .. } | Self::Since { prior } => Some(prior),
            _ => None,
        }
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Output {
    Rows(Vec<Row>),
    Report(Box<Item>),
}

impl Head {
    pub fn source(&self, old: &Self) -> Check<()> {
        require(self.scope == old.scope, Denied)?;
        require(self.engine == old.engine, Foreign)?;
        require(
            self.history == old.history && self.writer == old.writer,
            Diverged,
        )?;
        require(self.position >= old.position, Behind)?;
        require(
            self.position != old.position || self.commit == old.commit,
            Diverged,
        )
    }
}
impl Reference {
    pub fn matches(&self, saved: &Self) -> Check<()> {
        require(
            self.origin_engine == saved.origin_engine
                && self.origin_history == saved.origin_history
                && self.logical == saved.logical,
            Foreign,
        )?;
        require(self.revision == saved.revision, Unavailable)?;
        require(self.integrity == saved.integrity, Integrity)
    }
}
pub fn event_data(report: &Report) -> Check<serde_json::Value> {
    let note = report.note.as_deref().ok_or(Integrity)?;
    let summary = note
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(|l| {
            if l.chars().count() > SUMMARY_MAX_CHARS {
                format!(
                    "{}…",
                    l.chars().take(SUMMARY_MAX_CHARS - 1).collect::<String>()
                )
            } else {
                l.into()
            }
        });
    serde_json::to_value(ReportCreatedData {
        report: report.report,
        build: None,
        sent_by: report.sent_by.clone(),
        summary,
        has_screenshot: false,
    })
    .map_err(|_| Integrity)
}
pub fn validate(rows: &[Row]) -> Check<()> {
    require(rows.len() <= 4 && encode(&rows)?.len() <= MAX, Coverage)?;
    let mut used = HashSet::new();
    for (i, row) in rows.iter().enumerate() {
        let p = i as u64 + 1;
        let r = &row.report;
        let e = &row.event;
        let a = &row.reference;
        require(
            [&a.origin_engine, &a.origin_history]
                .iter()
                .all(|id| token(id)),
            Integrity,
        )?;
        for id in [&a.logical, &a.revision, &a.integrity, &e.id] {
            require(token(id) && used.insert(id), Integrity)?;
        }
        require(
            row.position == p && r.report == p && e.cursor == Cursor::from_seq(p),
            Coverage,
        )?;
        require(
            !r.expired
                && r.build.is_none()
                && r.part.is_none()
                && r.voyage.is_none()
                && r.attached.is_empty()
                && r.attachments.is_empty(),
            Unsupported,
        )?;
        require(
            e.kind == REPORT_CREATED
                && e.v == 1
                && e.voyage.is_none()
                && e.at == r.created_at
                && e.data == event_data(r)?,
            Integrity,
        )?;
    }
    Ok(())
}
/// The host pins the authenticated peer and serializes both callbacks
/// against authority changes. Its verifier must never trust the supplied answer.
pub trait Verifier {
    fn checkpoint(&self, actor: &str, recipient: &str, epoch: u64, prior: &Head) -> Check<Head>;
    fn before(&self, call: &Call, send: &mut dyn FnMut() -> Check<()>) -> Check<()>;
    fn apply(
        &self,
        call: &Call,
        answer: &Answer,
        validation: Check<()>,
        install: &mut dyn FnMut(),
    ) -> Check<()>;
}
