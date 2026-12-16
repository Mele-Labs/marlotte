//! Pinned 0.178.0-alpha.5 evidence, scoped to one pre-admission stdio exchange.
//! No authenticated route, entitlement or release authority is minted here.
use super::*;

fn development_profile(value: &Value, cwd: &str) -> bool {
    #[cfg(any(d3_native, d3_probe))]
    {
        crate::channel::development::policy(value, cwd)
    }
    #[cfg(not(any(d3_native, d3_probe)))]
    {
        let _ = (value, cwd);
        false
    }
}
pub(super) const MODEL_PAGE: usize = 32;
#[cfg(s6_live)]
use marlotte_engine::interaction::ATTENDED_MESSAGE;

// Private borrowed status only. Never derive Debug for these records.
pub(crate) struct Snapshot<'a> {
    pub principal: &'a str,
    pub account: &'a str,
    pub plan: &'a str,
    pub model: &'a str,
    pub thread: &'a str,
    pub auth_mode: &'a str,
    pub eligible: bool,
    pub ordinary_usage_allowed: Option<bool>,
    pub existing_credits: Option<bool>,
    // Earliest reported reset. A must verify freshness at release.
    pub resets_at: Option<u64>,
}

#[derive(Default)]
pub(super) struct Profile {
    #[cfg(d3_native)]
    pub(super) development: crate::channel::development::Activity,
    #[cfg(d3_native)]
    pub(super) commentary: Option<(String, String)>,
    principal: String,
    account: String,
    plan: String,
    pub(super) model: String,
    auth_mode: Option<&'static str>,
    initial_status: bool,
    routing_plan: Option<String>,
    routing_account: Option<String>,
    #[cfg(test)]
    legacy_peer: bool,
    ordinary: Option<bool>,
    credits: Option<bool>,
    reset: Option<u64>,
    reasoning: Option<String>,
    first_item_ms: Option<u64>,
    open_ms: Option<u64>,
    answer_times: Option<(u64, u64)>,
    completed: Vec<Value>,
    limits: Option<Value>,
}

// Family 9, slot 18. Closed reasons only, never field values or arbitrary keys.
#[repr(u16)]
#[derive(Clone, Copy)]
enum AccountingFault {
    Envelope = 1,
    NoGrant,
    Bucket,
    Plan,
    Spend,
    Quota,
    Primary,
    Secondary,
    Credits,
    Unlimited,
    Individual,
    Label,
    Extension,
    BeforeRelease,
}

// An asynchronous sample has no ordering guarantee relative to the grant or
// another sample. Never merge it into the eligibility, clock or credit snapshot.
fn accounting_snapshot(
    sample: &Value,
    baseline: Option<&Value>,
    released: bool,
) -> std::result::Result<(), AccountingFault> {
    use AccountingFault::*;

    let map = sample.as_object().ok_or(Envelope)?;
    let base = baseline.ok_or(NoGrant)?;
    for (key, v) in map {
        match key.as_str() {
            "limitId" => {
                if !v.is_null() && v != &base[key] {
                    return Err(Bucket);
                }
            }
            "planType" => {
                if !v.is_null() && v != &base[key] {
                    return Err(Plan);
                }
            }
            "limitName" | "normalModelSlug" => {
                if !v.is_null() && !v.is_string() {
                    return Err(Label);
                }
            }
            "spendControlReached" => {
                if !v.is_null() && v != false {
                    return Err(Spend);
                }
            }
            "rateLimitReachedType" => {
                // Quota exhaustion can prohibit a future request. No further
                // turn is possible here. Keep accepting evidence and Stop.
                if !v.is_null()
                    && !matches!(
                        v.as_str(),
                        Some(
                            "rate_limit_reached"
                                | "workspace_owner_credits_depleted"
                                | "workspace_member_credits_depleted"
                                | "workspace_owner_usage_limit_reached"
                                | "workspace_member_usage_limit_reached"
                        )
                    )
                {
                    return Err(Quota);
                }
            }
            "primary" | "secondary" if !v.is_null() => {
                let fault = if key == "primary" { Primary } else { Secondary };
                // Upstream rounds to i32 without clamping. Never use this for admission.
                if !v["usedPercent"]
                    .as_u64()
                    .is_some_and(|n| i32::try_from(n).is_ok())
                    || !v.as_object().is_some_and(|m| {
                        m.iter().all(|(k, x)| match k.as_str() {
                            "usedPercent" => true,
                            "resetsAt" | "windowDurationMins" => {
                                x.is_null() || x.as_i64().is_some_and(|n| n > 0)
                            }
                            _ => false,
                        })
                    })
                {
                    return Err(fault);
                }
            }
            "credits" if !v.is_null() => {
                if v["unlimited"] == true {
                    return Err(Unlimited);
                }
                if !v["hasCredits"].is_boolean()
                    || v["unlimited"] != false
                    || !(v["balance"].is_null() || v["balance"].is_string())
                    || !v.as_object().is_some_and(|m| {
                        m.keys()
                            .all(|k| matches!(k.as_str(), "hasCredits" | "unlimited" | "balance"))
                    })
                {
                    return Err(Credits);
                }
            }
            "individualLimit" if !v.is_null() => {
                // A new spend cap or change in units is consequential.
                let old = &base[key];
                // Protocol SpendControlUnit defaults to credit only on omission.
                let unit = |cap: &Value| match cap.get("unit") {
                    None => Some("credit"),
                    Some(u) if u == "credit" => Some("credit"),
                    Some(u) if u == "usd" => Some("usd"),
                    _ => None,
                };
                if !old.is_object()
                    || v.get("limit") != old.get("limit")
                    || !v["limit"].is_string()
                    || unit(v).is_none()
                    || unit(v) != unit(old)
                    || !v["used"].is_string()
                    || !v["remainingPercent"].as_u64().is_some_and(|n| n <= 100)
                    || !v["resetsAt"].as_i64().is_some_and(|n| n >= 0)
                    || !v.as_object().is_some_and(|m| {
                        m.keys().all(|k| {
                            matches!(
                                k.as_str(),
                                "unit" | "limit" | "used" | "remainingPercent" | "resetsAt"
                            )
                        })
                    })
                {
                    return Err(Individual);
                }
            }
            "primary" | "secondary" | "individualLimit" | "credits" => {}
            _ => return Err(Extension),
        }
    }

    // A changed window or balance must never extend or refresh a pending grant.
    // An absent option is unavailable, never evidence of a change. Before
    // release require positive agreement on supplied grant-relevant facts.
    if !released
        && map.iter().any(|(key, v)| {
            if v.is_null() || matches!(key.as_str(), "limitName" | "normalModelSlug") {
                return false;
            }
            let old = &base[key];
            match key.as_str() {
                "primary" | "secondary" => {
                    !v["resetsAt"].is_null() && v["resetsAt"] != old["resetsAt"]
                }
                "credits" => {
                    !old.is_object()
                        || v["hasCredits"] != old["hasCredits"]
                        || v["unlimited"] != old["unlimited"]
                }
                "individualLimit" => v["resetsAt"] != old["resetsAt"],
                "spendControlReached" => false, // false cannot refresh authority
                _ => *v != *old,
            }
        })
    {
        return Err(BeforeRelease);
    }
    Ok(())
}

pub(crate) struct Bootstrap<'a> {
    stream: StreamId,
    codec: Exchange<'a>,
    originals: Vec<rx::Frame>,
}

const REMOTE: &str = "remoteControl/status/changed";

fn timestamp(v: &Value) -> bool {
    v.as_i64().is_some_and(|n| n >= 0)
}

fn remote_shape(p: &Value) -> Result<()> {
    fields(
        p,
        &["status", "serverName", "installationId", "environmentId"],
    )?;
    // Opaque strings bounded by the original frame budget. Never copy or log them.
    require(
        p["serverName"].is_string()
            && p["installationId"].is_string()
            && p["status"].is_string()
            && (p["environmentId"].is_string() || p["environmentId"].is_null()),
        Hold::Shape,
    )?;
    require(
        p["status"] == "disabled" && p["environmentId"].is_null(),
        Hold::Changed,
    )
}

impl Exchange<'_> {
    #[cfg(s6_live)]
    fn approved_text(&self) -> &'static str {
        #[cfg(test)]
        if !self.installed() {
            return "How can I tell two pages with the same title apart?";
        }
        ATTENDED_MESSAGE
    }

    pub(super) fn installed(&self) -> bool {
        self.profile.as_ref().is_some_and(|p| p.auth_slot() == 1)
    }

    pub(super) fn gated(&self) -> bool {
        self.installed() && self.profile.as_ref().is_some_and(|p| !p.initial_status)
    }

    pub(super) fn operation(&self) -> u8 {
        use Request::*;
        match self.pending.map(|(_, r)| r).or(self.next) {
            Some(Initialize | Initialized) => 1,
            Some(AuthStatus) => 2,
            Some(Account) => 3,
            Some(Models) => 4,
            Some(Thread) => 5,
            Some(Limits) => 6,
            Some(Start) => 7,
            Some(Interrupt) if self.stop_requested => 9,
            _ if self.terminal.is_some() => 10,
            _ => 8,
        }
    }

    pub(super) fn notice(&mut self, name: &str, v: &Value) -> Result<Observation> {
        if let Some(t) = v.get("emittedAtMs") {
            fields(v, &["method", "params", "emittedAtMs"])?;
            require(timestamp(t), Hold::Shape)?;
        } else {
            fields(v, &["method", "params"])?;
        }
        if name == REMOTE {
            require(v.get("emittedAtMs").is_some(), Hold::Shape)?;
            require(
                self.gated()
                    && self.frames == 2
                    && self.next == Some(Request::Initialized)
                    && self.pending.is_none(),
                Hold::Order,
            )?;
            remote_shape(&v["params"])?;
            self.profile.as_mut().ok_or(Hold::Binding)?.initial_status = true;
            return Ok(Observation::Metadata);
        }
        // Initial same-owner routing discovery cannot bind a principal or
        // advance an RPC. Constrain the pending authoritative reply instead.
        if name == "account/updated" && self.waiting(Request::Account) {
            let params = &v["params"];
            fields(params, &["authMode", "planType", "reason"])?;
            let p = self.profile.as_mut().ok_or(Hold::Binding)?;
            require(
                p.auth_mode == Some("chatgpt")
                    && p.principal.is_empty()
                    && params["authMode"] == "chatgpt"
                    && params["reason"] == "workspaceRoutingReady",
                Hold::Changed,
            )?;
            let plan = id(&params["planType"])?;
            require(
                p.routing_plan.as_deref().is_none_or(|old| old == plan),
                Hold::Changed,
            )?;
            p.routing_plan = Some(plan.to_owned());
            return Ok(Observation::Metadata);
        }
        if name == "mcpServer/startupStatus/updated" {
            let p = &v["params"];
            fields(
                p,
                &[
                    "threadId",
                    "environmentId",
                    "name",
                    "status",
                    "error",
                    "durationMs",
                    "failureReason",
                ],
            )?;
            require(p["threadId"] == self.thread_id()?, Hold::Conflict)?;
            require(
                p["environmentId"].is_null() || p["environmentId"] == "local",
                Hold::Binding,
            )?;
            id(&p["name"])?;
            // Optional server availability has no bearing on this text-only
            // exchange. Never answer a request, inspect error text or grant a tool.
            require(
                p["failureReason"].is_null()
                    && (p["durationMs"].is_null() || p["durationMs"].is_u64()),
                Hold::Changed,
            )?;
            match p["status"].as_str() {
                Some("starting" | "ready") if p["error"].is_null() => {}
                Some("failed") if p["error"].is_string() => {}
                _ => return Err(Hold::Changed),
            }
            return Ok(Observation::Metadata);
        }
        if name == "skills/changed" {
            // Catalog invalidation only. This client neither caches nor selects
            // skills. Keep the physical record without refreshing or granting.
            require(!self.gated(), Hold::Order)?;
            fields(&v["params"], &[])?;
            return Ok(Observation::Metadata);
        }
        // All other methods still go through the closed event dispatcher.
        // In particular, configuration warnings cannot unblock initialization.
        self.event(name, &v["params"])
    }
}

