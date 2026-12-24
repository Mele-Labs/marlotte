//! The owner's notes and reported issues, as the Engine's reports, and what the crew answered in
//! their threads with the owner. The caller names no Ship, credential or path.
use super::{DesktopHost, PageError};
use marlotte_engine_api::{
    AttachmentKind, CatalogueList, CreateReport, Created, ErrorCode, ListReports, ListReportsV2, ListThreads,
    NoInput, Operation, ReadThread, Report, ReportListV2, ReportRowV2, ReportShown, ReportStateNow, ReportsCreate,
    ReportsList, ReportsListV2, ReportsResolve, ReportsShow, ResolveReport, SetSetting, SettingsGet, SettingsSet,
    ShowReport, ThreadShown, ThreadsList, ThreadsRead, ATTACHMENTS_MAX_BYTES, MAX_ATTACHMENT_BYTES, OWNER_PARTY,
    REPORT_MAX_AGE_DAYS,
};
use serde::Serialize;

const PAGE: u32 = 500;

/// What a crew member said about one report.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Answer {
    pub report: u64,
    pub text: String,
    pub at: String,
    /// The role's title.
    pub from: String,
}

/// `resolves` when this Engine lists the call that resolves a report. The states are null when it doesn't.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Listed {
    #[serde(flatten)]
    pub list: ReportListV2,
    pub resolves: bool,
}

/// `answers` is None while nothing was posted since `cursor`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Answers {
    pub cursor: String,
    pub answers: Option<Vec<Answer>>,
}

/// How long this Engine keeps resolved reports, in days, and how much room their attachments may take, in
/// bytes. `age` is None when it can't resolve one, because it then goes by when a report was made.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Keeping {
    pub age: Option<u64>,
    pub room: u64,
}

/// The two of the Engine's settings that the app changes. It names no other.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Keeps {
    Age,
    Room,
}

/// A crew member answers a report with a message that starts with its number: `Report 12: …`.
fn answer(body: &str) -> Option<(u64, &str)> {
    let rest = body.trim_start();
    let rest = rest.strip_prefix("Report ").or_else(|| rest.strip_prefix("report "))?;
    let end = rest.find(|c: char| !c.is_ascii_digit())?;
    let text = rest[end..].strip_prefix(':')?.trim();
    (!text.is_empty()).then_some((rest[..end].parse().ok()?, text))
}

/// Whether a report names this Ship, or none, as the Engine's rule for a First mate has it. The owner's
/// credential reads every Ship's, and this app is for one.
fn ours(report: &Report, ship: &str) -> bool {
    let mut named = report.attached.iter().filter(|r| r.kind == "ship").peekable();
    named.peek().is_none() || named.any(|r| r.id == ship)
}

impl DesktopHost {
    /// Saved only when the Engine's receipt says so. After `Unknown`, send the same input under
    /// the same key.
    pub async fn create_report(&self, input: CreateReport, key: String) -> Result<Created, PageError> {
        self.verify().map_err(|_| PageError::Unavailable)?;
        self.send_page::<ReportsCreate>(&input, Some(key)).await
    }

    /// Newest first. `before` is the last reply's `next_before`. A row says nothing of what its report
    /// holds, because it doesn't say which Ship the report is for.
    pub async fn list_reports(&self, before: Option<u64>) -> Result<Listed, PageError> {
        // Asked each time, because the Engine can be upgraded or rolled back under the app.
        let known = self.read_page_op::<CatalogueList>(NoInput {}).await?.operations;
        let has = |name: &str, v: u32| known.iter().any(|op| op.name == name && op.v == v);
        let resolves = has(ReportsResolve::NAME, ReportsResolve::V) && has(ReportsListV2::NAME, ReportsListV2::V);
        let input = ListReports { limit: Some(ListReports::MAX_LIMIT), before, channel: None };
        let mut list = if resolves {
            self.read_page_op::<ReportsListV2>(ListReportsV2::from(input)).await?
        } else {
            let old = self.read_page_op::<ReportsList>(input).await?;
            let row = |row| ReportRowV2 { row, state: None, state_by: None, state_at: None };
            ReportListV2 { reports: old.reports.into_iter().map(row).collect(), next_before: old.next_before }
        };
        list.reports.iter_mut().for_each(|r| r.row.summary = None);
        Ok(Listed { list, resolves })
    }

    /// Resolves a report of this Ship, or opens it again. After `Unknown`, send the same under the same key.
    pub async fn resolve_report(&self, report: u64, resolved: bool, key: String) -> Result<ReportStateNow, PageError> {
        self.show_report(report).await?;
        let now = self.send_page::<ReportsResolve>(&ResolveReport { report, resolved }, Some(key)).await?;
        (now.report == report).then_some(now).ok_or(PageError::Unknown)
    }

