//! One offline assignment per witnessed writer. Each command and its receipt
//! share a single commit. Replay folds inert facts and never starts work.
use super::{
    error, json, key, ok, BTreeSet, Call, Command, Deserialize, Disposable, Hold, Principal,
    Serialize, State, Value,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Lane {
    Cli,
    Mcp,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Task {
    id: String,
    worker: Lane,
    task: String,
    needs: Vec<String>,
}
#[derive(Serialize)]
struct Item {
    #[serde(flatten)]
    task: Task,
    // Original worker and outcome remain in the approved task.
    delegate: Option<Lane>,
    generation: Option<usize>,
    granted: bool,
    attempt: Option<String>,
}
#[derive(Serialize)]
struct Observation {
    #[serde(skip_serializing_if = "Option::is_none")]
    manifest: Option<String>,
    outcome: String,
    evidence: String,
}
// A host-owned collection can include any combination of opaque originals,
// interactive presentations and support files. Never dereference it here.
#[derive(Serialize)]
struct Bundle {
    manifest: String,
    candidate: String,
    revision: String,
    artifacts: u64,
    status: String,
}
#[derive(Serialize)]
struct Attempt {
    bundle: Option<Bundle>,
    id: String,
    step: String,
    worker: Lane,
    generation: Option<usize>,
    phase: &'static str,
    report: Option<Observation>,
    verification: Option<Observation>,
    lost: Option<String>,
    reconciliation: Option<Observation>,
}
impl Attempt {
    fn outstanding(&self) -> bool {
        matches!(
            self.phase,
            "claimed" | "started" | "reported" | "returned" | "unknown"
        )
    }
}
#[derive(Default)]
struct Board {
    generation: usize,
    goal: Option<String>,
    steps: Vec<Item>,
    approved: bool,
    attempts: Vec<Attempt>,
    mode: Mode,
}
#[derive(Default, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Mode {
    #[default]
    Running,
    Paused,
    Draining,
    Direct,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ActionKind {
    Create,
    Propose,
    Approve,
    Grant,
    Claim,
    Start,
    Report,
    Verify,
    Lost,
    Reconcile,
    Pause,
    Drain,
    Resume,
    Handoff,
    Delegate,
    Revoke,
    Return,
    Attach,
    Inspect,
    Evidence,
    ReadBoard,
    Lookup,
}
use ActionKind::*;
const OPERATIONS: &[(ActionKind, &str)] = &[
    (Create, "assignment.create"),
    (Propose, "assignment.propose"),
    (Approve, "assignment.approve"),
    (Grant, "assignment.grant"),
    (Claim, "assignment.claim"),
    (Start, "assignment.start"),
    (Report, "assignment.report"),
    (Verify, "assignment.verify"),
    (Lost, "assignment.lost"),
    (Reconcile, "assignment.reconcile"),
    (Pause, "assignment.pause"),
    (Drain, "assignment.drain"),
    (Resume, "assignment.resume"),
    (Handoff, "assignment.handoff"),
    (Delegate, "assignment.delegate"),
    (Revoke, "assignment.revoke"),
    (Return, "assignment.return"),
    (Attach, "assignment.attach"),
    (Inspect, "assignment.inspect"),
    (Evidence, "assignment.evidence"),
    (ReadBoard, "assignment.read"),
    (Lookup, "assignment.receipt"),
];

fn lane(who: Principal) -> Option<Lane> {
    match who {
        Principal::PlannerCli => Some(Lane::Cli),
        Principal::PlannerMcp => Some(Lane::Mcp),
        _ => None,
    }
}
impl ActionKind {
    fn allowed(self, who: Principal) -> bool {
        match self {
            ReadBoard | Lookup | Evidence => true,
            Propose => who == Principal::Owner || lane(who) == Some(Lane::Mcp),
            Claim | Start | Report | Return | Attach => lane(who).is_some(),
            _ => who == Principal::Owner,
        }
    }
    fn optional_generation(self) -> bool {
        matches!(
            self,
            Claim | Start | Report | Verify | Lost | Reconcile | Attach | Inspect
        )
    }
    fn schema(self) -> Value {
        let id = json!({"type":"string","pattern":"^[a-zA-Z0-9_-]{1,64}$"});
        let text = json!({"type":"string","minLength":1,"maxLength":512});
        let mut p = json!({});
        if self == Evidence {
            p = json!({"session":{"type":"string","pattern":"^[a-f0-9]{32}$"}});
        } else if self != ReadBoard {
            p = json!({"id":id,"session":{"type":"string","pattern":"^[a-f0-9]{32}$"}});
            if self != Lookup {
                p["head"] = json!({"type":"integer","minimum":0,"maximum":768});
            }
        }
        if matches!(self, Approve | Grant | Claim | Delegate | Revoke) {
            p["plan"] = json!({"type":"integer","const":1});
        }
        if matches!(self, Grant | Claim | Delegate | Revoke) {
            p["step"] = id.clone();
        }
        if matches!(
            self,
            Start | Report | Return | Verify | Lost | Reconcile | Attach | Inspect | Evidence
        ) {
            p["attempt"] = id.clone();
        }
        if self.optional_generation() || matches!(self, Revoke | Return) {
            p["generation"] = json!({"type":"integer","minimum":1,"maximum":768});
        }
        let digest = json!({"type":"string","pattern":"^[a-f0-9]{64}$"});
        if matches!(self, Attach | Verify | Inspect) {
            p["manifest"] = digest.clone();
        }
        match self {
            Attach => {
                p["candidate"] = digest;
                p["revision"] = id.clone();
                p["artifacts"] = json!({"type":"integer","minimum":1,"maximum":256});
            }
            Inspect => {
                p["status"] =
                    json!({"type":"string","enum":["intact","missing","changed","revoked"]})
            }
            Delegate => p["worker"] = json!({"type":"string","enum":["cli","mcp"]}),
            Create => p["goal"] = text,
            Propose => {
                p["steps"] = json!({"type":"array","minItems":1,"maxItems":8,"items":{
 "type":"object","required":["id","worker","task","needs"],"additionalProperties":false,
 "properties":{"id":id,"worker":{"type":"string","enum":["cli","mcp"]},
 "task":{"type":"string","maxLength":256,"minLength":1},"needs":{"type":"array","items":id,"uniqueItems":true,"maxItems":7}}}})
            }
            Lost | Revoke => p["reason"] = text,
            Report | Verify | Reconcile => {
                let choices = match self {
                    Report => ["done", "failed"],
                    Verify => ["passed", "failed"],
                    _ => ["failed", "stopped"],
                };
                p["outcome"] = json!({"type":"string","enum":choices});
                p["evidence"] = text;
            }
            _ => {}
        }
        let required: Vec<_> = p
            .as_object()
            .unwrap()
            .keys()
            .filter(|k| self != Verify || *k != "manifest")
            .filter(|k| !self.optional_generation() || *k != "generation")
            .collect();
        json!({"type":"object","required":required,"additionalProperties":false,"properties":p})
    }
    fn valid(self, i: &Value) -> bool {
        let fields = self.schema();
        let fields = fields["properties"].as_object().unwrap();
        i.as_object().is_some_and(|m| {
            m.keys().all(|k| fields.contains_key(k))
                && fields.iter().all(|(k, s)| {
                    let v = &i[k];
                    match k.as_str() {
                        "artifacts" => v.as_u64().is_some_and(|n| (1..=256).contains(&n)),
                        "manifest" if self == Verify && !m.contains_key(k) => true,
                        "manifest" | "candidate" => v.as_str().is_some_and(|d| {
                            d.len() == 64
                                && d.bytes()
                                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
                        }),
                        "generation" => {
                            (self.optional_generation() && !m.contains_key(k))
                                || v.as_u64().is_some_and(|n| (1..=768).contains(&n))
                        }
                        "worker" => matches!(v.as_str(), Some("cli" | "mcp")),
                        "steps" => tasks(v).is_some(),
                        "plan" => v == 1,
                        "head" => v.as_u64().is_some_and(|n| n <= 768),
                        "outcome" | "status" => s["enum"].as_array().unwrap().contains(v),
                        "reason" | "goal" | "evidence" => v.as_str().is_some_and(bounded),
                        _ => v.as_str().is_some_and(key),
                    }
                })
        })
    }
}
fn bounded(v: &str) -> bool {
    !v.trim().is_empty()
        && v.len() <= 512
        && v.chars()
            .all(|c| !c.is_control() || matches!(c, '\n' | '\t'))
}
fn tasks(value: &Value) -> Option<Vec<Task>> {
    if !value.as_array()?.iter().all(Value::is_object) {
        return None;
    }
    let list: Vec<Task> = serde_json::from_value(value.clone()).ok()?;
    let mut seen = BTreeSet::new();
    if !(1..=8).contains(&list.len()) {
        return None;
    }
    for t in &list {
        if !key(&t.id)
            || !bounded(&t.task)
            || t.task.len() > 256
            || t.needs.len() != t.needs.iter().collect::<BTreeSet<_>>().len()
            || !t.needs.iter().all(|dep| seen.contains(dep))
            || !seen.insert(t.id.clone())
        {
            return None;
        }
    }
    Some(list)
}
fn catalogue_for(who: Principal) -> Value {
    let operations:Vec<_>=OPERATIONS.iter().filter(|(k,_)|k.allowed(who)).map(|(k,name)|{
    let description=match k{
        Attach=>"Register one immutable multi-artifact manifest for a started attempt.",
        Evidence=>"Read current evidence metadata. No retrieval authority or original bytes.",
        Inspect=>"Record host integrity or access status independently of review.",
        Delegate=>"Grant one approved step to the selected fixture agent.",
        Revoke=>"Fence an individual grant. An outstanding claim needs host reconciliation.",
        Return=>"Return a reported individual attempt for independent verification.",
        Handoff=>"Terminal read-only handoff after drain. No resume or execution permission.",
        Start=>"Authorize a single release. A receipt is not evidence of launch. Never repeat a release.",
        Report=>"Report untrusted results for independent verification.",
        Lost=>"Hold a claim pending explicit host reconciliation.",
        Drain=>"Freeze claims. Already claimed starts remain possible.",
        Verify=>"Record independent host checks and reclamation.",
        _=>"Offline assignment. Direct mode is terminal."
    };
    json!({
 "name":name,"version":1,"mutating":!matches!(k,ReadBoard|Lookup|Evidence),
 "description":description,
 "inputSchema":k.schema(),"outputSchema":{"type":"object","required":if *k==Evidence{["head","attempt","session"]}else{["head","view","session"]}}
 })}).collect();
    json!({"head":0,"operations":operations})
}
impl Item {
    fn clear(&mut self) {
        self.granted = false;
        self.delegate = None;
        self.generation = None;
    }
}
impl Board {
    fn latest(&self, step: &str) -> Option<&Attempt> {
        self.attempts.iter().rev().find(|a| a.step == step)
    }
    fn active(&self) -> usize {
        self.attempts.iter().filter(|a| a.outstanding()).count()
    }
    fn phase(&self, item: &Item) -> &'static str {
        let last = self.latest(&item.task.id);
        if let Some(a) = last.filter(|a| a.outstanding() || a.phase == "passed") {
            return a.phase;
        }
        if !self.approved
            || !item
                .task
                .needs
                .iter()
                .all(|n| self.latest(n).is_some_and(|a| a.phase == "passed"))
        {
            return "waiting";
        }
        if !item.granted {
            return last.map_or("ungranted", |a| a.phase);
        }
        if self.mode == Mode::Running && self.active() < 2 && self.attempts.len() < 16 {
            "eligible"
        } else {
            "held"
        }
    }
    fn view(&self) -> Value {
        let mut eligible = vec![];
        let mut delegated = vec![];
        let steps: Vec<_> = self
            .steps
            .iter()
            .map(|item| {
                let phase = self.phase(item);
                if phase == "eligible" {
                    if item.delegate.is_some() {
                        delegated.push(&item.task.id)
                    } else {
                        eligible.push(&item.task.id)
                    }
                }
                let mut v = json!(item);
                v["phase"] = json!(phase);
                v
            })
            .collect();
        json!({"goal":self.goal,"plan":usize::from(!steps.is_empty()),"approved":self.approved,"mode":self.mode,
 "steps":steps,"eligible":eligible,"delegated":delegated,"attempts":self.attempts,
 "remaining":16-self.attempts.len(),"outstanding":self.active(),"terminal":self.mode==Mode::Direct})
    }
    fn clear_grants(&mut self) {
        for item in &mut self.steps {
            item.clear()
        }
    }
    fn apply(&mut self, k: ActionKind, who: Principal, i: &Value) -> Result<(), &'static str> {
        if self.mode == Mode::Direct {
            return Err("direct");
        }
        if k != Create && self.goal.is_none() {
            return Err("missing_goal");
        }
        let running = self.mode == Mode::Running;
        match k {
            Create if self.goal.is_none() => self.goal = Some(i["goal"].as_str().unwrap().into()),
            Propose if running && self.steps.is_empty() => {
                self.steps = tasks(&i["steps"])
                    .ok_or("bad_input")?
                    .into_iter()
                    .map(|task| Item {
                        task,
                        generation: None,
                        delegate: None,
                        granted: false,
                        attempt: None,
                    })
                    .collect();
            }
            Approve if running && !self.steps.is_empty() && !self.approved => self.approved = true,
            Revoke if self.approved => {
                let item = self
                    .steps
                    .iter_mut()
                    .find(|s| s.task.id == i["step"])
                    .ok_or("bad_step")?;
                if item.generation.is_none() || i["generation"] != item.generation.unwrap() {
                    return Err("wrong_generation");
                }
                if let Some(a) = self
                    .attempts
                    .iter_mut()
                    .find(|a| a.generation == item.generation)
                {
                    if !matches!(a.phase, "claimed" | "started" | "reported" | "returned") {
                        return Err("wrong_phase");
                    }
                    a.phase = "unknown";
                    a.lost = Some(i["reason"].as_str().unwrap().into());
                }
                item.clear();
            }
            Grant | Claim | Delegate if self.approved && running && self.attempts.len() < 16 => {
                let pos = self
                    .steps
                    .iter()
                    .position(|s| s.task.id == i["step"])
                    .ok_or("bad_step")?;
                let item = &self.steps[pos];
                if matches!(k, Grant | Delegate) {
                    if (item.granted && k == Grant)
                        || item.delegate.is_some()
                        || self
                            .latest(&item.task.id)
                            .is_some_and(|a| a.outstanding() || a.phase == "passed")
                    {
                        return Err("occupied");
                    }
                    if k == Delegate {
                        self.generation += 1;
                        let item = &mut self.steps[pos];
                        item.generation = Some(self.generation);
                        item.delegate = Some(if i["worker"] == "cli" {
                            Lane::Cli
                        } else {
                            Lane::Mcp
                        });
                        item.attempt = None;
                    }
                    self.steps[pos].granted = true;
                } else {
                    let worker = item.delegate.unwrap_or(item.task.worker);
                    if item.generation.map(|g| g as u64) != i["generation"].as_u64() {
                        return Err("wrong_generation");
                    }
                    if lane(who) != Some(worker) {
                        return Err("forbidden");
                    }
                    if self.phase(item) != "eligible" {
                        return Err("ineligible");
                    }
                    let id = format!("attempt-{}", self.attempts.len() + 1);
                    self.attempts.push(Attempt {
                        bundle: None,
                        id: id.clone(),
                        step: item.task.id.clone(),
                        worker,
                        generation: item.generation,
                        phase: "claimed",
                        report: None,
                        verification: None,
                        lost: None,
                        reconciliation: None,
                    });
                    self.steps[pos].granted = false;
                    self.steps[pos].attempt = Some(id);
                }
            }
            Attach | Inspect => {
                let manifest = i["manifest"].as_str().ok_or("bad_input")?;
                if k == Attach
                    && self
                        .attempts
                        .iter()
                        .any(|a| a.bundle.as_ref().is_some_and(|b| b.manifest == manifest))
                {
                    return Err("manifest_used");
                }
                let a = self
                    .attempts
                    .iter_mut()
                    .find(|a| a.id == i["attempt"])
                    .ok_or("bad_attempt")?;
                if a.generation.map(|g| g as u64) != i["generation"].as_u64() {
                    return Err("wrong_generation");
                }
                if k == Attach {
                    if lane(who) != Some(a.worker) {
                        return Err("forbidden");
                    }
                    if a.phase != "started" || a.bundle.is_some() {
                        return Err("wrong_phase");
                    }
                    a.bundle = Some(Bundle {
                        manifest: manifest.into(),
                        revision: i["revision"].as_str().unwrap().into(),
                        candidate: i["candidate"].as_str().unwrap().into(),
                        artifacts: i["artifacts"].as_u64().unwrap(),
                        status: "unchecked".into(),
                    });
                } else {
                    let b = a.bundle.as_mut().ok_or("no_manifest")?;
                    if b.manifest != manifest {
                        return Err("wrong_manifest");
                    }
                    let next = i["status"].as_str().unwrap();
                    if b.status == "revoked" || b.status == "changed" && next != "revoked" {
                        return Err("sealed");
                    }
                    b.status = next.into();
                }
            }
            Start | Report | Return | Verify | Lost | Reconcile => {
                let a = self
                    .attempts
                    .iter_mut()
                    .find(|a| i["attempt"] == a.id)
                    .ok_or("bad_attempt")?;
                if a.generation.map(|g| g as u64) != i["generation"].as_u64() {
                    return Err("wrong_generation");
                }
                if matches!(k, Start | Report | Return) && lane(who) != Some(a.worker) {
                    return Err("forbidden");
                }
                let obs = || Observation {
                    manifest: i["manifest"].as_str().map(str::to_owned),
                    outcome: i["outcome"].as_str().unwrap().into(),
                    evidence: i["evidence"].as_str().unwrap().into(),
                };
                match (k, a.phase) {
                    (Start, "claimed") if self.mode != Mode::Paused => a.phase = "started",
                    (Report, "started") => {
                        a.report = Some(obs());
                        a.phase = "reported";
                    }
                    (Return, "reported") if a.generation.is_some() => a.phase = "returned",
                    (Verify, "reported" | "returned")
                        if (a.phase == "returned") == a.generation.is_some() =>
                    {
                        if a.bundle.as_ref().map(|b| b.manifest.as_str()) != i["manifest"].as_str()
                        {
                            return Err("wrong_manifest");
                        }
                        if i["outcome"] == "passed"
                            && a.bundle.as_ref().is_some_and(|b| b.status != "intact")
                        {
                            return Err("unavailable");
                        }
                        if i["outcome"] == "passed" && a.report.as_ref().unwrap().outcome != "done"
                        {
                            return Err("conflict");
                        }
                        a.verification = Some(obs());
                        a.phase = if i["outcome"] == "passed" {
                            "passed"
                        } else {
                            "failed"
                        };
                    }
                    (Lost, "claimed" | "started" | "reported" | "returned") => {
                        a.lost = Some(i["reason"].as_str().unwrap().into());
                        a.phase = "unknown";
                    }
                    (Reconcile, "unknown") => {
                        a.reconciliation = Some(obs());
                        a.phase = if i["outcome"] == "failed" {
                            "failed"
                        } else {
                            "stopped"
                        };
                    }
                    _ => return Err("wrong_phase"),
                }
                if a.generation.is_some() && !a.outstanding() {
                    self.steps
                        .iter_mut()
                        .find(|s| s.task.id == a.step)
                        .unwrap()
                        .clear();
                }
            }
            Pause if running => self.mode = Mode::Paused,
            Drain if self.mode != Mode::Draining => self.mode = Mode::Draining,
            Resume if !running && self.active() == 0 => {
                self.clear_grants();
                self.mode = Mode::Running;
            }
            Handoff
                if self.approved
                    && self.mode == Mode::Draining
                    && self.active() == 0
                    && self.steps.iter().all(|s| s.delegate.is_none()) =>
            {
                self.clear_grants();
                self.mode = Mode::Direct;
            }
            _ => return Err("refused"),
        }
        Ok(())
    }
}