// A-run/contract.md: one local stream per thread. Only bounded codes survive
// dispatch. The startup verdict is independent of the first failing frame.
type Codes = [u16; 26];
thread_local! {
    static RECORD: std::cell::Cell<Codes> = const { std::cell::Cell::new([0;26]) };
}

pub(crate) fn report() -> String {
    let mut c = RECORD.with(|r| r.get());
    c[0] = 1;
    c.map(|n| n.to_string()).join(" ")
}

pub(crate) fn failure(h: Hold, op: u8) {
    failed(h, op, if op == 10 { 8 } else { 9 }, 0, None)
}

fn kind(v: Option<&Value>) -> u16 {
    match v {
        None => 1,
        Some(Value::Null) => 2,
        Some(Value::Bool(_)) => 3,
        Some(Value::Number(n)) if n.is_u64() || n.is_i64() => 4,
        Some(Value::Number(_)) => 5,
        Some(Value::String(_)) => 6,
        Some(Value::Array(_)) => 7,
        Some(Value::Object(_)) => 8,
    }
}

fn warning_range(v: &Value) -> bool {
    fn point(p: &Value) -> Option<(u32, u32)> {
        fields(p, &["line", "column"]).ok()?;
        let line = u32::try_from(p["line"].as_u64()?).ok()?;
        let col = u32::try_from(p["column"].as_u64()?).ok()?;
        (line > 0 && col > 0).then_some((line, col))
    }
    fields(v, &["start", "end"]).is_ok()
        && point(&v["start"])
            .zip(point(&v["end"]))
            .is_some_and(|(a, b)| a <= b)
}

fn structure(c: &mut Codes, v: &Value) {
    const KEYS: [&str; 10] = [
        "method",
        "params",
        "emittedAtMs",
        "id",
        "result",
        "error",
        "jsonrpc",
        "traceparent",
        "tracestate",
        "trace",
    ];
    let Some(map) = v.as_object() else {
        c[24] = 4;
        return;
    };
    for (k, value) in map {
        if let Some(i) = KEYS.iter().position(|x| *x == k.as_str()) {
            c[9] |= 1 << i;
        } else {
            c[10] = (c[10] + 1).min(3);
            c[14] = if c[10] == 1 { kind(Some(value)) } else { 0 };
        }
    }
    for i in 0..3 {
        c[11 + i] = kind(v.get(KEYS[i]));
    }
    c[15] = match v.get("emittedAtMs") {
        None => 1,
        Some(t) if timestamp(t) => 2,
        _ => 3,
    };
    // Branch uses only method, id, result and error presence bits.
    c[7] = match c[9] & 0b111001 {
        24 => 1,
        40 => 2,
        1 => 3,
        9 => 4,
        _ => 5,
    };
    if c[9] & 1 == 0 {
        return;
    }
    c[8] = match v["method"].as_str() {
        Some(REMOTE) => 1,
        Some("configWarning") => 2,
        Some("warning") => 3,
        Some("deprecationNotice") => 4,
        Some("guardianWarning") => 5,
        Some("account/updated") => 6,
        Some("account/rateLimits/updated") => 7,
        Some("mcpServer/startupStatus/updated") => 8,
        Some("app/list/updated") => 9,
        Some("skills/changed") => 10,
        Some("error") => 11,
        _ => 12,
    };
    let keys = match c[8] {
        1 => ["status", "serverName", "installationId", "environmentId"],
        2 => ["summary", "details", "path", "range"],
        _ => {
            c[24] = 5;
            return;
        }
    };
    c[16] = c[8];
    let p = &v["params"];
    for (i, key) in keys.iter().enumerate() {
        let k = kind(p.get(*key));
        c[20 + i] = k;
        if k == 1 {
            if c[16] == 1 || i < 2 {
                c[17] |= 1 << i;
            }
        } else if !match (c[16], i) {
            (1, 3) | (2, 1) => matches!(k, 2 | 6),
            (2, 3) => k == 8,
            _ => k == 6,
        } {
            c[18] |= 1 << i;
        }
    }
    if let Some(o) = p.as_object() {
        c[19] = o
            .keys()
            .filter(|k| !keys.contains(&k.as_str()))
            .take(3)
            .count() as u16;
    }
    c[24] = if !matches!(c[9], 3 | 7) || c[10] != 0 || c[15] == 3 || c[17..20] != [0, 0, 0] {
        4
    } else if c[16] == 1 {
        if c[15] != 2 {
            4
        } else if remote_shape(p).is_ok() {
            1
        } else if matches!(
            p["status"].as_str(),
            Some("disabled" | "connecting" | "connected" | "errored")
        ) {
            3
        } else {
            4
        }
    } else if p.get("range").is_none_or(warning_range) {
        2
    } else {
        4
    };
}

// Closed diagnostic extension for post-setup holds only. No strings, lengths,
// hashes, arbitrary keys or field values cross the reporting boundary.
// Slot 19 tags the variant. Slots 17/18 locate the family and structural check.
// Slots 20..23 report only JSON kinds (absence and null are distinct).
fn turn_detail(c: &mut Codes, v: &Value) {
    if (c[25] < 7 && !(c[25] >= 2 && c[8] == 7 && c[1] == 2)) || c[16] != 0 {
        return;
    }
    let p = &v["params"];
    let family = match v["method"].as_str() {
        None if c[7] == 1 && c[25] == 7 => 1,
        Some("turn/started") => 2,
        Some("turn/completed") => 3,
        Some("item/started") => 4,
        Some("item/completed") => 5,
        Some("item/agentMessage/delta") => 6,
        Some("thread/tokenUsage/updated") => 7,
        Some("thread/status/changed") => 8,
        Some("account/rateLimits/updated") => 9,
        Some(
            "item/reasoning/summaryTextDelta"
            | "item/reasoning/textDelta"
            | "item/reasoning/summaryPartAdded",
        ) => 10,
        None if c[7] == 1 && c[25] == 9 => 11,
        _ => return,
    };
    c[17] = family;
    c[19] = 1;
    let container = if c[7] == 1 { &v["result"] } else { p };
    let t = &container["turn"];
    let kinds = match family {
        1..=3 => {
            // RPC id, result envelope, turn id, timestamp, items, status,
            // root, client, error, end, duration, or other invariant.
            c[18] = if family == 1 && !v["id"].is_u64() {
                1
            } else if family == 1 && fields(container, &["turn"]).is_err() {
                2
            } else if id(&t["id"]).is_err() {
                3
            } else if clock(t, "startedAt").is_err() {
                4
            } else if !t["items"].is_array()
                || !t["itemsView"].is_string()
                || (family != 3
                    && (t["items"] != json!([])
                        || !matches!(t["itemsView"].as_str(), Some("full" | "notLoaded"))))
            {
                5
            } else if !t["status"].is_string() || (family != 3 && t["status"] != "inProgress") {
                6
            } else if !t["rootTurnId"].is_null() && t["rootTurnId"] != t["id"] {
                7
            } else if !t["clientTurnId"].is_null() {
                8
            } else if !t["error"].is_null() {
                9
            } else if clock(t, "completedAt").is_err() {
                10
            } else if clock(t, "durationMs").is_err() {
                11
            } else if t.as_object().is_some_and(|m| m.len() != 10) {
                12
            } else {
                13
            };
            [
                container.get("turn"),
                t.get("id"),
                t.get("startedAt"),
                t.get("items"),
            ]
        }
        4 | 5 => [
            p.get("item"),
            p["item"].get("id"),
            p["item"].get("phase"),
            p["item"].get("text"),
        ],
        _ => [
            p.get("threadId"),
            p.get("turnId"),
            p.get("itemId"),
            p.get("delta"),
        ],
    };
    for (out, value) in c[20..24].iter_mut().zip(kinds) {
        *out = kind(value);
    }
}

pub(super) fn failed(h: Hold, op: u8, stage: u16, n: usize, frame: Option<&Value>) {
    use Hold::*;
    RECORD.with(|r| {
        let mut c = r.get();
        if c[5] != 0 {
            return;
        }
        c[3] = stage;
        c[4] = if n <= 1024 { n as u16 } else { 0 };
        c[5] = match h {
            Limit => 1,
            Framing => 2,
            Malformed => 3,
            Shape => 4,
            Binding => 5,
            Order => 6,
            Gap => 7,
            Generation => 8,
            Conflict => 9,
            Incomplete => 10,
            Provider => 11,
            Retry => 12,
            Tool => 13,
            Reroute => 14,
            Changed => 15,
            Unexpected => 16,
        };
        c[25] = op.clamp(1, 10).into();
        if let Some(v) = frame {
            structure(&mut c, v);
            turn_detail(&mut c, v);
            if c[1] < 2 && c[7] == 3 {
                c[1] = match c[8] {
                    1 if c[6] == 0 => 7,
                    1 => 6,
                    2 => 3,
                    12 => 5,
                    _ => 4,
                };
                c[2] = c[4];
            }
        }
        r.set(c);
    })
}

pub(super) fn observed(op: u8, n: usize, v: &Value, result: &Result<Observation>) {
    if let Err(h) = result {
        let stage = match h {
            Hold::Order => 5,
            Hold::Conflict | Hold::Generation | Hold::Gap => 6,
            _ if v.get("method").is_some()
                && (string(&v["method"]).is_err()
                    || v.get("params").is_none()
                    || v.get("id").is_some()
                    || v.get("emittedAtMs").is_some_and(|t| !timestamp(t))
                    || v.as_object().is_some_and(|m| {
                        m.len() > 2 + usize::from(v.get("emittedAtMs").is_some())
                    })
                    || (v["method"] == REMOTE && v.get("emittedAtMs").is_none())) =>
            {
                3
            }
            _ if v.get("method").is_none()
                && (v.get("id").is_none()
                    || v.get("result").is_some() == v.get("error").is_some()
                    || v.as_object().is_some_and(|m| m.len() != 2)) =>
            {
                3
            }
            _ => 4,
        };
        failed(*h, op, stage, n, Some(v));
    } else if op == 1 {
        RECORD.with(|r| {
            let mut c = r.get();
            if c[5] != 0 {
                return;
            }
            if matches!(result, Ok(Observation::Reply(Request::Initialize))) {
                c[1] = 1;
                c[6] = 1;
            } else if v["method"] == REMOTE {
                c[1] = 2;
                c[2] = n as u16;
            }
            r.set(c);
        });
    }
}

