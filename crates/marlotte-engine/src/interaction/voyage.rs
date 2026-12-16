//! Offline Voyage rehearsal under the disposable writer and its retained seal.
//! Trusted fixture actors, never a worker, a provider, or a production grant.
//! Replay folds committed facts only. It cannot invoke an effect.
use super::*;
use std::collections::{BTreeMap, BTreeSet};
pub(super) mod tests;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Step {
    id: String,
    owner: String,
    name: String,
    outcome: String,
    needs: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Plan {
    revision: u32,
    steps: Vec<Step>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Scope {
    revision: u32,
    step: Step,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Run {
    scope: Scope,
    attempt: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Finding {
    run: Run,
    candidate: String,
    evidence: String,
    passed: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Decision {
    id: String,
    plan: u32,
    proposal: u32,
    step: String,
    outcome: String,
    question: String,
    consequence: String,
    recommendation: String,
    source: Finding,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
enum Choice {
    Apply,
    Keep,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
enum Actor {
    Owner,
    Planner(String),
    Grantor,
    Observer,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
enum Action {
    Create { goal: String, planner: String },
    Propose(Plan),
    Approve(Plan),
    Grant(Scope),
    Revoke(Scope),
    Reserve(Run),
    Started(Run),
    Finished(Finding),
    Hold(Decision),
    Answer(Decision, Choice),
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Entry {
    ship: String,
    voyage: String,
    id: String,
    actor: Actor,
    action: Action,
}
#[derive(Clone, Default, Serialize, Deserialize)]
pub(super) struct Log(Vec<Entry>);

// A pending command fences subsequent mutations. A completed command refers
// to an immutable prefix of the same sealed log, never to a client snapshot.
#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Command {
    principal: Principal,
    call: marlotte_engine_api::Call,
    end: Option<usize>,
    error: Option<String>,
}

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
enum Principal {
    Owner,
    FirstMate,
    PlannerMcp,
    PlannerCli,
}

#[derive(Default, Clone, Debug, Serialize, PartialEq, Eq)]
struct View {
    ship: String,
    voyage: String,
    goal: String,
    planner: String,
    proposed: Option<Plan>,
    approved: Option<Plan>,
    grants: Vec<Scope>,
    decision: Option<Decision>,
    answer: Option<Choice>,
    reserved: BTreeMap<String, Run>,
    started: BTreeSet<String>,
    finished: BTreeMap<String, Finding>,
}
fn text(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 512 && !s.chars().any(char::is_control)
}
fn key(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
}
impl Plan {
    // A proposal supplies a topological order. Reject forward, missing and cyclic edges.
    fn valid(&self) -> bool {
        let mut seen = BTreeSet::new();
        self.revision > 0
            && !self.steps.is_empty()
            && self.steps.len() <= 16
            && self.steps.iter().all(|s| {
                key(&s.id)
                    && key(&s.owner)
                    && text(&s.name)
                    && text(&s.outcome)
                    && s.needs.iter().all(|id| seen.contains(id))
                    && s.needs.iter().collect::<BTreeSet<_>>().len() == s.needs.len()
                    && seen.insert(s.id.clone())
            })
    }
    fn scope(&self, id: &str) -> Option<Scope> {
        Some(Scope {
            revision: self.revision,
            step: self.steps.iter().find(|s| s.id == id)?.clone(),
        })
    }
}
impl View {
    fn phase(&self, id: &str) -> &'static str {
        if let Some(f) = self.finished.get(id) {
            return if f.passed { "done" } else { "failed" };
        }
        if self.started.contains(id) {
            return "working";
        }
        if self.reserved.contains_key(id) {
            return "reserved";
        }
        let Some(scope) = self.approved.as_ref().and_then(|p| p.scope(id)) else {
            return "unapproved";
        };
        if self.answer.is_none() && self.decision.as_ref().is_some_and(|d| d.step == id) {
            return "held";
        }
        if !scope
            .step
            .needs
            .iter()
            .all(|n| self.finished.get(n).is_some_and(|f| f.passed))
        {
            return "waiting";
        }
        if self.reserved.iter().any(|(id, r)| {
            !self.finished.contains_key(id) && r.scope.step.owner == scope.step.owner
        }) {
            return "occupied";
        }
        if self.grants.contains(&scope) {
            "eligible"
        } else {
            "ungranted"
        }
    }
    fn eligible(&self) -> Vec<&str> {
        self.approved
            .iter()
            .flat_map(|p| &p.steps)
            .filter(|s| self.phase(&s.id) == "eligible")
            .map(|s| s.id.as_str())
            .collect()
    }
    // A fixed planner takes the first eligible step in the approved order.
    // Reserving still revalidates the scope against the latest sealed state.
    fn next_scope(&self) -> Option<Scope> {
        self.approved.as_ref()?.scope(self.eligible().first()?)
    }
    fn change(&self, d: &Decision) -> Result<Plan, Hold> {
        let mut plan = self.approved.clone().ok_or(Hold::Denied)?;
        if plan.revision != d.plan
            || d.plan.checked_add(1) != Some(d.proposal)
            || !key(&d.id)
            || ![&d.outcome, &d.question, &d.consequence, &d.recommendation]
                .iter()
                .all(|s| text(s))
            || self.reserved.contains_key(&d.step)
            || self.finished.get(&d.source.run.scope.step.id) != Some(&d.source)
        {
            return Err(Hold::Conflict);
        }
        let step = plan
            .steps
            .iter_mut()
            .find(|s| s.id == d.step)
            .ok_or(Hold::Conflict)?;
        if step.outcome == d.outcome {
            return Err(Hold::Conflict);
        }
        step.outcome = d.outcome.clone();
        plan.revision = d.proposal;
        Ok(plan)
    }
    fn apply(&mut self, entry: &Entry) -> Result<(), Hold> {
        use Action::*;
        let planner = Actor::Planner(self.planner.clone());
        if self.ship.is_empty() {
            if let (Actor::Owner, Create { goal, planner }) = (&entry.actor, &entry.action) {
                if text(goal) && key(planner) {
                    self.ship = entry.ship.clone();
                    self.voyage = entry.voyage.clone();
                    self.goal = goal.clone();
                    self.planner = planner.clone();
                    return Ok(());
                }
            }
            return Err(super::Hold::Denied);
        }
        if self.ship != entry.ship || self.voyage != entry.voyage {
            return Err(super::Hold::Conflict);
        }
        match (&entry.actor, &entry.action) {
            (actor, Propose(p))
                if actor == &planner
                    && self.approved.is_none()
                    && p.valid()
                    && self
                        .proposed
                        .as_ref()
                        .is_none_or(|old| p.revision > old.revision) =>
            {
                self.proposed = Some(p.clone())
            }
            (Actor::Owner, Approve(p))
                if self.approved.is_none() && self.proposed.as_ref() == Some(p) =>
            {
                self.approved = self.proposed.take();
            }
            (Actor::Grantor, Grant(g))
                if !self.grants.contains(g)
                    && !self.reserved.contains_key(&g.step.id)
                    && self.approved.is_some()
                    && self
                        .approved
                        .iter()
                        .chain(self.proposed.iter())
                        .any(|p| p.scope(&g.step.id).as_ref() == Some(g)) =>
            {
                self.grants.push(g.clone());
            }
            (Actor::Grantor, Revoke(scope)) if self.grants.contains(scope) => {
                self.grants.retain(|g| g != scope)
            }
            (actor, Reserve(run))
                if actor == &planner
                    && key(&run.attempt)
                    && self.phase(&run.scope.step.id) == "eligible"
                    && self
                        .approved
                        .as_ref()
                        .and_then(|p| p.scope(&run.scope.step.id))
                        .as_ref()
                        == Some(&run.scope)
                    && !self.reserved.values().any(|r| r.attempt == run.attempt) =>
            {
                self.reserved.insert(run.scope.step.id.clone(), run.clone());
            }
            (Actor::Observer, Started(run))
                if self.reserved.get(&run.scope.step.id) == Some(run)
                    && self.phase(&run.scope.step.id) == "reserved" =>
            {
                self.started.insert(run.scope.step.id.clone());
            }
            (Actor::Observer, Finished(f))
                if self.reserved.get(&f.run.scope.step.id) == Some(&f.run)
                    && self.phase(&f.run.scope.step.id) == "working"
                    && key(&f.candidate)
                    && text(&f.evidence) =>
            {
                self.finished.insert(f.run.scope.step.id.clone(), f.clone());
            }
            (actor, Hold(d)) if actor == &planner && self.decision.is_none() => {
                self.proposed = Some(self.change(d)?);
                self.decision = Some(d.clone());
            }
            (Actor::Owner, Answer(d, choice))
                if self.decision.as_ref() == Some(d) && self.answer.is_none() =>
            {
                if *choice == Choice::Apply {
                    self.approved = self.proposed.take();
                } else {
                    self.proposed = None;
                }
                self.answer = Some(*choice);
            }
            _ => return Err(super::Hold::Denied),
        }
        Ok(())
    }
}
impl Log {
    fn view(&self) -> Result<View, Hold> {
        let mut view = View::default();
        for entry in &self.0 {
            view.apply(entry)?;
        }
        Ok(view)
    }
    fn receipt(&self, entry: &Entry) -> Result<Option<usize>, Hold> {
        match self.0.iter().enumerate().find(|(_, e)| e.id == entry.id) {
            Some((i, e)) if e == entry => Ok(Some(i + 1)),
            Some(_) => Err(Hold::Conflict),
            None => Ok(None),
        }
    }
}
impl Disposable<'_> {
    fn voyage_log(&self) -> Result<Log, Hold> {
        if !self.allowed() {
            return Err(Hold::Denied);
        }
        let s = self.state()?;
        #[cfg(d3_assignment)]
        if s.work.is_some() {
            return Err(Hold::Conflict);
        }
        if !s.records.is_empty() {
            return Err(Hold::Conflict);
        }
        Ok(s.voyage.unwrap_or_default())
    }
    fn record(&mut self, principal: &Actor, entry: &Entry) -> Result<usize, Hold> {
        if principal != &entry.actor
            || !self.allowed()
            || !self.evidence.submit
            || !self.evidence.host_owned
            || !self.evidence.reservation_intact
            || entry.ship != self.origin.scope
            || entry.voyage != self.origin.history
            || !key(&entry.ship)
            || !key(&entry.voyage)
            || !key(&entry.id)
        {
            return Err(Hold::Denied);
        }
        let mut s = self.state()?;
        #[cfg(d3_assignment)]
        if s.work.is_some() {
            return Err(Hold::Conflict);
        }
        if !s.records.is_empty() {
            return Err(Hold::Conflict);
        }
        let log = s.voyage.get_or_insert_with(Log::default);
        if let Some(seq) = log.receipt(entry)? {
            return Ok(seq);
        }
        if log.0.len() >= 128 || serde_json::to_vec(entry).map_err(|_| Hold::Invalid)?.len() > 16384
        {
            return Err(Hold::Invalid);
        }
        if matches!(entry.action, Action::Reserve(_))
            && (!self.evidence.eligible
                || !self.evidence.cost_enforced
                || self.evidence.capacity_including_own == 0)
        {
            return Err(Hold::Denied);
        }
        let mut view = log.view()?;
        if matches!(entry.action, Action::Reserve(_))
            && view.reserved.len() - view.finished.len()
                >= self.evidence.capacity_including_own as usize
        {
            return Err(Hold::Denied);
        }
        view.apply(entry)?;
        log.0.push(entry.clone());
        let seq = log.0.len();
        self.commit(s, "voyage", &entry.id, "recorded", true)?;
        Ok(seq)
    }
}