fn kind(call: &Call) -> Option<ActionKind> {
    OPERATIONS
        .iter()
        .find(|(_, name)| call.op == *name)
        .map(|(k, _)| *k)
}
fn fold(commands: &[Command]) -> Result<(Board, usize), Hold> {
    let mut board = Board::default();
    let mut head = 0;
    for c in commands {
        if c.error.is_none() {
            let op = kind(&c.call).ok_or(Hold::Integrity)?;
            if !op.allowed(c.principal) || c.call.input["head"] != head {
                return Err(Hold::Integrity);
            }
            board
                .apply(op, c.principal, &c.call.input)
                .map_err(|_| Hold::Integrity)?;
            head += 1;
        }
        if c.end != Some(head) {
            return Err(Hold::Integrity);
        }
    }
    Ok((board, head))
}
fn current(e: &Disposable) -> Result<(State, Board, usize), Hold> {
    if !e.allowed() {
        return Err(Hold::Denied);
    }
    let s = e.state()?;
    if s.voyage.is_some() || !s.records.is_empty() {
        return Err(Hold::Conflict);
    }
    #[cfg(d3_assignment)]
    if s.work.is_some() {
        return Err(Hold::Conflict);
    }
    let (board, head) = fold(&s.commands)?;
    if s.head != head as u64 {
        return Err(Hold::Integrity);
    }
    Ok((s, board, head))
}
pub(super) fn settled(e: &Disposable) -> Result<(), Hold> {
    if current(e)?.1.active() != 0 {
        return Err(Hold::Unknown);
    }
    Ok(())
}
fn response(session: &str, b: &Board, head: usize, cmd: Option<&Command>) -> Value {
    let mut result = json!({"session":session,"head":head,"view":b.view()});
    if let Some(c) = cmd {
        let principal = match lane(c.principal) {
            Some(Lane::Cli) => "cli",
            Some(Lane::Mcp) => "mcp",
            None => "owner",
        };
        let receipt = json!({"principal":principal,"session":session,"head":head,"id":c.call.idempotency_key,"op":c.call.op,"v":1,"input":c.call.input});
        if let Some(code) = &c.error {
            return json!({"ok":false,"error":{"code":code,"receipt":receipt}});
        }
        result["receipt"] = receipt;
    }
    ok(result)
}
pub(super) fn dispatch(
    e: &mut Disposable,
    principal: Principal,
    call: Call,
) -> Result<Value, Hold> {
    let (mut s, mut b, head) = current(e)?;
    let session = e.origin.engine.clone();
    let i = &call.input;
    if call.v != Some(1) {
        return Ok(error("bad_input"));
    }
    if call.op == "catalogue.list" && i == &json!({}) && call.idempotency_key.is_none() {
        let mut data = catalogue_for(principal);
        data["head"] = json!(head);
        return Ok(ok(data));
    }
    let Some(k) = kind(&call) else {
        return Ok(error("unknown_op"));
    };
    if !k.allowed(principal) {
        return Ok(error("forbidden"));
    }
    if !k.valid(i) {
        return Ok(error("bad_input"));
    }
    if k == Evidence {
        if i["session"] != session || call.idempotency_key.is_some() {
            return Ok(error("bad_input"));
        }
        let Some(a) = b.attempts.iter().find(|a| i["attempt"] == a.id) else {
            return Ok(error("bad_attempt"));
        };
        return Ok(ok(
            json!({"session":session,"head":head,"plan":1,"attempt":a}),
        ));
    }
    if k == ReadBoard && call.idempotency_key.is_none() {
        return Ok(response(&session, &b, head, None));
    }
    if i["session"] != session
        || call.idempotency_key.as_deref() != if k == Lookup { None } else { i["id"].as_str() }
    {
        return Ok(error("bad_input"));
    }
    if !e.evidence.submit || !e.evidence.host_owned || !e.evidence.reservation_intact {
        return Ok(error("forbidden"));
    }
    if let Some((n, c)) = s
        .commands
        .iter()
        .enumerate()
        .find(|(_, c)| c.principal == principal && c.call.input["id"] == i["id"])
    {
        if k != Lookup && c.call != call {
            return Ok(error("conflict"));
        }
        let (prefix, h) = fold(&s.commands[..=n])?;
        return Ok(response(&session, &prefix, h, Some(c)));
    }
    if k == Lookup {
        return Ok(error("unknown"));
    }
    if s.commands
        .iter()
        .filter(|c| c.principal == principal)
        .count()
        >= if matches!(k, Lost | Reconcile | Verify | Report | Revoke | Return) {
            224
        } else {
            192
        }
    {
        return Ok(error("limit"));
    }
    let verdict = if i["head"] != head {
        Err("stale_revision")
    } else if matches!(k, Start | Claim)
        && (!e.evidence.eligible
            || !e.evidence.cost_enforced
            || e.evidence.capacity_including_own == 0)
    {
        Err("unavailable")
    } else {
        b.apply(k, principal, i)
    };
    let end = head + usize::from(verdict.is_ok());
    let c = Command {
        principal,
        call: call.clone(),
        end: Some(end),
        error: verdict.err().map(str::to_owned),
    };
    let reply = response(&session, &b, end, Some(&c));
    // The original escaped observation history plus up to sixteen rich
    // references and a scoped receipt need more than 64 KiB. Match the
    // assignment transport and leave room for the prefix and terminator.
    if serde_json::to_vec(&reply).map_err(|_| Hold::Invalid)?.len() > 80 * 1024 - 128 {
        return Ok(error("too_large"));
    }
    s.commands.push(c);
    e.commit(
        s,
        &call.op,
        i["id"].as_str().unwrap(),
        verdict.err().unwrap_or("accepted"),
        verdict.is_ok(),
    )?;
    Ok(reply)
}