fn id(v: &Value) -> Result<&str> {
    let text = string(v)?;
    require(
        text.len() <= 128 && text.trim() == text && !text.chars().any(char::is_control),
        Hold::Binding,
    )?;
    Ok(text)
}

impl<'a> Bootstrap<'a> {
    pub(crate) fn new(s: &Session<'_>, cwd: &'a str) -> Result<Self> {
        RECORD.with(|r| r.set([0; 26]));
        let status = s.status();
        require(
            status.closure == Closure::Open
                && !status.stopping
                && !status.eof
                && status.last == 0
                && s.stream().incarnation != [0; 16]
                && !s.stream().target.trim().is_empty()
                && cwd.starts_with('/')
                && cwd.len() <= 256
                && !cwd.chars().any(char::is_control),
            Hold::Binding,
        )?;
        // Before Submit there is no assignment, generation or question.
        // Every frame is instead matched against the complete original StreamId.
        let mut codec = Exchange::empty(Binding {
            user: "",
            account: "",
            model: "",
            cwd,
            question: "",
            cap: 0,
            generation: 0,
            ready: false,
        });
        codec.profile = Some(Profile::default());
        Ok(Self {
            stream: s.stream().clone(),
            codec,
            originals: Vec::new(),
        })
    }

    fn check(&self, s: &Session<'_>) -> Result<usize> {
        if let Some(h) = self.codec.hold {
            return Err(h);
        }
        let status = s.status();
        require(s.stream() == &self.stream, Hold::Conflict)?;
        require(
            status.closure == Closure::Open
                && !status.stopping
                && !status.eof
                && status.covered == 0
                && status.last >= self.originals.len()
                && status.last <= self.codec.limits().0,
            Hold::Incomplete,
        )?;
        Ok(status.last)
    }

    pub(crate) fn read(&mut self, s: &Session<'_>) -> Result<usize> {
        let result = self.drain(s);
        if let Err(h) = &result {
            failed(*h, self.operation(), 1, 0, None);
            self.codec.hold = Some(*h);
        }
        result
    }

    fn drain(&mut self, s: &Session<'_>) -> Result<usize> {
        let last = self.check(s)?;
        let before = self.originals.len();
        for n in 1..=last {
            let Some(f) = s.frame(n) else {
                failed(Hold::Gap, self.operation(), 1, n, None);
                return Err(Hold::Gap);
            };
            let previous = self.originals.get(n - 1);
            if f.position != n
                || f.stream != self.stream
                || previous.is_some_and(|old| old.raw.as_slice() != f.bytes.as_ref())
            {
                failed(Hold::Conflict, self.operation(), 6, n, None);
                return Err(Hold::Conflict);
            }
            if previous.is_some() {
                continue;
            }
            let obs = self.codec.receive(0, n, &f.bytes)?;
            require(
                matches!(
                    obs,
                    Observation::Reply(_)
                        | Observation::ThreadStarted
                        | Observation::Idle
                        | Observation::Metadata
                ),
                Hold::Order,
            )?;
            self.originals.push(rx::Frame {
                position: n,
                raw: f.bytes.to_vec(),
            });
        }
        Ok(last - before)
    }

    pub(crate) fn operation(&self) -> u8 {
        self.codec.operation()
    }

    pub(crate) fn next_write(&self) -> Option<usize> {
        if self.codec.hold.is_some() {
            return None;
        }
        let shift = self.codec.profile.as_ref()?.auth_slot();
        match self.codec.next? {
            Request::AuthStatus => Some(3),
            Request::Initialize => Some(1),
            Request::Initialized => (!self.codec.gated()).then_some(2),
            Request::Account => Some(3 + shift),
            Request::Models => Some(4 + shift),
            Request::Thread => Some(5 + shift),
            Request::Limits => Some(6 + shift),
            Request::Start | Request::Interrupt => None,
        }
    }

    // The caller supplies a fresh bootstrap decision for each effect.
    pub(crate) fn setup(&mut self, s: &mut Session<'_>) -> Result<bool> {
        self.read(s)?;
        if let Some(n) = self.next_write() {
            let op = self.operation();
            let bytes = self.codec.encode(self.codec.next.ok_or(Hold::Order)?)?;
            if s.write_once(n, &bytes) != WriteOutcome::Complete(bytes.len()) {
                failed(Hold::Incomplete, op, 7, 0, None);
                self.codec.hold = Some(Hold::Incomplete);
                return Err(Hold::Incomplete);
            }
            return Ok(false);
        }
        Ok(self.snapshot().is_ok())
    }

    #[cfg(s67_presend)]
    pub(crate) fn validated_frames(&self) -> usize {
        self.originals.len()
    }

    pub(crate) fn snapshot(&self) -> Result<Snapshot<'_>> {
        let c = &self.codec;
        if let Some(h) = c.hold {
            return Err(h);
        }
        require(
            c.next == Some(Request::Start)
                && c.thread_event
                && c.pending.is_none()
                && c.turn.is_none()
                && !c.closed
                && c.frames == self.originals.len(),
            Hold::Incomplete,
        )?;
        let p = c.profile.as_ref().ok_or(Hold::Binding)?;
        Ok(Snapshot {
            principal: &p.principal,
            account: &p.account,
            plan: &p.plan,
            model: &p.model,
            thread: c.thread_id()?,
            ordinary_usage_allowed: p.ordinary,
            auth_mode: p.auth_mode.ok_or(Hold::Binding)?,
            eligible: p.eligible(),
            existing_credits: p.credits,
            resets_at: p.reset,
        })
    }

    pub(crate) fn attach<'b>(
        mut self,
        source: &'b rx::Source,
        s: &Session<'_>,
    ) -> Result<Driver<'b>>
    where
        'a: 'b,
    {
        self.read(s)?;
        let snap = self.snapshot()?;
        let m = &source.message;
        let r = &m.route;
        #[cfg(s6_live)]
        let authorized = r.connection == self.stream.target.as_ref()
            && r.payer == "managed-chatgpt"
            && (if cfg!(d3_mounted) {
                m.body == ATTENDED_MESSAGE && r.input_limit == m.body.len()
            } else if cfg!(d22_attended) {
                !m.body.trim().is_empty() && m.body.len() <= 4096 && r.input_limit == 4096
            } else {
                m.body == self.codec.approved_text() && m.body.len() == r.input_limit
            })
            && r.input_limit <= 4096;
        // The desktop binary excludes the installed transport. The Engine binds
        // this exact grant and body again at release, before any turn bytes.
        #[cfg(all(d22_desktop, not(d3_mounted)))]
        let authorized = {
            let t = &source.target;
            r.connection == "one"
                && r.payer == "included"
                && r.account == "workspace"
                && r.model == "fictional"
                && r.input_limit == 4096
                && !m.body.trim().is_empty()
                && m.body.len() <= r.input_limit
                && self.stream.target.as_ref()
                    == json!([
                        t.assignment,
                        t.attempt,
                        t.dispatch,
                        t.host_generation,
                        t.generation
                    ])
                    .to_string()
        };
        require(
            snap.eligible
                && snap.principal == source.principal
                && snap.account == r.account
                && snap.model == r.model
                && source.incarnation == self.stream.incarnation
                && source.target.generation != 0
                && r.generation == source.target.generation
                && source.target.host_generation != 0
                && r.recipient == "Codex"
                && r.destination == "direct"
                && r.context == "body"
                && !r.final_only
                && authorized,
            Hold::Binding,
        )?;
        let thread = snap.thread.to_owned();
        let session =
            id(&self.codec.thread.as_ref().ok_or(Hold::Incomplete)?["sessionId"])?.to_owned();
        let mut codec: Exchange<'b> = self.codec;
        codec.binding = Binding {
            user: &source.principal,
            account: &r.account,
            model: &r.model,
            cwd: codec.binding.cwd,
            question: &m.body,
            cap: r.input_limit,
            generation: r.generation,
            ready: true,
        };
        let mut d = Driver::from_exchange(source, self.stream, codec);
        d.prefix.frames = self.originals;
        d.prefix.ids.thread = thread;
        d.prefix.ids.session = session;
        Ok(d)
    }
}