    /// For the whole Engine, not one Ship.
    pub async fn keeping(&self) -> Result<Keeping, PageError> {
        let known = self.read_page_op::<CatalogueList>(NoInput {}).await?.operations;
        let has = |name: &str, v: u32| known.iter().any(|op| op.name == name && op.v == v);
        if !has(SettingsGet::NAME, SettingsGet::V) || !has(SettingsSet::NAME, SettingsSet::V) {
            return Err(PageError::Unsupported);
        }
        let all = self.read_page_op::<SettingsGet>(NoInput {}).await?.settings;
        let of = |key: &str| all.iter().find(|s| s.key == key).and_then(|s| s.value.as_u64()).ok_or(PageError::Unavailable);
        let age = has(ReportsResolve::NAME, ReportsResolve::V).then(|| of(REPORT_MAX_AGE_DAYS)).transpose()?;
        Ok(Keeping { age, room: of(ATTACHMENTS_MAX_BYTES)? })
    }

    /// Less time or room deletes at the Engine's next sweep, and not before. After `Unknown`, read it again.
    pub async fn keep(&self, what: Keeps, value: u64, key: String) -> Result<(), PageError> {
        self.verify().map_err(|_| PageError::Unavailable)?;
        let name = match what {
            Keeps::Age => REPORT_MAX_AGE_DAYS,
            Keeps::Room => ATTACHMENTS_MAX_BYTES,
        };
        let input = SetSetting { key: name.to_owned(), value: value.into() };
        let now = self.send_page::<SettingsSet>(&input, Some(key)).await?;
        (now.key == name && now.value.as_u64() == Some(value)).then_some(()).ok_or(PageError::Unknown)
    }

    /// Another Ship's report is refused as one that isn't there.
    pub async fn show_report(&self, report: u64) -> Result<ReportShown, PageError> {
        let shown = self.read_page_op::<ReportsShow>(ShowReport { report }).await?;
        let number = match &shown {
            ReportShown::Kept(kept) if !ours(kept, &self.app.ship) => {
                return Err(PageError::Refused { code: ErrorCode::NotFound })
            }
            ReportShown::Kept(kept) => kept.report,
            ReportShown::Expired(expired) => expired.report,
        };
        (number == report).then_some(shown).ok_or(PageError::Unavailable)
    }

    /// The report's picture, from where the Engine says it is. None when it has none now.
    pub async fn report_picture(&self, report: u64) -> Result<Option<Vec<u8>>, PageError> {
        let ReportShown::Kept(kept) = self.show_report(report).await? else {
            return Ok(None);
        };
        let Some(shot) = kept
            .attachments
            .into_iter()
            .find(|a| a.kind == AttachmentKind::Screenshot && a.pruned.is_none())
        else {
            return Ok(None);
        };
        if shot.bytes > MAX_ATTACHMENT_BYTES {
            return Err(PageError::Unavailable);
        }
        std::fs::read(shot.path).map(Some).map_err(|_| PageError::Unavailable)
    }

    /// Every answer in the crew's threads with the owner in this Ship, oldest first. Reading a
    /// thread marks its messages delivered to the owner, never read.
    pub async fn report_answers(&self, cursor: Option<String>) -> Result<Answers, PageError> {
        let all = self.read_page_op::<ThreadsList>(ListThreads::default()).await?.threads;
        let ours: Vec<ThreadShown> = all
            .into_iter()
            .filter(|t| t.scope.ship == self.app.ship && t.last_message_at.is_some())
            .collect();
        // Times are whole seconds. The count tells two messages in one second apart.
        let mut now: Vec<String> = ours
            .iter()
            .map(|t| format!("{} {} {}", t.thread, t.last_message_at.as_deref().unwrap_or(""), t.unread))
            .collect();
        now.sort();
        let now = now.join("\n");
        if cursor.as_deref() == Some(now.as_str()) {
            return Ok(Answers { cursor: now, answers: None });
        }
        let mut answers = Vec::new();
        for thread in &ours {
            let mut after = None;
            loop {
                let input = ReadThread { thread: thread.thread.clone(), after, limit: Some(PAGE), key: None };
                let read = self.read_page_op::<ThreadsRead>(input).await?;
                for message in read.messages.iter().filter(|m| m.from != OWNER_PARTY) {
                    let Some((report, text)) = answer(&message.body) else { continue };
                    let role = thread
                        .participants
                        .iter()
                        .find(|p| p.party == message.from)
                        .and_then(|p| p.role.as_ref());
                    answers.push(Answer {
                        report,
                        text: text.to_owned(),
                        at: message.posted_at.clone(),
                        from: role.and_then(|r| r.title.clone()).unwrap_or_else(|| "The crew".to_owned()),
                    });
                }
                match read.next_after {
                    Some(next) if Some(next) > after => after = Some(next),
                    Some(_) => return Err(PageError::Unavailable),
                    None => break,
                }
            }
        }
        answers.sort_by(|a, b| a.at.cmp(&b.at));
        Ok(Answers { cursor: now, answers: Some(answers) })
    }
}

#[cfg(test)]
mod tests;
