//! App main only. No renderer operation names, paths, credentials or caller identities.
//! The native host supplies an enrolled client and retains every card handle.
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use marlotte_engine_api::{
    Answer, AuthorityDecide, AuthorityRequests, BindClaim, Call, CallerKind, CrewBind, Decide,
    ListAuthorityRequests, Operation, RequestKind, RequestShown, RequestState,
};
use marlotte_engine_client::EngineClient;
use std::time::Duration;
use tokio::time::timeout;

mod attempts;
pub mod enrollment;
pub mod hosted;
pub mod native;
#[cfg(all(feature = "owner-desktop", feature = "disposable-desktop"))]
compile_error!("a disposable build cannot open the owner's home");
#[cfg(feature = "disposable-desktop")]
pub mod native_limits;

pub struct Approvals {
    attempts: attempts::Attempts,
    client: EngineClient,
    ship: String,
}

/// Non-clonable and never deserialized from a renderer.
pub struct Claim(RequestShown, Option<Preview>);

use marlotte_engine_api::{Mode, Source, BUDGET_PERIODS, CAPABILITIES};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Preview {
    version: u32,
    role: String,
    ship: String,
    pub name: String,
    pub rules: Vec<Standing>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Standing {
    pub id: Option<String>,
    pub capability: String,
    pub scope: String,
    pub mode: Mode,
    pub source: Source,
    pub parent: Option<String>,
    pub delegable: bool,
    pub held: bool,
    pub expired: bool,
    pub not_after: Option<String>,
    pub conditions: Option<Paid>,
    known: bool,
    #[serde(default)]
    pub new: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Paid {
    pub provider: String,
    pub account: Option<String>,
    pub budget: Budget,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Budget {
    pub unit: String,
    pub limit: i64,
    pub period: String,
}

impl Preview {
    fn read(row: &RequestShown) -> Option<Self> {
        let preview: Self =
            serde_json::from_value(row.facts.as_ref()?.get("preview")?.clone()).ok()?;
        if preview.version != 1
            || preview.role != row.role.id
            || preview.ship != row.ship
            || preview.name.is_empty()
        {
            return None;
        }
        for r in &preview.rules {
            if !r.known
                || !CAPABILITIES.contains(&r.capability.as_str())
                || r.scope.is_empty()
                || r.new != r.id.is_none()
                || (r.new && r.source != Source::Default)
            {
                return None;
            }
            if r.capability == "external.paid_runs"
                && !r.expired
                && r.mode != Mode::Prohibited
                && r.conditions.is_none()
            {
                return None;
            }
            if let Some(c) = &r.conditions {
                if r.capability != "external.paid_runs"
                    || c.provider.is_empty()
                    || c.budget.unit.is_empty()
                    || c.budget.limit < 0
                    || !BUDGET_PERIODS.contains(&c.budget.period.as_str())
                {
                    return None;
                }
            }
        }
        Some(preview)
    }
}

enum Submission {
    Decide(Answer),
    Compare(String),
}

pub enum Choice {
    Decline,
    /// The exact code confirmed in a trusted native comparison. No renderer input.
    Compare(String),
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Offline,
    Storage,
    Changed,
    CodeMismatch,
    ReviewRequired,
    Refused,
    Unknown,
    /// What the Engine recorded. Do not infer which caller decided from the state.
    Closed {
        request: String,
        state: RequestState,
        receipt: Option<String>,
    },
}

impl Claim {
    /// A missing or incompatible preview permits decline only.
    pub fn preview(&self) -> Option<&Preview> {
        self.1.as_ref()
    }
    pub fn can_bind(&self) -> bool {
        self.preview()
            .is_some_and(|p| !p.rules.iter().any(|r| r.held))
    }

    pub fn request(&self) -> &str {
        &self.0.request
    }
    /// Untrusted labels for presentation as literal text, never as authority.
    pub fn labels(&self) -> (&str, &str, &str) {
        let s = self.0.session.as_ref().expect("checked at collection");
        (
            s["provider"].as_str().unwrap(),
            s["harness"].as_str().unwrap(),
            s["label"].as_str().unwrap(),
        )
    }
    pub fn role(&self) -> (&str, &str) {
        (&self.0.role.id, self.0.role.title.as_deref().unwrap_or(""))
    }
    pub fn holder(&self) -> Option<&str> {
        self.0.binding.as_deref()
    }
}

impl Approvals {
    /// Run once during enrollment, never as a fallback when reopen fails.
    pub fn enroll(state: &std::path::Path, ship: &str) -> Result<(), Outcome> {
        attempts::Attempts::open(state, ship, true).map(drop)
    }

    pub fn open(
        client: EngineClient,
        ship: String,
        state: &std::path::Path,
    ) -> Result<Self, Outcome> {
        let attempts = attempts::Attempts::open(state, &ship, false)?;
        Ok(Self {
            client,
            ship,
            attempts,
        })
    }

    // Private and typed. No autostart, retry, raw errors or raw receipts across the app boundary.
    async fn call<O: Operation>(
        &self,
        input: &O::Input,
        key: Option<String>,
    ) -> Result<(O::Output, String), Outcome> {
        let mut call = Call::of::<O>(input);
        call.idempotency_key = key;
        let reply = timeout(Duration::from_secs(5), self.client.call(call))
            .await
            .map_err(|_| Self::lost::<O>())?
            .map_err(|_| Self::lost::<O>())?;
        Self::decode::<O>(reply)
    }

    fn lost<O: Operation>() -> Outcome {
        if O::MUTATING {
            Outcome::Unknown
        } else {
            Outcome::Offline
        }
    }

    fn decode<O: Operation>(
        reply: marlotte_engine_api::Reply,
    ) -> Result<(O::Output, String), Outcome> {
        let lost = Self::lost::<O>;
        let receipt = &reply.receipt;
        if receipt.op != O::NAME
            || receipt.v != Some(O::V)
            || receipt.id.is_empty()
            || receipt.caller.kind != CallerKind::Person
            || receipt.caller.id != "owner"
            || !receipt.caller.authenticated
            || receipt.caller.binding.is_some()
            || receipt.owner_channel.as_deref() != Some("file")
        {
            return Err(lost());
        }
        if !reply.ok
            && reply.result.is_none()
            && reply
                .error
                .as_ref()
                .is_some_and(|error| error.code.as_str() == receipt.outcome)
        {
            return Err(Outcome::Refused);
        }
        if !reply.ok || reply.error.is_some() || receipt.outcome != "ok" {
            return Err(lost());
        }
        let id = receipt.id.clone();
        Ok((reply.into_result::<O>().map_err(|_| lost())?, id))
    }

    async fn requests(&self, state: Option<RequestState>) -> Result<Vec<RequestShown>, Outcome> {
        let input = ListAuthorityRequests {
            ship: Some(self.ship.clone()),
            state,
        };
        let (page, _) = self.call::<AuthorityRequests>(&input, None).await?;
        if page
            .requests
            .iter()
            .any(|r| r.ship != self.ship || state.is_some_and(|s| s != r.state))
        {
            return Err(Outcome::Offline);
        }
        Ok(page.requests)
    }

    /// Outside claims only. Hosted launches require a separate live host handle.
    pub async fn outside(&self) -> Result<Vec<Claim>, Outcome> {
        let pending = self.requests(Some(RequestState::Pending)).await?;
        let outstanding = self.attempts.pending()?;
        Ok(pending
            .into_iter()
            .filter(|r| {
                !outstanding.contains(&r.request)
                    && r.kind == RequestKind::Bind
                    && r.claim.is_some()
                    && r.epoch.is_some()
                    && r.capability.as_deref() == Some("crew.bind")
                    && r.facts.as_ref().is_some_and(|f| {
                        f["hosted"].as_bool() == Some(false)
                            && f["vacant"].as_bool() == Some(r.binding.is_none())
                    })
                    && r.code.is_some()
                    && r.session.as_ref().is_some_and(|s| {
                        ["provider", "harness", "label"]
                            .iter()
                            .all(|k| s[*k].is_string())
                    })
            })
            .map(|row| {
                let preview = Preview::read(&row);
                Claim(row, preview)
            })
            .collect())
    }

    async fn find(&self, id: &str) -> Result<RequestShown, Outcome> {
        let mut matches = self
            .requests(None)
            .await?
            .into_iter()
            .filter(|r| r.request == id && r.kind == RequestKind::Bind);
        let card = matches.next().ok_or(Outcome::Unknown)?;
        if matches.next().is_some() {
            return Err(Outcome::Unknown);
        }
        Ok(card)
    }

    /// Read only, including after restart. A pending or missing row proves no outcome.
    pub async fn reconcile(&self, id: &str) -> Outcome {
        match self.find(id).await {
            Ok(row) if row.state != RequestState::Pending => Outcome::Closed {
                request: row.request,
                state: row.state,
                receipt: row.receipt,
            },
            _ => Outcome::Unknown,
        }
    }

    /// Enumerate interrupted answers even when offline. Reconcile each by read only.
    pub fn outstanding(&self) -> Result<Vec<String>, Outcome> {
        Ok(self.attempts.pending()?.into_iter().collect())
    }

    /// Discard a marker only after presentation and a matching terminal reread.
    pub async fn acknowledge(&self, id: &str, shown: &Outcome) -> Result<(), Outcome> {
        if !matches!(shown, Outcome::Closed { request, .. } if request == id) {
            return Err(Outcome::Unknown);
        }
        let marker = self.attempts.marker(id)?;
        if &self.reconcile(id).await != shown {
            return Err(Outcome::Unknown);
        }
        self.attempts.clear(id, &marker)
    }

    /// Reserve before preflight so even a suspended second window cannot
    /// send on the basis of an earlier read. No recovery path calls answer.
    pub async fn answer(&self, claim: Claim, choice: Choice) -> Outcome {
        self.answer_guarded(claim, choice, || Ok(())).await
    }

    async fn answer_guarded(
        &self,
        claim: Claim,
        choice: Choice,
        dispatch: impl FnOnce() -> Result<(), Outcome>,
    ) -> Outcome {
        if matches!(choice, Choice::Compare(_)) && !claim.can_bind() {
            return Outcome::ReviewRequired;
        }
        let shown = claim.0;
        if shown.ship != self.ship {
            return Outcome::Changed;
        }
        let choice = match choice {
            Choice::Compare(code) => match comparison_code(&code) {
                Some(canonical) if Some(&canonical) == shown.code.as_ref() => {
                    Submission::Compare(canonical)
                }
                _ => return Outcome::CodeMismatch,
            },
            Choice::Decline => Submission::Decide(Answer::Declined),
        };
        self.submit(shown, choice, dispatch).await
    }

    async fn submit(
        &self,
        shown: RequestShown,
        choice: Submission,
        dispatch: impl FnOnce() -> Result<(), Outcome>,
    ) -> Outcome {
        let reservation = match self.attempts.reserve(&shown.request) {
            Ok(file) => file,
            Err(e) => return e,
        };
        let preflight = match self.find(&shown.request).await {
            Ok(row) if row == shown => None,
            Ok(_) => Some(Outcome::Changed),
            Err(e) => Some(e),
        };
        if let Err(outcome) = self.attempts.still_reserved(&shown.request, &reservation) {
            return outcome;
        }
        if let Some(outcome) = preflight.or_else(|| dispatch().err()) {
            return self
                .attempts
                .clear(&shown.request, &reservation)
                .err()
                .unwrap_or(outcome);
        }
        let key = Some(format!("owner-card-{}", shown.request));
        let result = match choice {
            Submission::Decide(answer) => {
                let expected = match answer {
                    Answer::Allowed => RequestState::Allowed,
                    Answer::Declined => RequestState::Declined,
                };
                let input = Decide {
                    request: shown.request.clone(),
                    answer,
                    once: false,
                    head: None,
                    conditions: None,
                };
                self.call::<AuthorityDecide>(&input, key)
                    .await
                    .and_then(|(answer, id)| {
                        if answer.request == shown.request && answer.state == expected {
                            Ok((expected, id))
                        } else {
                            Err(Outcome::Unknown)
                        }
                    })
            }
            Submission::Compare(code) => {
                let input = BindClaim {
                    claim: shown.claim.unwrap(),
                    code,
                };
                self.call::<CrewBind>(&input, key)
                    .await
                    .and_then(|(bound, id)| {
                        if !bound.binding.is_empty()
                            && Some(&bound.binding) != bound.replaced.as_ref()
                            && bound.replaced == shown.binding
                            && Some(i64::from(bound.epoch))
                                == shown.epoch.and_then(|e| e.checked_add(1))
                        {
                            Ok((RequestState::Allowed, id))
                        } else {
                            Err(Outcome::Unknown)
                        }
                    })
            }
        };
        match result {
            Ok((state, receipt)) => Outcome::Closed {
                request: shown.request,
                state,
                receipt: Some(receipt),
            },
            Err(Outcome::Refused) => self
                .attempts
                .clear(&shown.request, &reservation)
                .err()
                .unwrap_or(Outcome::Refused),
            Err(e) => e,
        }
    }
}

fn comparison_code(code: &str) -> Option<String> {
    let mut raw = code.to_ascii_uppercase();
    if raw.len() == 9 && raw.as_bytes()[4] == b'-' {
        raw.remove(4);
    }
    if raw.len() != 8 || !raw.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    raw.insert(4, '-');
    Some(raw)
}

#[cfg(test)]
mod tests {
    use super::*;
    use marlotte_engine_api::{Caller, EngineError, ErrorCode, Receipt, Reply};

    #[test]
    fn comparison_has_exactly_eight_digits_and_only_an_optional_middle_hyphen() {
        for good in ["abcd-abcd", "ABCDABCD"] {
            assert_eq!(comparison_code(good).as_deref(), Some("ABCD-ABCD"));
        }
        for bad in [
            "ABC-DABCD",
            "ABCD--ABCD",
            "abc",
            "äbcdef1",
            "abcD-ZBCD",
            " ABCDABCD",
        ] {
            assert!(comparison_code(bad).is_none());
        }
    }

    #[test]
    fn contradictory_mutation_failures_stay_unknown() {
        let mut caller = Caller::socket(CallerKind::Person, "owner", Some(501));
        caller.authenticated = true;
        for outcome in ["ok", "forbidden", "refused"] {
            let receipt = Receipt {
                id: "rc_fixture".into(),
                op: CrewBind::NAME.into(),
                v: Some(CrewBind::V),
                caller: caller.clone(),
                at: "2026-12-21T00:00:00Z".into(),
                outcome: outcome.into(),
                owner_channel: Some("file".into()),
                authorization: None,
                rule: None,
            };
            let failure = Reply::failure(EngineError::new(ErrorCode::Refused, "fixture"), receipt);
            let expected = if outcome == "refused" {
                Outcome::Refused
            } else {
                Outcome::Unknown
            };
            assert_eq!(
                Approvals::decode::<CrewBind>(failure).unwrap_err(),
                expected
            );
        }
    }
}

#[cfg(test)]
mod review_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn held_or_unrecognized_previews_never_enable_approval() {
        let mut row:RequestShown = serde_json::from_value(json!({
            "request":"rq_example","ship":"fixture","role":{"kind":"role","id":"cr_example","title":"Engineer"},
            "kind":"bind","state":"pending","created_at":"2026-12-21T00:00:00Z",
            "facts":{"preview":{"version":1,"role":"cr_example","name":"engineer","ship":"fixture","rules":[{
                "id":"au_example","capability":"voyage.read","scope":"ship:fixture","mode":"automatic",
                "source":"migrated","held":true,"expired":false,"known":true,"delegable":false
            }]}}
        })).unwrap();
        let can = |row: &RequestShown| Claim(row.clone(), Preview::read(row)).can_bind();
        assert!(!can(&row));
        row.facts.as_mut().unwrap()["preview"]["rules"][0]["held"] = json!(false);
        assert!(can(&row));
        row.facts.as_mut().unwrap()["preview"]["rules"][0]["capability"] =
            json!("external.paid_runs");
        assert!(!can(&row));
        row.facts.as_mut().unwrap()["preview"]["rules"][0]["mode"] = json!("prohibited");
        assert!(can(&row));
        row.facts.as_mut().unwrap()["preview"]["version"] = json!(2);
        assert!(!can(&row));
        row.facts = None;
        assert!(!can(&row));
    }
}

#[cfg(test)]
mod acknowledgment {
    use super::*;
    #[tokio::test]
    async fn receiptless_expiry_cannot_acknowledge_a_different_request() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path().canonicalize().unwrap();
        std::fs::set_permissions(&base, std::fs::Permissions::from_mode(0o700)).unwrap();
        Approvals::enroll(&base, "fixture").unwrap();
        let app = Approvals::open(EngineClient::at(&base), "fixture".into(), &base).unwrap();
        let a = "rq_01MACT9GYVKCJDC88FQSJQ7GS2";
        let b = "rq_01MACT9GYVKCJDC88FQSJQ7GS3";
        app.attempts.reserve(a).unwrap();
        app.attempts.reserve(b).unwrap();
        let expired = |id: &str| Outcome::Closed {
            request: id.to_owned(),
            state: RequestState::Expired,
            receipt: None,
        };
        assert_ne!(expired(a), expired(b));
        assert_eq!(app.acknowledge(b, &expired(a)).await, Err(Outcome::Unknown));
        assert_eq!(app.outstanding().unwrap(), [a, b]);
    }
}