impl Exchange<'_> {
    pub(super) fn live_reply(&mut self, r: Request, v: &Value) -> Result<Request> {
        use Request::*;
        if r == Thread {
            self.bind_thread(&v["thread"])?;
        }
        let p = self.profile.as_mut().ok_or(Hold::Binding)?;
        match r {
            AuthStatus => {
                if v.get("authToken").is_some() {
                    fields(v, &["authMethod", "authToken", "requiresOpenaiAuth"])?;
                } else {
                    fields(v, &["authMethod", "requiresOpenaiAuth"])?;
                }
                require(
                    v["authMethod"] == "chatgpt"
                        && v["requiresOpenaiAuth"] == true
                        && v["authToken"].is_null(),
                    Hold::Binding,
                )?;
                p.auth_mode = Some("chatgpt");
                Ok(Account)
            }
            Account => {
                require(p.auth_mode == Some("chatgpt"), Hold::Binding)?;
                if let Some(routing) = v.get("workspaceRouting") {
                    fields(
                        v,
                        &[
                            "account",
                            "userId",
                            "requiresOpenaiAuth",
                            "workspaceRouting",
                        ],
                    )?;
                    if !routing.is_null() {
                        fields(
                            routing,
                            &[
                                "chatgptAccountId",
                                "backendOrigin",
                                "accountRoutingOverride",
                            ],
                        )?;
                        require(
                            matches!(
                                routing["backendOrigin"].as_str(),
                                Some("https://chatgpt.com" | "https://chatgpt.com/backend-api")
                            ),
                            Hold::Reroute,
                        )?;
                        require(
                            routing["accountRoutingOverride"].is_null()
                                || routing["accountRoutingOverride"] == "NO_CONSTRAINT",
                            Hold::Reroute,
                        )?;
                        p.routing_account = Some(id(&routing["chatgptAccountId"])?.into());
                    }
                } else {
                    fields(v, &["account", "userId", "requiresOpenaiAuth"])?;
                }
                let a = &v["account"];
                fields(a, &["type", "email", "planType", "workspaceName"])?;
                require(
                    a["type"] == "chatgpt"
                        && v["requiresOpenaiAuth"] == true
                        && ["email", "workspaceName"]
                            .iter()
                            .all(|k| a[*k].is_null() || a[*k].is_string()),
                    Hold::Binding,
                )?;
                let plan = id(&a["planType"])?;
                require(
                    matches!(plan, "go" | "plus" | "pro" | "prolite" | "promax"),
                    Hold::Binding,
                )?;
                require(
                    p.routing_plan.as_deref().is_none_or(|hint| hint == plan),
                    Hold::Changed,
                )?;
                p.principal = id(&v["userId"])?.into();
                p.plan = plan.into();
                Ok(Models)
            }
            Models => {
                fields(v, &["data", "nextCursor"])?;
                let rows = v["data"].as_array().ok_or(Hold::Shape)?;
                require(
                    rows.len() <= if p.auth_slot() == 1 { MODEL_PAGE } else { 8 },
                    Hold::Limit,
                )?;
                require(v["nextCursor"].is_null(), Hold::Limit)?;
                for row in rows {
                    let default = row["isDefault"].as_bool().ok_or(Hold::Shape)?;
                    if default {
                        require(
                            p.model.is_empty()
                                && row["hidden"] == false
                                && row["inputModalities"]
                                    .as_array()
                                    .is_some_and(|a| a.iter().any(|x| x == "text"))
                                && row.get("defaultServiceTier") == Some(&Value::Null),
                            Hold::Binding,
                        )?;
                        p.model = id(&row["model"])?.into();
                    }
                }
                require(
                    !p.model.is_empty()
                        && rows.iter().filter(|r| r["model"] == p.model).count() == 1,
                    Hold::Binding,
                )?;
                Ok(Thread)
            }
            Thread => {
                let policy = &v["sandbox"];
                #[cfg(any(d3_native, d3_probe))]
                require(v.get("runtimeWorkspaceRoots").is_some(), Hold::Binding)?;
                let mut keys = vec![
                    "thread",
                    "model",
                    "modelProvider",
                    "serviceTier",
                    "disabledPluginIds",
                    "cwd",
                    "instructionSources",
                    "approvalPolicy",
                    "approvalsReviewer",
                    "sandbox",
                    "reasoningEffort",
                ];
                if v.get("runtimeWorkspaceRoots").is_some() {
                    keys.extend([
                        "runtimeWorkspaceRoots",
                        "activePermissionProfile",
                        "multiAgentMode",
                    ]);
                    require(
                        v["runtimeWorkspaceRoots"] == json!([self.binding.cwd])
                            && (if cfg!(any(d3_native, d3_probe)) {
                                development_profile(v, self.binding.cwd)
                            } else {
                                v["activePermissionProfile"].is_null()
                            })
                            && v["multiAgentMode"] == "explicitRequestOnly",
                        Hold::Binding,
                    )?;
                }
                fields(v, &keys)?;
                require(
                    v["model"] == p.model
                        && v["modelProvider"] == "openai"
                        && v["serviceTier"].is_null()
                        && v["cwd"] == self.binding.cwd
                        && (v["instructionSources"] == json!([])
                            || (cfg!(any(d3_probe, d3_mounted))
                                && v["instructionSources"]
                                    == json!([format!("{}/AGENTS.md", self.binding.cwd)])))
                        && (cfg!(any(d3_native, d3_probe))
                            || (v["approvalPolicy"] == "never"
                                && v["approvalsReviewer"] == "user"))
                        && v["disabledPluginIds"]
                            .as_array()
                            .is_some_and(|a| a.iter().all(Value::is_string))
                        && (cfg!(any(d3_native, d3_probe))
                            || *policy == json!({"type":"readOnly","networkAccess":false}))
                        && v["reasoningEffort"] == v["thread"]["reasoningEffort"],
                    Hold::Binding,
                )?;
                Ok(Limits)
            }
            Limits => {
                fields(
                    v,
                    &[
                        "ordinaryUsageAllowed",
                        "rateLimits",
                        "rateLimitsByLimitId",
                        "rateLimitResetCredits",
                        "accountId",
                        "rateLimitUpsell",
                    ],
                )?;
                p.account = id(&v["accountId"])?.into();
                require(
                    p.routing_account
                        .as_deref()
                        .is_none_or(|id| id == p.account),
                    Hold::Conflict,
                )?;
                let bucket = &v["rateLimits"];
                require(
                    bucket["limitId"] == "codex"
                        && bucket["planType"] == p.plan
                        && matches!(
                            bucket.get("spendControlReached"),
                            Some(Value::Null | Value::Bool(false))
                        )
                        && bucket.get("rateLimitReachedType") == Some(&Value::Null),
                    Hold::Binding,
                )?;
                let buckets = &v["rateLimitsByLimitId"];
                require(
                    buckets.is_null()
                        || buckets.as_object().is_some_and(|m| {
                            m.get("codex") == Some(bucket)
                                && m.values().all(|b| {
                                    matches!(
                                        b.get("spendControlReached"),
                                        Some(Value::Null | Value::Bool(false))
                                    ) && b.get("rateLimitReachedType") == Some(&Value::Null)
                                })
                        }),
                    Hold::Conflict,
                )?;
                // Same snapshot schema, different authority. Only the correlated
                // response supplies admission facts, after the checks above.
                accounting_snapshot(bucket, Some(bucket), false).map_err(|_| Hold::Binding)?;
                p.reset = ["primary", "secondary"]
                    .iter()
                    .filter_map(|&name| bucket[name]["resetsAt"].as_u64())
                    .min();
                p.ordinary = match &v["ordinaryUsageAllowed"] {
                    Value::Null => None,
                    Value::Bool(b) => Some(*b),
                    _ => return Err(Hold::Shape),
                };
                p.credits = bucket["credits"]["hasCredits"].as_bool();
                require(p.eligible(), Hold::Binding)?;
                p.limits = Some(bucket.clone());
                Ok(Start)
            }
            _ => Err(Hold::Order),
        }
    }

    pub(super) fn live_notice(&mut self, name: &str, p: &Value) -> Result<bool> {
        if name == "thread/name/updated" {
            require(string(&p["threadId"])? == self.thread_id()?, Hold::Conflict)?;
            if let Some(label) = p.get("threadName") {
                fields(p, &["threadId", "threadName"])?;
                require(label.is_null() || label.is_string(), Hold::Shape)?;
            } else {
                fields(p, &["threadId"])?;
            }
            return Ok(true);
        }
        if name == "thread/closed" {
            fields(p, &["threadId"])?;
            require(
                string(&p["threadId"])? == self.thread_id()?
                    && self.terminal.is_some()
                    && self.pending.is_none(),
                Hold::Order,
            )?;
            // An unload notice is not evidence of pipe EOF or process exit.
            return Ok(true);
        }
        if name == "account/rateLimits/updated" {
            let base = self.profile.as_ref().and_then(|s| s.limits.as_ref());
            let released = self.waiting(Request::Start) || self.turn.is_some();
            let validation = fields(p, &["rateLimits"])
                .map_err(|_| AccountingFault::Envelope)
                .and_then(|_| accounting_snapshot(&p["rateLimits"], base, released));
            if let Err(reason) = validation {
                if self.installed() && self.operation() >= 2 {
                    RECORD.with(|r| {
                        let mut c = r.get();
                        if c[5] == 0 {
                            c[18] = reason as u16;
                            r.set(c);
                        }
                    });
                }
                return Err(Hold::Changed);
            }
            return Ok(true);
        }
        if name == "thread/status/changed" && p["status"] == json!({"type":"notLoaded"}) {
            fields(p, &["threadId", "status"])?;
            require(
                string(&p["threadId"])? == self.thread_id()? && self.terminal.is_some(),
                Hold::Order,
            )?;
            return Ok(true);
        }
        Ok(false)
    }
}