#[cfg(test)]
mod tests {
    use super::super::{Cut, Fixture};
    use super::*;
    const SID: &str = "00000000000000000000000000000001";

    #[test]
    fn original_receipts_survive_committed_cuts_and_failed_reports_cannot_pass() {
        use Principal::{Owner, PlannerCli as Cli};
        let mut f = Fixture::new();
        let dir = f.dir.path().to_owned();
        let actions = [
            (Owner, "create", json!({"goal":"Index mineral samples"})),
            (
                Owner,
                "propose",
                json!({"steps":[{"id":"index","worker":"cli","task":"Sort","needs":[]}]}),
            ),
            (Owner, "approve", json!({"plan":1})),
            (Owner, "grant", json!({"plan":1,"step":"index"})),
            (Cli, "claim", json!({"plan":1,"step":"index"})),
            (Cli, "start", json!({"attempt":"attempt-1"})),
            (
                Cli,
                "report",
                json!({"attempt":"attempt-1","outcome":"failed","evidence":"missing"}),
            ),
            (
                Owner,
                "verify",
                json!({"attempt":"attempt-1","outcome":"passed","evidence":"unsubstantiated"}),
            ),
            (
                Owner,
                "verify",
                json!({"attempt":"attempt-1","outcome":"failed","evidence":"missing confirmed"}),
            ),
        ];
        for (n, (who, name, mut input)) in actions.into_iter().enumerate() {
            let id = format!("id-{n}");
            input["session"] = json!(SID);
            input["head"] = json!(n.min(7));
            input["id"] = json!(id);
            let call = Call {
                op: format!("assignment.{name}"),
                v: Some(1),
                input,
                idempotency_key: Some(id.clone()),
            };
            {
                let mut e = f.open_at(&dir, SID).unwrap();
                e.cut = Cut::Committed;
                assert_eq!(dispatch(&mut e, who, call.clone()), Err(Hold::Unknown));
            }
            let mut e = f.open_at(&dir, SID).unwrap();
            let query = Call {
                op: "assignment.receipt".into(),
                v: Some(1),
                input: json!({"session":SID,"id":id}),
                idempotency_key: None,
            };
            let reply = dispatch(&mut e, who, query).unwrap();
            assert_eq!(reply["ok"], n != 7);
            assert_eq!(dispatch(&mut e, who, call).unwrap(), reply);
            assert_eq!(settled(&e).is_ok(), !(4..=7).contains(&n));
            assert_eq!(e.state().unwrap().commands.len(), n + 1);
        }
    }
    #[test]
    fn bounded_attempts_and_escaped_evidence_fit_reply() {
        use Principal::{Owner, PlannerMcp as Mcp};
        let mut b = Board::default();
        let text = "\\".repeat(512);
        b.apply(Create, Owner, &json!({"goal":text})).unwrap();
        let id = "a".repeat(64);
        let tasks:Vec<_>=(0..8).map(|n|json!({"id":if n==0{id.clone()}else{n.to_string()},"worker":"mcp","task":"x".repeat(256),"needs":[]})).collect();
        b.apply(Propose, Mcp, &json!({"steps":tasks})).unwrap();
        b.apply(Approve, Owner, &json!({})).unwrap();
        for n in 1..=16 {
            let attempt = format!("attempt-{n}");
            let step = json!({"step":id});
            b.apply(Grant, Owner, &step).unwrap();
            b.apply(Claim, Mcp, &step).unwrap();
            b.apply(Start, Mcp, &json!({"attempt":attempt})).unwrap();
            b.apply(
                Report,
                Mcp,
                &json!({"attempt":attempt,"outcome":"done","evidence":text}),
            )
            .unwrap();
            b.apply(Lost, Owner, &json!({"attempt":attempt,"reason":text}))
                .unwrap();
            b.apply(
                Reconcile,
                Owner,
                &json!({"attempt":attempt,"outcome":"stopped","evidence":text}),
            )
            .unwrap();
        }
        assert_eq!(b.attempts.len(), 16);
        assert_eq!(b.active(), 0);
        assert!(b.apply(Grant, Owner, &json!({"step":id})).is_err());
        let size = serde_json::to_vec(&response(SID, &b, 99, None))
            .unwrap()
            .len();
        assert!(size + 4096 < 64000, "{size}");
        println!("bounded escaped board bytes {size}");
    }
}