impl Profile {
    // The legacy six-write offline peer has no auth RPC.
    fn cli_version(&self) -> &'static str {
        #[cfg(test)]
        if self.legacy_peer {
            return "0.177.4";
        }
        "0.178.0-alpha.5"
    }

    pub(super) fn auth_slot(&self) -> usize {
        #[cfg(test)]
        if self.legacy_peer {
            return 0;
        }
        1
    }

    fn eligible(&self) -> bool {
        self.auth_mode == Some("chatgpt")
            && (self.ordinary == Some(true) || self.credits == Some(true))
    }

    pub(super) fn thread(&self, t: &Value, cwd: &str, bound: &mut Option<Value>) -> Result<()> {
        let mut required = vec![
            "id",
            "sessionId",
            "forkedFromId",
            "parentThreadId",
            "preview",
            "ephemeral",
            "section",
            "sectionEnteredAt",
            "projectId",
            "historyMode",
            "modelProvider",
            "model",
            "reasoningEffort",
            "createdAt",
            "updatedAt",
            "recencyAt",
            "status",
            "path",
            "cwd",
            "cliVersion",
            "originator",
            "source",
            "threadSource",
            "agentNickname",
            "agentRole",
            "gitInfo",
            "name",
            "turns",
        ];
        if t.get("canAcceptDirectInput").is_some() {
            required.extend([
                "attachedToThreadId",
                "extra",
                "daybreakEnabled",
                "daybreakProgramPropagationEnrolled",
                "canAcceptDirectInput",
                "environments",
            ]);
            let env = &t["environments"][0];
            fields(env, &["cwd", "environmentId", "runtimeWorkspaceRoots"])?;
            require(
                t["attachedToThreadId"].is_null()
                    && t["extra"].is_null()
                    && t["daybreakEnabled"].is_null()
                    && t["daybreakProgramPropagationEnrolled"] == false
                    && t["canAcceptDirectInput"] == true
                    && t["environments"].as_array().is_some_and(|v| v.len() == 1)
                    && env["environmentId"] == "local"
                    && env["cwd"] == cwd
                    && env["runtimeWorkspaceRoots"] == json!([cwd]),
                Hold::Binding,
            )?;
        }
        fields(t, &required)?;
        id(&t["id"])?;
        id(&t["sessionId"])?;
        require(
            !self.model.is_empty()
                && t["model"] == self.model
                && t["modelProvider"] == "openai"
                && t["cwd"] == cwd
                && t["ephemeral"] == true
                && t["preview"] == ""
                && t["cliVersion"] == self.cli_version()
                && t["turns"] == json!([])
                && (t["originator"].is_null() || t["originator"] == "marlotte")
                && (t["source"] == "appServer"
                    || (t["originator"] == "marlotte"
                        && t["source"] == "vscode"
                        && t.get("environments").is_some()))
                && [
                    "forkedFromId",
                    "parentThreadId",
                    "section",
                    "sectionEnteredAt",
                    "projectId",
                    "path",
                    "threadSource",
                    "agentNickname",
                    "agentRole",
                    "gitInfo",
                    "name",
                ]
                .iter()
                .all(|k| {
                    t[*k].is_null()
                        || (cfg!(any(d3_probe, d3_attended))
                            && *k == "gitInfo"
                            && t[*k]
                                == json!({"sha":"a8807331a66e14683fbacaf5fc95ff6341ca71cb",
                                        "branch":"candidate","originUrl":null}))
                })
                && number(&t["updatedAt"])? >= number(&t["createdAt"])?
                && t["historyMode"].is_string()
                && (t["reasoningEffort"].is_null() || t["reasoningEffort"].is_string())
                && t["status"] == json!({"type":"idle"}),
            Hold::Binding,
        )?;
        if let Some(old) = bound {
            require(*old == *t, Hold::Conflict)?;
        } else {
            *bound = Some(t.clone());
        }
        Ok(())
    }

    // Validate optional embedded times without changing the retained LF record.
    pub(super) fn item(
        &mut self,
        item: &Value,
        opening: bool,
        ms: u64,
        items: &Items,
    ) -> Result<Value> {
        require(ms <= i64::MAX as u64, Hold::Limit)?;
        let key = id(&item["id"])?;
        if opening {
            require(self.open_ms.is_none(), Hold::Order)?;
            self.first_item_ms.get_or_insert(ms);
            self.open_ms = Some(ms);
        } else {
            let start = self.open_ms.take().ok_or(Hold::Order)?;
            require(
                item["startedAtMs"].is_null() || item["startedAtMs"] == start,
                Hold::Conflict,
            )?;
            if item["type"] == "agentMessage" {
                self.answer_times = Some((start, ms));
            }
        }
        let mut value = item.clone();
        let object = value.as_object_mut().ok_or(Hold::Shape)?;
        for name in ["startedAtMs", "completedAtMs"] {
            if let Some(v) = object.remove(name) {
                if !v.is_null() {
                    let at = number(&v)?;
                    require(
                        if name == "completedAtMs" {
                            !opening && at == ms
                        } else if opening {
                            at == ms
                        } else {
                            at <= ms
                        },
                        Hold::Conflict,
                    )?;
                }
            }
        }
        if opening {
            require(
                !self.completed.iter().any(|v| v["id"] == key),
                Hold::Conflict,
            )?;
        }
        if item["type"] == "reasoning" {
            fields(&value, &["type", "id", "summary", "content"])?;
            require(
                matches!(items, Items::Seen(_))
                    && ["summary", "content"].iter().all(|k| {
                        item[*k]
                            .as_array()
                            .is_some_and(|a| a.iter().all(Value::is_string))
                    }),
                Hold::Shape,
            )?;
            if opening {
                require(self.reasoning.is_none(), Hold::Order)?;
                self.reasoning = Some(key.into());
            } else {
                require(
                    self.reasoning.take().as_deref() == Some(key),
                    Hold::Conflict,
                )?;
            }
        } else {
            require(self.reasoning.is_none(), Hold::Order)?;
        }
        if !opening {
            self.completed.push(item.clone());
        }
        Ok(value)
    }

    // No reasoning text is emitted as an answer or retained in diagnostics.
    pub(super) fn reasoning_notice(&self, name: &str, p: &Value) -> Result<()> {
        let index = if name == "item/reasoning/textDelta" {
            "contentIndex"
        } else {
            "summaryIndex"
        };
        let mut keys = vec!["threadId", "turnId", "itemId", index];
        if name != "item/reasoning/summaryPartAdded" {
            keys.push("delta");
            require(p["delta"].is_string(), Hold::Shape)?;
        }
        fields(p, &keys)?;
        require(number(&p[index])? <= i64::MAX as u64, Hold::Limit)?;
        require(
            self.reasoning.as_deref() == Some(id(&p["itemId"])?),
            Hold::Conflict,
        )
    }

    pub(super) fn terminal(&self, t: &Value, expected: &mut Value) -> Result<()> {
        require(self.reasoning.is_none(), Hold::Incomplete)?;
        // 0.177.4 thread_state::track_current_turn_event selects either
        // FinalAnswer or an unphased item for the terminal summary. A full
        // history is not a selection. It cannot resolve an unknown phase.
        if t["status"] == "completed" && t["itemsView"] != "summary" {
            require(
                self.completed
                    .last()
                    .is_some_and(|item| item["phase"] == "final_answer"),
                Hold::Incomplete,
            )?;
        }
        match t["itemsView"].as_str() {
            Some("full") => require(
                t["items"].as_array() == Some(&self.completed),
                Hold::Conflict,
            )?,
            Some("summary") => {
                // The server echoes just the last assistant item. It cannot
                // supply a missing event or replace a single byte of the answer.
                let last = self.completed.last().ok_or(Hold::Incomplete)?;
                require(
                    t["status"] == "completed"
                        && last["type"] == "agentMessage"
                        && t["items"].as_array().is_some_and(|a| a.len() == 1),
                    Hold::Conflict,
                )?;
                let (start, end) = self.answer_times.ok_or(Hold::Incomplete)?;
                let mut echo = t["items"][0].clone();
                for (key, at) in [("startedAtMs", start), ("completedAtMs", end)] {
                    if let Some(value) = echo.as_object_mut().ok_or(Hold::Shape)?.remove(key) {
                        require(value.is_null() || value == at, Hold::Conflict)?;
                    }
                }
                let mut item = last.clone();
                let fields = item.as_object_mut().ok_or(Hold::Shape)?;
                fields.remove("startedAtMs");
                fields.remove("completedAtMs");
                require(item == echo, Hold::Conflict)?;
            }
            Some("notLoaded") => {
                require(t["items"] == json!([]), Hold::Conflict)?;
            }
            _ => return Err(Hold::Shape),
        }
        expected["itemsView"] = t["itemsView"].clone();
        expected["items"] = t["items"].clone();
        Ok(())
    }

    pub(super) fn clocks(&self, t: &Value, expected: &mut Value, last: u64) -> Result<()> {
        let start = clock(t, "startedAt")?;
        let bound = clock(expected, "startedAt")?;
        let end = clock(t, "completedAt")?;
        let duration = clock(t, "durationMs")?;
        // Even without endpoint seconds a reported duration must cover
        // the observed item span, allowing the same subsecond tolerance.
        if let (Some(first), Some(ms)) = (self.first_item_ms, duration) {
            require(
                last.saturating_sub(first).saturating_sub(ms) < 1000,
                Hold::Conflict,
            )?;
        }
        if let (Some(a), Some(b)) = (start, bound) {
            require(a == b, Hold::Conflict)?;
        }
        if let Some(a) = start.or(bound) {
            require(
                self.first_item_ms.is_none_or(|ms| a <= ms / 1000),
                Hold::Conflict,
            )?;
            if let Some(b) = end {
                let elapsed = b
                    .checked_sub(a)
                    .ok_or(Hold::Conflict)?
                    .checked_mul(1000)
                    .ok_or(Hold::Limit)?;
                require(
                    duration.is_none_or(|ms| ms.abs_diff(elapsed) < 1000),
                    Hold::Conflict,
                )?;
            }
        }
        require(end.is_none_or(|b| last / 1000 <= b), Hold::Conflict)?;
        for k in ["startedAt", "completedAt", "durationMs"] {
            expected[k] = t[k].clone();
        }
        Ok(())
    }
}

fn clock(t: &Value, name: &str) -> Result<Option<u64>> {
    match t.get(name) {
        Some(Value::Null) => Ok(None),
        Some(v) if v.is_i64() => Ok(Some(number(v)?)),
        _ => Err(Hold::Shape),
    }
}

pub(super) fn turn(t: &Value, bound: &mut Option<Value>) -> Result<()> {
    let key = id(&t["id"])?;
    let start = clock(t, "startedAt")?;
    require(
        (t["rootTurnId"].is_null() || t["rootTurnId"] == key)
            && matches!(t["itemsView"].as_str(), Some("full" | "notLoaded"))
            && *t
                == json!({"id":key,"clientTurnId":null,"rootTurnId":t["rootTurnId"],
        "items":[],"itemsView":t["itemsView"],"status":"inProgress","error":null,
        "startedAt":start,"completedAt":null,"durationMs":null}),
        Hold::Binding,
    )?;
    // The 0.177.4 reply has no start timestamp. Enrich in either
    // order without treating a nullable snapshot as a second identity.
    if let Some(old) = bound {
        require(
            old["id"] == key && old["rootTurnId"] == t["rootTurnId"],
            Hold::Conflict,
        )?;
        if let Some(at) = start {
            require(
                old["startedAt"].is_null() || old["startedAt"] == at,
                Hold::Conflict,
            )?;
            old["startedAt"] = json!(at);
        }
    } else {
        *bound = Some(t.clone());
    }
    Ok(())
}

#[cfg(all(test, s6_live))]
pub(crate) mod tests {
    use super::super::super::channel::{Mode, Offline};
    use super::*;
    use marlotte_engine::api::interaction::{Message, Origin, Route, Target};

    fn remote() -> Value {
        json!({"method":REMOTE,"emittedAtMs":0,"params":{"status":"disabled","serverName":"PRIVATE","installationId":"PRIVATE","environmentId":null}})
    }

    fn line_of(v: Value) -> Vec<u8> {
        format!("{v}\n").into_bytes()
    }

    fn probe() -> Bootstrap<'static> {
        let target = Target {
            assignment: "a".into(),
            attempt: "b".into(),
            dispatch: "c".into(),
            host_generation: 3,
            generation: 8,
        };
        let mut h = Offline::launch(&target, Mode::Golden).unwrap();
        let mut b = Bootstrap::new(&h.session(), "/empty").unwrap();
        assert!(!b.setup(&mut h.session()).unwrap());
        assert_eq!(b.read(&h.session()), Ok(1));
        assert_eq!(b.read(&h.session()), Ok(0));
        assert!(!b.setup(&mut h.session()).unwrap());
        assert_eq!(h.writes().len(), 1);
        assert!(h.cancel());
        b
    }

    fn codes() -> Vec<u16> {
        let s = report();
        assert!(s.len() < 508 && s.bytes().all(|c| c.is_ascii_digit() || c == b' '));
        let c: Vec<u16> = s.split(' ').map(|v| v.parse().unwrap()).collect();
        assert_eq!(c.len(), 26);
        c
    }

    #[test]
    fn startup_gate() {
        let mut b = probe();
        assert_eq!(b.next_write(), None);
        assert_eq!(codes()[1], 1);
        assert_eq!(b.codec.encode(Request::Initialized), Err(Hold::Order));
        for ms in [0, i64::MAX] {
            let mut b = probe();
            let mut v = remote();
            v["emittedAtMs"] = json!(ms);
            assert_eq!(
                b.codec.receive(0, 2, &line_of(v)),
                Ok(Observation::Metadata)
            );
            assert_eq!(b.next_write(), Some(2));
            assert_eq!(&codes()[..7], &[1, 2, 2, 0, 0, 0, 1]);
            b.codec.encode(Request::Initialized).unwrap();
            assert_eq!(b.next_write(), Some(3));
            assert_eq!(b.codec.receive(0, 3, &line_of(remote())), Err(Hold::Order));
            assert_eq!(codes()[1], 2);
            assert_eq!(b.next_write(), None);
        }
    }

    #[test]
    fn startup_refusals() {
        let mut bad = vec![
            json!({"method":"configWarning","params":{"summary":"PRIVATE","details":null},"emittedAtMs":1234}),
            json!({"method":"PRIVATE","params":{},"emittedAtMs":0}),
        ];
        for name in ["status", "environmentId", "serverName", "installationId"] {
            let mut v = remote();
            v["params"].as_object_mut().unwrap().remove(name);
            bad.push(v);
        }
        let mut v = remote();
        v.as_object_mut().unwrap().remove("emittedAtMs");
        bad.push(v);
        for value in [
            Value::Null,
            json!(-1),
            json!(u64::MAX),
            json!("0"),
            json!({}),
            json!(false),
        ] {
            let mut v = remote();
            v["emittedAtMs"] = value;
            bad.push(v);
        }
        let mut populated = remote();
        populated["params"]["environmentId"] = json!("PRIVATE");
        bad.push(populated);
        for value in ["connecting", "connected", "errored", "PRIVATE"] {
            let mut v = remote();
            v["params"]["status"] = json!(value);
            bad.push(v);
        }
        for name in [
            "serverName",
            "installationId",
            "environmentId",
            "additional",
        ] {
            let mut v = remote();
            v["params"][name] = json!(1);
            bad.push(v);
        }
        for name in ["id", "result", "error", "jsonrpc", "trace", "PRIVATE"] {
            let mut v = remote();
            v[name] = Value::Null;
            bad.push(v);
        }
        for v in bad {
            let mut b = probe();
            assert!(b.codec.receive(0, 2, &line_of(v)).is_err());
            let first = report();
            assert!(b.codec.receive(0, 3, &line_of(remote())).is_err());
            assert_eq!(first, report());
            assert_eq!(b.next_write(), None);
        }
        for prefix in [r#""emittedAtMs":0.5,"#, r#""emitted\u0041tMs":1,"#] {
            let mut b = probe();
            let line = format!("{{{prefix}{}\n", &remote().to_string()[1..]);
            assert_eq!(b.codec.receive(0, 2, line.as_bytes()), Err(Hold::Malformed));
        }
    }

    #[test]
    fn diagnostic_privacy() {
        let mut reports = Vec::new();
        for private in ["PRIVATE", "other\n\u{1234}"] {
            let mut b = probe();
            let v = json!({"method":private, "params":{"x":private}, (private):private});
            assert_eq!(b.codec.receive(0, 2, &line_of(v)), Err(Hold::Shape));
            let c = codes();
            assert_eq!(&c[7..16], &[3, 12, 3, 1, 6, 8, 1, 6, 1]);
            reports.push(report());
        }
        assert_eq!(reports[0], reports[1]);
        let mut b = probe();
        let v = json!({"method":"configWarning","params":{"summary":"PRIVATE","details":null},"emittedAtMs":1});
        assert_eq!(b.codec.receive(0, 2, &line_of(v)), Err(Hold::Unexpected));
        let c = codes();
        assert_eq!((c[1], c[8], c[16], c[24], c[25]), (3, 2, 2, 2, 1));
    }

    #[test]
    fn later_fault() {
        let mut b = probe();
        b.codec.receive(0, 2, &line_of(remote())).unwrap();
        b.codec.encode(Request::Initialized).unwrap();
        b.codec.encode(Request::AuthStatus).unwrap();
        b.codec
            .receive(0, 3, &line_of(json!({"id":8,"result":managed()})))
            .unwrap();
        b.codec.encode(Request::Account).unwrap();
        let v = json!({"method":"account/updated","params":{"authMode":"PRIVATE","planType":null,"reason":null},"emittedAtMs":1});
        assert_eq!(b.codec.receive(0, 4, &line_of(v)), Err(Hold::Changed));
        let c = codes();
        assert_eq!(&c[..10], &[1, 2, 2, 4, 4, 15, 1, 3, 6, 7]);
        assert_eq!(c[25], 3);
        failure(Hold::Incomplete, 10);
        assert_eq!(codes(), c);
        let mut b = probe();
        b.codec.receive(0, 2, &line_of(remote())).unwrap();
        b.codec.encode(Request::Initialized).unwrap();
        b.codec.encode(Request::AuthStatus).unwrap();
        let v = json!({"id":8,"result":managed(),"emittedAtMs":123});
        assert_eq!(b.codec.receive(0, 3, &line_of(v)), Err(Hold::Shape));
        assert_eq!(codes()[25], 2);
    }

    const SKILLS: &[u8] = b"{\"method\":\"skills/changed\",\"params\":{},\"emittedAtMs\":1}\n";

    // Recreate the known S6.4 prefix on the test channel. Only the synthetic
    // fixture specifies the contents of the fourth frame's params object.
    fn pending_account(mode: Mode) -> (Offline, Bootstrap<'static>) {
        let mut h = Offline::installed(mode);
        let mut b = Bootstrap::new(&h.session(), "/empty").unwrap();
        for n in 1..=4 {
            assert_eq!(b.next_write(), Some(n));
            assert!(!b.setup(&mut h.session()).unwrap());
            if n == 1 {
                h.feed(h.fixture(1, 1).as_bytes());
                h.feed(&line_of(remote()));
            } else if n == 3 {
                h.feed(&line_of(json!({"id":8,"result":managed()})));
            }
            b.read(&h.session()).unwrap();
        }
        (h, b)
    }

    #[test]
    fn skills_interleaved() {
        let (mut h, mut b) = pending_account(Mode::Golden);
        let first = report();
        for n in 4..=5 {
            h.feed(SKILLS);
            assert!(!b.setup(&mut h.session()).unwrap());
            assert_eq!(b.read(&h.session()), Ok(0));
            assert_eq!(b.originals.len(), n);
            assert_eq!(b.originals[n - 1].raw.as_slice(), SKILLS);
            assert_eq!(b.codec.pending, Some((2, Request::Account)));
            assert_eq!(b.next_write(), None);
            assert!(b.snapshot().is_err());
            assert_eq!(h.writes().len(), 4);
            assert_eq!(first, report());
        }
        h.feed(h.fixture(2, 2).as_bytes());
        h.feed(b"{\"params\":{},\"method\":\"skills/changed\"}\n");
        assert_eq!(b.read(&h.session()), Ok(2));
        assert_eq!(b.next_write(), Some(5));
        assert!(h.cancel());

        let (mut h, mut b) = pending_account(Mode::Golden);
        h.feed(SKILLS);
        assert_eq!(b.read(&h.session()), Ok(1));
        assert!(h.close());
        assert_eq!(b.read(&h.session()), Err(Hold::Incomplete));
        assert_eq!(h.writes().len(), 4);
    }

    #[test]
    fn skills_rejected() {
        let mut early = probe();
        assert_eq!(early.codec.receive(0, 2, SKILLS), Err(Hold::Order));
        for (v, hold) in [
            (json!({"method":"skills/changed"}), Hold::Shape),
            (
                json!({"method":"skills/changed","params":null}),
                Hold::Shape,
            ),
            (json!({"method":"skills/changed","params":[]}), Hold::Shape),
            (
                json!({"method":"skills/changed","params":{"skill":"PRIVATE"}}),
                Hold::Shape,
            ),
            (
                json!({"method":"skills/changed","params":{},"extra":1}),
                Hold::Shape,
            ),
            (
                json!({"method":"skills/changed","params":{},"emittedAtMs":-1}),
                Hold::Shape,
            ),
            (
                json!({"method":"skills/changed","params":{},"id":2}),
                Hold::Unexpected,
            ),
            (
                json!({"method":"skills/changed/other","params":{}}),
                Hold::Unexpected,
            ),
            (
                json!({"method":"configWarning","params":{"summary":"PRIVATE","details":null}}),
                Hold::Unexpected,
            ),
            (
                json!({"method":"account/updated","params":{"authMode":"chatgpt","planType":"plus","reason":"unknown"}}),
                Hold::Changed,
            ),
            (json!({"id":3,"result":{}}), Hold::Conflict),
        ] {
            let (mut h, mut b) = pending_account(Mode::Golden);
            h.feed(SKILLS);
            h.feed(&line_of(v));
            h.feed(h.fixture(2, 2).as_bytes());
            assert_eq!(b.read(&h.session()), Err(hold));
            assert_eq!(b.next_write(), None);
            assert_eq!(h.writes().len(), 4);
            let c = codes();
            assert_eq!((c[1], c[4], c[25]), (2, 5, 3));
            assert!(h.cancel());
        }
    }

    #[test]
    fn routing_needs_authoritative_reply() {
        let mut notice = json!({"method":"account/updated","params":{"authMode":"chatgpt","planType":"plus","reason":"workspaceRoutingReady"},"emittedAtMs":1234});
        for split in [false, true] {
            let (mut h, mut b) = pending_account(Mode::Golden);
            h.feed(SKILLS);
            h.feed(&line_of(notice.clone()));
            if split {
                assert!(!b.setup(&mut h.session()).unwrap());
                assert_eq!(b.codec.pending, Some((2, Request::Account)));
                assert_eq!(h.writes().len(), 4);
                assert!(b.snapshot().is_err());
            }
            h.feed(&line_of(notice.clone()));
            h.feed(h.fixture(2, 2).as_bytes());
            b.read(&h.session()).unwrap();
            assert_eq!(b.next_write(), Some(5));
            assert_eq!(b.originals.len(), 7);
            h.feed(&line_of(notice.clone()));
            assert_eq!(b.read(&h.session()), Err(Hold::Changed));
            assert!(h.cancel());
        }
        for (key, bad) in [
            ("reason", Value::Null),
            ("reason", json!("unknown")),
            ("authMode", json!("apikey")),
            ("authMode", Value::Null),
            ("planType", json!("pro")),
        ] {
            let (mut h, mut b) = pending_account(Mode::Golden);
            let mut other = notice.clone();
            other["params"][key] = bad;
            h.feed(&line_of(other));
            h.feed(h.fixture(2, 2).as_bytes());
            assert!(b.read(&h.session()).is_err());
            assert!(b.snapshot().is_err() && b.next_write().is_none());
            assert!(h.cancel());
        }
        let (mut h, mut b) = pending_account(Mode::Golden);
        h.feed(&line_of(notice.clone()));
        notice["params"]["planType"] = json!("pro");
        h.feed(&line_of(notice));
        assert_eq!(b.read(&h.session()), Err(Hold::Changed));
        assert!(h.cancel());
    }

    #[test]
    fn routing_account_must_match_limits() {
        for (backend, account, ok) in [
            ("https://chatgpt.com", "workspace", true),
            ("https://example.invalid", "workspace", false),
            ("https://chatgpt.com", "other", false),
        ] {
            let (mut h, mut b) = pending_account(Mode::Golden);
            let mut reply: Value = serde_json::from_str(&h.fixture(2, 2)).unwrap();
            reply["result"]["workspaceRouting"] = json!({"chatgptAccountId":account,"backendOrigin":backend,"accountRoutingOverride":null});
            h.feed(&line_of(reply));
            let r = b.setup(&mut h.session());
            if backend != "https://chatgpt.com" {
                assert_eq!(r, Err(Hold::Reroute));
            } else {
                assert_eq!(r, Ok(false));
                for (start, end) in [(3, 3), (4, 5)] {
                    h.feed(h.fixture(start, end).as_bytes());
                    assert_eq!(b.setup(&mut h.session()), Ok(false));
                }
                h.feed(h.fixture(6, 6).as_bytes());
                assert_eq!(
                    b.setup(&mut h.session()),
                    if ok { Ok(true) } else { Err(Hold::Conflict) }
                );
            }
            assert_eq!(b.snapshot().is_ok(), ok);
            assert!(h.cancel());
        }
    }

    #[test]
    fn complete_model_catalog_only() {
        for (n, cursor, ok) in [
            (9, Value::Null, true),
            (32, Value::Null, true),
            (33, Value::Null, false),
            (1, json!("next"), false),
        ] {
            let (mut h, mut b) = pending_account(Mode::Golden);
            h.feed(h.fixture(2, 2).as_bytes());
            assert_eq!(b.setup(&mut h.session()), Ok(false));
            let mut reply: Value = serde_json::from_str(&h.fixture(3, 3)).unwrap();
            let v = &mut reply["result"];
            let row = v["data"][0].clone();
            v["data"] = json!([row]);
            for _ in 1..n {
                v["data"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!({"isDefault":false,"model":"other"}));
            }
            v["nextCursor"] = cursor;
            h.feed(&line_of(reply));
            assert_eq!(b.read(&h.session()).is_ok(), ok);
            assert_eq!(b.next_write(), ok.then_some(6));
            assert!(h.cancel());
        }
    }

    #[test]
    fn startup_status_is_never_a_tool_grant() {
        let (mut h, mut b) = pending_account(Mode::Golden);
        for (start, end) in [(2, 2), (3, 3), (4, 5)] {
            h.feed(h.fixture(start, end).as_bytes());
            assert!(!b.setup(&mut h.session()).unwrap());
        }
        let mut status = json!({"method":"mcpServer/startupStatus/updated","params":{"threadId":"T","name":"fixture","status":"starting","error":null,"environmentId":null,"durationMs":null,"failureReason":null}});
        h.feed(&line_of(status.clone()));
        status["params"]["status"] = json!("failed");
        status["params"]["error"] = json!("PRIVATE");
        status["params"]["durationMs"] = json!(1);
        h.feed(&line_of(status.clone()));
        assert_eq!(b.read(&h.session()), Ok(2));
        assert_eq!(b.codec.pending, Some((5, Request::Limits)));
        assert_eq!(h.writes().len(), 7);
        assert!(b.snapshot().is_err());
        for (k, x) in [
            ("threadId", json!("other")),
            ("environmentId", json!("remote")),
            ("failureReason", json!("reauthenticationRequired")),
            ("status", json!("ready")),
            ("extra", Value::Null),
        ] {
            let mut bad = status.clone();
            bad["params"][k] = x;
            assert!(b
                .codec
                .notice("mcpServer/startupStatus/updated", &bad)
                .is_err());
        }
        h.feed(h.fixture(6, 6).as_bytes());
        assert!(b.setup(&mut h.session()).unwrap());
        h.feed(b"{\"method\":\"item/tool/call\",\"params\":{},\"id\":42}\n");
        assert_eq!(b.read(&h.session()), Err(Hold::Tool));
        assert!(b.snapshot().is_err());
        assert!(h.cancel());
    }

    #[test]
    fn scoped_thread_extensions() {
        let (mut h, _) = pending_account(Mode::Golden);
        let mut t: Value =
            serde_json::from_str::<Value>(&h.fixture(4, 4)).unwrap()["result"]["thread"].clone();
        let p = Profile {
            model: t["model"].as_str().unwrap().to_owned(),
            ..Profile::default()
        };
        for k in ["attachedToThreadId", "extra", "daybreakEnabled"] {
            t[k] = Value::Null;
        }
        t["canAcceptDirectInput"] = json!(true);
        t["daybreakProgramPropagationEnrolled"] = json!(false);
        t["source"] = json!("vscode");
        t["originator"] = json!("marlotte");
        t["environments"] =
            json!([{"cwd":"/empty","environmentId":"local","runtimeWorkspaceRoots":["/empty"]}]);
        assert!(p.thread(&t, "/empty", &mut None).is_ok());
        for (k, x) in [
            ("cliVersion", json!("0.177.4")),
            ("cliVersion", json!("0.178.0-alpha.6")),
            ("attachedToThreadId", json!("prior")),
            ("originator", json!("other")),
            ("source", json!("cli")),
            ("daybreakProgramPropagationEnrolled", json!(true)),
            (
                "environments",
                json!([{"cwd":"/empty","environmentId":"local","runtimeWorkspaceRoots":["/other"]}]),
            ),
        ] {
            let mut bad = t.clone();
            bad[k] = x;
            assert!(p.thread(&bad, "/empty", &mut None).is_err());
        }
        assert!(h.cancel());
    }

    #[test]
    fn skills_drain() {
        for mode in [Mode::Golden, Mode::Interrupted, Mode::Trailing] {
            let (mut h, mut b) = pending_account(mode);
            h.feed(SKILLS);
            for (start, end) in [(2, 2), (3, 3), (4, 5), (6, 6)] {
                h.feed(h.fixture(start, end).as_bytes());
                assert_eq!(b.setup(&mut h.session()).unwrap(), start == 6);
            }
            let src = fixture_source(
                &h,
                &b,
                Target {
                    assignment: "fixture".into(),
                    attempt: "attempt".into(),
                    dispatch: "dispatch".into(),
                    generation: 1,
                    host_generation: 3,
                },
            );
            let mut d = b.attach(&src, &h.session()).unwrap();
            let wire = d.start(&h.session()).unwrap();
            let outcome = h.write_once(8, &wire);
            d.confirm(&h.session(), &wire, outcome).unwrap();
            let stop = mode == Mode::Interrupted;
            h.feed(h.fixture(7, if stop { 12 } else { 17 }).as_bytes());
            d.read(&h.session()).unwrap();
            if stop {
                h.request_stop();
                d.interrupt(&mut h.session(), "original").unwrap();
                h.feed(SKILLS);
                d.read(&h.session()).unwrap();
                assert!(d.codec.waiting(Request::Interrupt) && !d.done());
                h.feed(h.fixture(13, 14).as_bytes());
                d.read(&h.session()).unwrap();
            }
            assert!(d.done());
            let count = d.prefix.observations.len();
            h.feed(SKILLS);
            assert_eq!(d.read(&h.session()), Ok(1));
            assert_eq!(d.prefix.observations.len(), count);
            assert_eq!(h.writes().len(), if stop { 9 } else { 8 });
            if mode == Mode::Trailing {
                h.feed(b"{\n");
            }
            assert!(h.close());
            if mode == Mode::Trailing {
                assert_eq!(d.finish(&h.session()), Err(Hold::Malformed));
                assert!(d.decoded().unwrap().fault);
            } else {
                d.finish(&h.session()).unwrap();
                let p = d.decoded().unwrap().prefix;
                assert_eq!(p.frames.len(), if stop { 19 } else { 21 });
                assert_eq!(p.observations.len(), if stop { 5 } else { 6 });
                assert_eq!(
                    d.usage().first().map(|v| v.0),
                    if stop { None } else { Some(20) }
                );
            }
        }
    }

    fn managed() -> Value {
        json!({"authMethod":"chatgpt","authToken":null,"requiresOpenaiAuth":true})
    }

    #[test]
    fn managed_auth() {
        let (mut h, b, _) = prepare(Mode::Golden);
        assert!(h.cancel());
        let fresh = || {
            let mut codec = Exchange::empty(Binding { ..b.codec.binding });
            codec.profile = Some(Profile::default());
            let mut boot = Bootstrap {
                stream: b.stream.clone(),
                codec,
                originals: vec![],
            };
            assert_eq!(boot.next_write(), Some(1));
            boot.codec.encode(Request::Initialize).unwrap();
            boot.codec.receive(0, 1, &b.originals[0].raw).unwrap();
            assert_eq!(boot.next_write(), None);
            boot.codec.receive(0, 2, &line_of(remote())).unwrap();
            assert_eq!(boot.next_write(), Some(2));
            boot.codec.encode(Request::Initialized).unwrap();
            assert_eq!(boot.next_write(), Some(3));
            let bytes = boot.codec.encode(Request::AuthStatus).unwrap();
            assert_eq!(
                parse(&bytes).unwrap(),
                json!({"id":8,"method":"getAuthStatus","params":{"includeToken":false,"refreshToken":false}})
            );
            boot
        };
        let line = |v: Value| format!("{}\n", json!({"id":8,"result":v})).into_bytes();
        for key in [
            "apikey",
            "personalAccessToken",
            "chatgptAuthTokens",
            "headers",
            "agentIdentity",
            "unknown",
        ] {
            let mut boot = fresh();
            let mut v = managed();
            v["authMethod"] = json!(key);
            assert_eq!(boot.codec.receive(0, 3, &line(v)), Err(Hold::Binding));
            assert_eq!(boot.next_write(), None);
        }
        let mut boot = fresh();
        let mut v = managed();
        v["authToken"] = json!(true);
        assert_eq!(boot.codec.receive(0, 3, &line(v)), Err(Hold::Binding));
        let mut boot = fresh();
        assert_eq!(
            boot.codec.receive(0, 3, &b.originals[1].raw),
            Err(Hold::Conflict)
        );
        let mut boot = fresh();
        boot.codec.receive(0, 3, &line(managed())).unwrap();
        for (n, r) in [
            (4, Request::Account),
            (5, Request::Models),
            (6, Request::Thread),
            (7, Request::Limits),
        ] {
            assert_eq!(boot.next_write(), Some(n));
            let wire = boot.codec.encode(r).unwrap();
            if r == Request::Thread {
                let q = parse(&wire).unwrap();
                assert_eq!(q["params"]["config"]["web_search"], "disabled");
                assert_eq!(q["params"]["config"]["features"]["shell_tool"], false);
            }
            while boot.codec.pending.is_some() || (r == Request::Thread && !boot.codec.thread_event)
            {
                let i = boot.codec.frames;
                // This test replays the legacy peer into an installed bootstrap.
                let installed = std::str::from_utf8(&b.originals[i - 2].raw)
                    .unwrap()
                    .replace("0.177.4", "0.178.0-alpha.5");
                let raw = installed.as_bytes();
                if i == 6 {
                    let mut started = parse(raw).unwrap();
                    started["emittedAtMs"] = json!(1);
                    assert_eq!(
                        boot.codec.receive(0, i + 1, &line_of(started)),
                        Ok(Observation::ThreadStarted)
                    );
                } else {
                    boot.codec.receive(0, i + 1, raw).unwrap();
                }
            }
        }
        assert_eq!(boot.codec.next, Some(Request::Start));
        assert_eq!(boot.codec.limits(), (1024, 1_048_576));
        assert!(boot.codec.encode(Request::Start).is_err());
    }

    #[test]
    fn unavailable_telemetry_never_supplies_eligibility() {
        let (mut h, mut b, _) = prepare(Mode::Golden);
        let mut v = parse(&b.originals[5].raw).unwrap()["result"].clone();
        for name in ["primary", "secondary", "credits"] {
            v["rateLimits"].as_object_mut().unwrap().remove(name);
        }
        v["ordinaryUsageAllowed"] = Value::Null;
        assert_eq!(b.codec.live_reply(Request::Limits, &v), Err(Hold::Binding));
        v["ordinaryUsageAllowed"] = json!(true);
        assert_eq!(b.codec.live_reply(Request::Limits, &v), Ok(Request::Start));
        let s = b.snapshot().unwrap();
        assert!(s.eligible && s.existing_credits.is_none() && s.resets_at.is_none());
        assert!(h.cancel());
    }

    #[test]
    fn accounting_units_and_caps() {
        let base = json!({"individualLimit":{"limit":"10","used":"1","remainingPercent":90,"resetsAt":90},
            "spendControlReached":null});
        let mut update = base.clone();
        update["individualLimit"]["unit"] = json!("credit");
        update["individualLimit"]["used"] = json!("2");
        update["individualLimit"]["remainingPercent"] = json!(80);
        update["spendControlReached"] = json!(false);
        assert!(accounting_snapshot(&update, Some(&base), false).is_ok());
        update["individualLimit"]["unit"] = json!("usd");
        assert!(accounting_snapshot(&update, Some(&base), true).is_err());
        assert!(accounting_snapshot(&update, Some(&update), true).is_ok());
        update["individualLimit"]["unit"] = json!("unknown");
        assert!(accounting_snapshot(&update, Some(&update), true).is_err());
        update["individualLimit"]["unit"] = json!("credit");
        update["individualLimit"]["limit"] = json!("20");
        assert!(accounting_snapshot(&update, Some(&base), true).is_err());
        for kind in [
            "rate_limit_reached",
            "workspace_member_usage_limit_reached",
            "workspace_owner_usage_limit_reached",
            "workspace_member_credits_depleted",
            "workspace_owner_credits_depleted",
        ] {
            let quota = json!({"rateLimitReachedType":kind});
            assert!(accounting_snapshot(&quota, Some(&base), false).is_err());
            assert!(accounting_snapshot(&quota, Some(&base), true).is_ok());
        }
    }

    #[test]
    fn subscription() {
        let (mut h, mut b, _) = prepare(Mode::Golden);
        let mut v = parse(&b.originals[5].raw).unwrap()["result"].clone();
        v["ordinaryUsageAllowed"] = json!(false);
        v["rateLimits"]["primary"]["usedPercent"] = json!(100);
        assert_eq!(b.codec.live_reply(Request::Limits, &v), Err(Hold::Binding));
        v["rateLimits"]["credits"] = json!({"hasCredits":true,"unlimited":false,"balance":null});
        v["rateLimits"]["primary"]["resetsAt"] = Value::Null;
        assert_eq!(b.codec.live_reply(Request::Limits, &v), Ok(Request::Start));
        let s = b.snapshot().unwrap();
        assert!(
            s.eligible
                && s.existing_credits == Some(true)
                && s.ordinary_usage_allowed == Some(false)
                && s.resets_at.is_none()
        );
        for (name, value) in [
            ("spendControlReached", json!(true)),
            ("rateLimitReachedType", json!("usageLimitReached")),
            ("planType", json!("other")),
        ] {
            let mut bad = v.clone();
            bad["rateLimits"][name] = value;
            assert_eq!(
                b.codec.live_reply(Request::Limits, &bad),
                Err(Hold::Binding)
            );
        }
        assert!(h.cancel());
    }

    // Reuse the accepted in-memory peer. No installed process or account.
    fn prepare(mode: Mode) -> (Offline, Bootstrap<'static>, rx::Source) {
        let target = Target {
            assignment: "a".into(),
            attempt: "b".into(),
            dispatch: "c".into(),
            host_generation: 3,
            generation: 8,
        };
        let mut h = Offline::launch(&target, mode).unwrap();
        let mut b = Bootstrap::new(&h.session(), "/empty").unwrap();
        assert!(b.snapshot().is_err());
        b.codec.profile.as_mut().unwrap().legacy_peer = true;
        for n in 1..=6 {
            if n == 3 {
                // Exercise the same predicate without changing legacy wire positions.
                b.codec.next = Some(b.codec.live_reply(Request::AuthStatus, &managed()).unwrap());
            }
            b.read(&h.session()).unwrap();
            assert_eq!(b.next_write(), Some(n));
            assert!(!b.setup(&mut h.session()).unwrap());
        }
        assert!(b.setup(&mut h.session()).unwrap());
        let src = fixture_source(&h, &b, target);
        (h, b, src)
    }

    pub(crate) fn fixture_source(h: &Offline, b: &Bootstrap<'_>, target: Target) -> rx::Source {
        let generation = target.generation;
        let snapshot = b.snapshot().unwrap();
        assert_eq!((snapshot.plan, snapshot.thread), ("plus", "T"));
        assert!(snapshot.eligible && snapshot.ordinary_usage_allowed == Some(true));
        rx::Source {
            origin: Origin {
                engine: "e".into(),
                history: "h".into(),
                scope: "scope".into(),
                actor: "owner".into(),
            },
            peer: "offline".into(),
            target,
            incarnation: h.stream().incarnation,
            principal: snapshot.principal.into(),
            message: Message {
                intent: "i".into(),
                approval: "p".into(),
                source: "draft".into(),
                revision: "r".into(),
                body: b.codec.approved_text().into(),
                route: Route {
                    recipient: "Codex".into(),
                    account: snapshot.account.into(),
                    payer: "managed-chatgpt".into(),
                    destination: "direct".into(),
                    connection: h.stream().target.to_string(),
                    generation,
                    model: snapshot.model.into(),
                    context: "body".into(),
                    epoch: 1,
                    expires: 100,
                    input_limit: if cfg!(d22_attended) {
                        4096
                    } else {
                        b.codec.approved_text().len()
                    },
                    final_only: false,
                },
            },
        }
    }

    fn release(h: &mut Offline, d: &mut Driver) {
        let wire = d.start(&h.session()).unwrap();
        let outcome = h.write_once(7, &wire);
        d.confirm(&h.session(), &wire, outcome).unwrap();
        d.read(&h.session()).unwrap();
    }

    #[test]
    fn bootstrap() {
        let (mut h, b, src) = prepare(Mode::Golden);
        assert_eq!(h.writes().len(), 6);
        let mut d = b.attach(&src, &h.session()).unwrap();
        release(&mut h, &mut d);
        assert_eq!(h.writes().len(), 7);
        assert!(d.done() && d.decoded().unwrap().finished.is_none());
        assert!(h.close());
        d.finish(&h.session()).unwrap();
        d.assert_trace(&h.session(), &[8, 8, 13, 14, 15, 16]);
    }

    #[test]
    fn admission() {
        // Private display metadata can vary. Neither type nor quota confers a spend fence.
        let (mut h, mut b, _) = prepare(Mode::Golden);
        let mut v = parse(&b.originals[1].raw).unwrap()["result"].clone();
        v["account"]["email"] = json!("fiction@example.invalid");
        v["account"]["workspaceName"] = json!("Offline");
        assert_eq!(
            b.codec.live_reply(Request::Account, &v),
            Ok(Request::Models)
        );
        v["account"]["type"] = json!("apiKey");
        assert_eq!(b.codec.live_reply(Request::Account, &v), Err(Hold::Binding));
        let mut bad = parse(&b.originals[5].raw).unwrap()["result"].clone();
        bad["ordinaryUsageAllowed"] = Value::Null;
        assert_eq!(
            b.codec.live_reply(Request::Limits, &bad),
            Err(Hold::Binding)
        );
        let mut catalog = parse(&b.originals[2].raw).unwrap()["result"].clone();
        let row = catalog["data"][0].clone();
        catalog["data"].as_array_mut().unwrap().push(row);
        b.codec.profile.as_mut().unwrap().model.clear();
        assert_eq!(
            b.codec.live_reply(Request::Models, &catalog),
            Err(Hold::Binding)
        );
        assert!(h.cancel());
        for case in 0..7 {
            let (mut h, mut b, mut src) = prepare(Mode::Golden);
            match case {
                0 => src.message.route.connection.push('!'),
                1 => src.principal.push('!'),
                2 => src.message.route.account.push('!'),
                3 if cfg!(d22_attended) => src.message.body.clear(),
                3 => src.message.body.push(' '),
                4 => src.incarnation[0] ^= 1,
                5 => b.codec.profile.as_mut().unwrap().ordinary = Some(false),
                _ => src.message.route.payer = "included".into(),
            }
            assert!(b.attach(&src, &h.session()).is_err());
            assert_eq!(h.writes().len(), 6);
            assert!(h.cancel());
        }
    }

    #[test]
    fn correlation() {
        // Vary the opaque identifiers, metadata and embedded full terminal.
        let (mut h, b, src) = prepare(Mode::Golden);
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let outcome = h.write_once(7, &wire);
        d.confirm(&h.session(), &wire, outcome).unwrap();
        let mut messages: Vec<Value> = h
            .originals()
            .iter()
            .skip(6)
            .map(|f| {
                let raw = std::str::from_utf8(&f.bytes)
                    .unwrap()
                    .replace("\"U\"", "\"01900000-0000-7000-8000-000000000001\"")
                    .replace("\"x\"", "\"opaque-input\"")
                    .replace("\"y\"", "\"opaque-output\"");
                parse(raw.as_bytes()).unwrap()
            })
            .collect();
        messages[3]["params"]["item"]["startedAtMs"] = json!(2000);
        let items = json!([messages[4]["params"]["item"], messages[8]["params"]["item"]]);
        messages[9]["params"]["turn"]["items"] = items;
        messages[9]["params"]["turn"]["itemsView"] = json!("full");
        for v in messages {
            let mut line = serde_json::to_vec(&v).unwrap();
            line.push(10);
            let n = d.codec.frames + 1;
            let obs = d.codec.receive(8, n, &line).unwrap();
            d.record(n, obs).unwrap();
        }
        assert_eq!(d.prefix.ids.input_item, "opaque-input");
        assert_eq!(d.prefix.ids.answer_item, "opaque-output");
        assert_eq!(d.codec.finish().unwrap(), Some("Path Path "));
        assert!(h.close());

        let (mut h, b, src) = prepare(Mode::Interrupted);
        let mut d = b.attach(&src, &h.session()).unwrap();
        release(&mut h, &mut d);
        h.request_stop();
        d.interrupt(&mut h.session(), "original").unwrap();
        d.read(&h.session()).unwrap();
        assert!(h.close());
        d.finish(&h.session()).unwrap();
        d.assert_trace(&h.session(), &[7, 8, 12, 13, 14]);
        assert!(d.usage().is_empty());
    }

    #[test]
    fn terminal() {
        let (mut h, b, src) = prepare(Mode::Raced);
        let mut d = b.attach(&src, &h.session()).unwrap();
        release(&mut h, &mut d);
        h.request_stop();
        d.interrupt(&mut h.session(), "original").unwrap();
        d.read(&h.session()).unwrap();
        assert!(h.close());
        d.finish(&h.session()).unwrap();
        d.assert_trace(&h.session(), &[7, 8, 12, 15, 13, 14]);

        let (mut h, b, src) = prepare(Mode::Trailing);
        let mut d = b.attach(&src, &h.session()).unwrap();
        let wire = d.start(&h.session()).unwrap();
        let outcome = h.write_once(7, &wire);
        d.confirm(&h.session(), &wire, outcome).unwrap();
        assert!(h.close());
        assert!(d.finish(&h.session()).is_err());
        assert!(d.decoded().unwrap().fault);
    }
}
