//! One Codex 0.177.4 JSONL exchange. The installed profile is separately gated.
//! Private disabled execution-host adapter. No operation here grants authority.
#![allow(dead_code)]

#[cfg(any(s6_live, d22_desktop))]
#[path = "codex_text/live.rs"]
mod live;
#[cfg(any(s6_live, d22_desktop))]
#[allow(unused_imports)]
pub(crate) use live::{failure, report};
#[cfg(all(s6_live, test))]
pub(crate) fn test_source(h: &super::channel::Offline, b: &Bootstrap) -> rx::Source {
    live::tests::fixture_source(
        h,
        b,
        marlotte_engine::api::interaction::Target {
            assignment: "fixture".into(),
            attempt: "attempt".into(),
            dispatch: "dispatch".into(),
            generation: 1,
            host_generation: 3,
        },
    )
}
#[cfg(any(s6_live, d22_desktop))]
#[allow(unused_imports)]
pub(super) use live::{Bootstrap, Snapshot};

use serde::de::{self, Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};
use serde_json::{json, Value};
use std::fmt;

const MAX_WIRE: usize = 65_536;
const MAX_FRAMES: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Hold {
    Limit,
    Framing,
    Malformed,
    Shape,
    Binding,
    Order,
    Gap,
    Generation,
    Conflict,
    Incomplete,
    Provider,
    Retry,
    Tool,
    Reroute,
    Changed,
    Unexpected,
}
type Result<T> = std::result::Result<T, Hold>;

#[cfg_attr(s67_presend, track_caller)]
fn require(ok: bool, why: Hold) -> Result<()> {
    if ok {
        Ok(())
    } else {
        #[cfg(s67_presend)]
        if why != Hold::Incomplete {
            let site = std::panic::Location::caller();
            eprintln!(
                "s67 check {} {}",
                u8::from(site.file().ends_with("live.rs")),
                site.line()
            );
        }
        Err(why)
    }
}

// serde_json::Value by itself silently keeps the last occurrence of a key.
// Check decoded names (including escaped aliases) at every depth. Keep the
// parser's recursion limit and a smaller profile-specific nesting bound.
struct Unique(usize);
impl<'de> de::DeserializeSeed<'de> for Unique {
    type Value = Value;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> std::result::Result<Value, D::Error> {
        if self.0 > 16 {
            return Err(de::Error::custom("depth"));
        }
        d.deserialize_any(self)
    }
}
impl<'de> Visitor<'de> for Unique {
    type Value = Value;
    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("bounded JSON")
    }

    fn visit_bool<E>(self, v: bool) -> std::result::Result<Value, E> {
        Ok(v.into())
    }

    fn visit_unit<E>(self) -> std::result::Result<Value, E> {
        Ok(Value::Null)
    }

    fn visit_u64<E>(self, v: u64) -> std::result::Result<Value, E> {
        Ok(v.into())
    }

    fn visit_i64<E>(self, v: i64) -> std::result::Result<Value, E> {
        Ok(v.into())
    }

    fn visit_str<E>(self, v: &str) -> std::result::Result<Value, E> {
        Ok(v.into())
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> std::result::Result<Value, A::Error> {
        let mut items = Vec::new();
        while let Some(v) = seq.next_element_seed(Unique(self.0 + 1))? {
            items.push(v);
        }
        Ok(Value::Array(items))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> std::result::Result<Value, A::Error> {
        let mut fields = serde_json::Map::new();
        while let Some(key) = map.next_key::<String>()? {
            if fields.contains_key(&key) {
                return Err(de::Error::custom("duplicate"));
            }
            fields.insert(key, map.next_value_seed(Unique(self.0 + 1))?);
        }
        Ok(Value::Object(fields))
    }
}

fn parse(line: &[u8]) -> Result<Value> {
    use de::DeserializeSeed;
    let body = line.strip_suffix(b"\n").ok_or(Hold::Framing)?;
    require(
        !body.contains(&b'\n') && !body.contains(&b'\r'),
        Hold::Framing,
    )?;
    // Reject invalid UTF-8 even if a future parser tolerates it.
    let mut d =
        serde_json::Deserializer::from_str(std::str::from_utf8(body).map_err(|_| Hold::Malformed)?);
    let value = Unique(0).deserialize(&mut d).map_err(|_| Hold::Malformed)?;
    d.end().map_err(|_| Hold::Malformed)?;
    Ok(value)
}

#[cfg_attr(s67_presend, track_caller)]
fn fields(v: &Value, names: &[&str]) -> Result<()> {
    let map = v.as_object().ok_or(Hold::Shape)?;
    require(
        map.len() == names.len() && names.iter().all(|k| map.contains_key(*k)),
        Hold::Shape,
    )
}
fn string(v: &Value) -> Result<&str> {
    v.as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or(Hold::Shape)
}
fn number(v: &Value) -> Result<u64> {
    v.as_u64().ok_or(Hold::Shape)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Request {
    Initialize,
    Initialized,
    #[cfg(any(s6_live, d22_desktop))]
    AuthStatus,
    Account,
    Models,
    Thread,
    Limits,
    Start,
    Interrupt,
}

#[derive(Debug, PartialEq, Eq)]
enum Observation {
    Reply(Request),
    ReplyWithStart,
    #[cfg(any(s6_live, d22_desktop))]
    Metadata,
    ThreadStarted,
    PendingStart,
    Started,
    Active,
    Idle,
    UserStarted,
    UserCompleted,
    AnswerStarted,
    Delta(String),
    Answer(String),
    Usage(Usage),
    Completed,
    Failed,
    Interrupted,
}

#[derive(serde::Deserialize, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct Counts {
    pub(super) total_tokens: u64,
    pub(super) input_tokens: u64,
    pub(super) cached_input_tokens: u64,
    pub(super) cache_write_input_tokens: u64,
    pub(super) output_tokens: u64,
    pub(super) reasoning_output_tokens: u64,
}
#[derive(serde::Deserialize, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct Usage {
    pub(super) total: Counts,
    pub(super) last: Counts,
    pub(super) model_context_window: Option<u64>,
}

// Fixed expectations for the offline profile, never an authenticated identity.
struct Binding<'a> {
    generation: u64,
    user: &'a str,
    account: &'a str,
    model: &'a str,
    cwd: &'a str,
    question: &'a str,
    cap: usize,
    ready: bool,
}

#[derive(Default)]
enum Items {
    #[default]
    Empty,
    User(String),
    Seen(String),
    Writing {
        id: String,
        text: String,
    },
    Final(String),
}
#[derive(Clone, Copy, PartialEq, Eq)]
enum Terminal {
    Complete,
    Interrupted,
    Failed,
}

struct Exchange<'a> {
    #[cfg(any(s6_live, d22_desktop))]
    profile: Option<live::Profile>,
    binding: Binding<'a>,
    next: Option<Request>,
    pending: Option<(u64, Request)>,
    thread: Option<Value>,
    thread_event: bool,
    turn: Option<Value>,
    start_event: bool,
    items: Items,
    stop_requested: bool,
    stop_ack: bool,
    terminal: Option<Terminal>,
    last_item_ms: u64,
    frames: usize,
    bytes: usize,
    hold: Option<Hold>,
    closed: bool,
}

impl<'a> Exchange<'a> {
    fn new(binding: Binding<'a>) -> Result<Self> {
        require(
            binding.ready
                && binding.cwd.starts_with('/')
                && [binding.user, binding.account, binding.model, binding.cwd]
                    .iter()
                    .all(|s| !s.trim().is_empty() && s.len() <= 256),
            Hold::Binding,
        )?;
        require(
            binding.question.len() <= binding.cap.min(4096) && !binding.question.trim().is_empty(),
            Hold::Limit,
        )?;
        Ok(Self::empty(binding))
    }

    fn empty(binding: Binding<'a>) -> Self {
        Self {
            #[cfg(any(s6_live, d22_desktop))]
            profile: None,
            binding,
            next: Some(Request::Initialize),
            pending: None,
            thread: None,
            thread_event: false,
            turn: None,
            start_event: false,
            items: Items::Empty,
            stop_requested: false,
            stop_ack: false,
            terminal: None,
            last_item_ms: 0,
            frames: 0,
            bytes: 0,
            hold: None,
            closed: false,
        }
    }

    fn limits(&self) -> (usize, usize) {
        #[cfg(any(s6_live, d22_desktop))]
        if self.profile.is_some() {
            return (1024, 1_048_576);
        }
        (MAX_FRAMES, MAX_WIRE)
    }

    // A failure invalidates the entire candidate, including an earlier terminal.
    fn guard<T>(&mut self, f: impl FnOnce(&mut Self) -> Result<T>) -> Result<T> {
        if let Some(h) = self.hold {
            return Err(h);
        }
        let result = if self.closed {
            Err(Hold::Order)
        } else {
            f(self)
        };
        if let Err(h) = &result {
            self.hold = Some(*h);
        }
        result
    }

    fn thread_id(&self) -> Result<&str> {
        string(&self.thread.as_ref().ok_or(Hold::Order)?["id"])
    }

    fn turn_id(&self) -> Result<&str> {
        string(&self.turn.as_ref().ok_or(Hold::Order)?["id"])
    }

    fn input(&self) -> Value {
        json!([{"type":"text","text":self.binding.question,"text_elements":[]}])
    }

    fn encode(&mut self, request: Request) -> Result<Vec<u8>> {
        let result = self.guard(|s| s.request(request));
        #[cfg(any(s6_live, d22_desktop))]
        if self.installed() {
            if let Err(h) = &result {
                live::failed(*h, self.operation(), 7, 0, None);
            }
        }
        result
    }

    fn request(&mut self, r: Request) -> Result<Vec<u8>> {
        use Request::*;
        require(
            self.pending.is_none() && self.next == Some(r) && self.terminal.is_none(),
            Hold::Order,
        )?;
        #[cfg(any(s6_live, d22_desktop))]
        if r == Initialized {
            require(!self.gated(), Hold::Order)?;
        }
        let b = &self.binding;
        let model = b.model;
        #[cfg(any(s6_live, d22_desktop))]
        let model = self.profile.as_ref().map_or(model, |p| p.model.as_str());
        let model_limit = 8;
        #[cfg(any(s6_live, d22_desktop))]
        let model_limit = if self.installed() {
            live::MODEL_PAGE
        } else {
            model_limit
        };
        let (id, method, params) = match r {
            Initialize => (
                1,
                "initialize",
                json!({"clientInfo":{"name":"marlotte","title":null,"version":"0.0.0"},"capabilities":null}),
            ),
            Initialized => (0, "initialized", json!({})),
            #[cfg(any(s6_live, d22_desktop))]
            AuthStatus => (
                8,
                "getAuthStatus",
                json!({"includeToken":false,"refreshToken":false}),
            ),
            Account => (2, "account/read", json!({"refreshToken":false})),
            Models => (
                3,
                "model/list",
                json!({"modelProvider":"openai","includeHidden":false,"limit":model_limit}),
            ),
            Thread => (
                4,
                "thread/start",
                json!({"model":model,"modelProvider":"openai","cwd":b.cwd,
                "approvalPolicy":"never","sandbox":"read-only","ephemeral":true}),
            ),
            Limits => (
                5,
                "account/rateLimits/read",
                json!({"threadId":self.thread_id()?,"excludeResetCreditDetails":true}),
            ),
            Start => {
                require(self.thread_event && b.ready, Hold::Order)?;
                (
                    6,
                    "turn/start",
                    json!({"threadId":self.thread_id()?,"input":self.input()}),
                )
            }
            Interrupt => (
                7,
                "turn/interrupt",
                json!({"threadId":self.thread_id()?,"turnId":self.turn_id()?}),
            ),
        };
        #[cfg(any(s6_live, d22_desktop))]
        let params = if r == Thread && self.profile.as_ref().is_some_and(|p| p.auth_slot() == 1) {
            // Ephemeral thread overrides only. No user config or instruction edits.
            let mut narrow = params;
            narrow["approvalsReviewer"] = json!("user");
            narrow["config"] = json!({
                "web_search":"disabled",
                "features":{"shell_tool":false,"unified_exec":false,"multi_agent":false,
                "multi_agent_v2":false,"js_repl":false,"code_mode":false,"hooks":false,
                "enable_mcp_apps":false},
                "memories":{"generate_memories":false,"use_memories":false}
            });
            #[cfg(any(d3_native, d3_probe))]
            crate::channel::development::scope(&mut narrow);
            narrow
        } else {
            params
        };
        #[cfg(any(d3_native, d3_probe))]
        let params = if r == Initialize {
            let mut init = params;
            init["capabilities"] = json!({"experimentalApi":true});
            init
        } else {
            params
        };
        let value = if id == 0 {
            json!({"method":method,"params":params})
        } else {
            json!({"id":id,"method":method,"params":params})
        };
        let mut line = serde_json::to_vec(&value).map_err(|_| Hold::Malformed)?;
        line.push(b'\n');
        #[cfg(any(s6_live, d22_desktop))]
        if self.profile.is_some() {
            // Only the desktop permits an editable body (4096 bytes plus JSON escaping).
            let limit = if cfg!(any(d22_desktop, d22_attended)) && r == Start {
                26000
            } else if cfg!(d3_probe) && r == Thread {
                2048
            } else if cfg!(d3_native) && r == Thread {
                1024
            } else {
                512
            };
            require(line.len() <= limit, Hold::Limit)?;
        }
        self.next = (r == Initialized).then_some(Account);
        #[cfg(any(s6_live, d22_desktop))]
        if r == Initialized && self.profile.is_some() {
            self.next = Some(AuthStatus);
        }
        if id != 0 {
            self.pending = Some((id, r));
        }
        if r == Interrupt {
            self.stop_requested = true;
        }
        Ok(line)
    }

    fn receive(&mut self, generation: u64, sequence: usize, line: &[u8]) -> Result<Observation> {
        let result = self.guard(|s| {
            require(generation == s.binding.generation, Hold::Generation)?;
            let n = s.frames.checked_add(1).ok_or(Hold::Limit)?;
            let bytes = s.bytes.checked_add(line.len()).ok_or(Hold::Limit)?;
            let (frames, wire) = s.limits();
            require(n <= frames && bytes <= wire, Hold::Limit)?;
            require(
                sequence == n,
                if sequence < n {
                    Hold::Conflict
                } else {
                    Hold::Gap
                },
            )?;
            s.frames = n;
            s.bytes = bytes;
            let frame = parse(line)?;
            #[cfg(any(s6_live, d22_desktop))]
            let op = s.operation();
            let decoded = s.dispatch(&frame);
            #[cfg(any(s6_live, d22_desktop))]
            if s.installed() {
                live::observed(op, n, &frame, &decoded);
            }
            decoded
        });
        #[cfg(any(s6_live, d22_desktop))]
        if self.installed() {
            if let Err(h) = &result {
                let stage = if matches!(h, Hold::Framing | Hold::Malformed) {
                    2
                } else {
                    1
                };
                live::failed(*h, self.operation(), stage, sequence, None);
            }
        }
        result
    }

    fn dispatch(&mut self, frame: &Value) -> Result<Observation> {
        if frame.get("method").is_some() {
            let name = string(&frame["method"])?;
            if frame.get("id").is_some() {
                return Err(
                    if name.ends_with("/requestApproval") || name == "item/tool/call" {
                        Hold::Tool
                    } else {
                        Hold::Unexpected
                    },
                );
            }
            #[cfg(any(s6_live, d22_desktop))]
            if self.installed() {
                return self.notice(name, frame);
            }
            fields(frame, &["method", "params"])?;
            self.event(name, &frame["params"])
        } else {
            self.reply(frame)
        }
    }

    fn reply(&mut self, v: &Value) -> Result<Observation> {
        use Request::*;
        let (id, r) = self.pending.ok_or(Hold::Order)?;
        require(number(&v["id"])? == id, Hold::Conflict)?;
        if let Some(err) = v.get("error") {
            fields(v, &["id", "error"])?;
            if err.get("data").is_some() {
                fields(err, &["code", "message", "data"])?;
            } else {
                fields(err, &["code", "message"])?;
            }
            require(
                err["code"].is_i64() && err["message"].is_string(),
                Hold::Shape,
            )?;
            return Err(Hold::Provider);
        }
        fields(v, &["id", "result"])?;
        let result = &v["result"];
        #[cfg(any(s6_live, d22_desktop))]
        if self.profile.is_some() && matches!(r, AuthStatus | Account | Models | Thread | Limits) {
            self.next = Some(self.live_reply(r, result)?);
            self.pending = None;
            return Ok(Observation::Reply(r));
        }
        self.next = match r {
            Initialize => {
                let keys = ["userAgent", "codexHome", "platformFamily", "platformOs"];
                fields(result, &keys)?;
                for k in keys {
                    string(&result[k])?;
                }
                require(
                    result["codexHome"]
                        .as_str()
                        .is_some_and(|s| s.starts_with('/')),
                    Hold::Binding,
                )?;
                Some(Initialized)
            }
            Account => {
                require(
                    *result
                        == json!({"account":{"type":"chatgpt","email":null,"planType":"plus","workspaceName":null},
                    "userId":self.binding.user,"requiresOpenaiAuth":true}),
                    Hold::Binding,
                )?;
                Some(Models)
            }
            Models => {
                self.check_model(result)?;
                Some(Thread)
            }
            Thread => {
                self.bind_thread(&result["thread"])?;
                let b = &self.binding;
                require(
                    *result
                        == json!({"thread":result["thread"],"model":b.model,"modelProvider":"openai",
                    "serviceTier":null,"disabledPluginIds":[],"cwd":b.cwd,"instructionSources":[],
                    "approvalPolicy":"never","approvalsReviewer":"user","sandbox":{"type":"readOnly","networkAccess":false},
                    "reasoningEffort":"medium"}),
                    Hold::Binding,
                )?;
                Some(Limits)
            }
            Limits => {
                self.check_limits(result)?;
                Some(Start)
            }
            Start => {
                fields(result, &["turn"])?;
                self.bind_turn(&result["turn"])?;
                Some(Interrupt)
            }
            Interrupt => {
                fields(result, &[])?;
                self.stop_ack = true;
                None
            }
            #[cfg(any(s6_live, d22_desktop))]
            AuthStatus => return Err(Hold::Order),
            Initialized => return Err(Hold::Order),
        };
        self.pending = None;
        Ok(if r == Start && self.start_event {
            Observation::ReplyWithStart
        } else {
            Observation::Reply(r)
        })
    }

    // Narrow snapshots, not defaults for other builds or provider policy.
    fn check_model(&self, v: &Value) -> Result<()> {
        let m = self.binding.model;
        let row = &v["data"][0];
        string(&row["displayName"])?;
        require(row["description"].is_string(), Hold::Shape)?;
        require(
            *v == json!({"data":[{"id":m,"model":m,"upgrade":null,"upgradeInfo":null,"availabilityNux":null,
            "displayName":row["displayName"],"description":row["description"],"modelSpecialty":null,"hidden":false,
            "supportedReasoningEfforts":[],"defaultReasoningEffort":"medium","inputModalities":["text"],
            "supportsPersonality":false,"multiAgentVersion":null,"additionalSpeedTiers":[],"serviceTiers":[],
            "defaultServiceTier":null,"availableAccessPrograms":null,"isDefault":true}],"nextCursor":null}),
            Hold::Binding,
        )
    }

    fn check_limits(&self, v: &Value) -> Result<()> {
        let window = &v["rateLimits"]["primary"];
        require(
            number(&window["usedPercent"])? < 100 && number(&window["windowDurationMins"])? > 0,
            Hold::Binding,
        )?;
        number(&window["resetsAt"])?;
        fields(window, &["usedPercent", "windowDurationMins", "resetsAt"])?;
        require(
            *v == json!({"ordinaryUsageAllowed":true,"accountId":self.binding.account,
            "rateLimitsByLimitId":null,"rateLimitResetCredits":null,"rateLimitUpsell":null,
            "rateLimits":{"limitId":"codex","limitName":null,"normalModelSlug":null,"primary":window,
             "secondary":null,"credits":null,"individualLimit":null,"spendControlReached":false,
             "planType":"plus","rateLimitReachedType":null}}),
            Hold::Binding,
        )
    }

    fn bind_thread(&mut self, t: &Value) -> Result<()> {
        let b = &self.binding;
        let id = string(&t["id"])?;
        let session = string(&t["sessionId"])?;
        require(id.len() <= 128 && session.len() <= 128, Hold::Limit)?;
        #[cfg(any(s6_live, d22_desktop))]
        if let Some(profile) = &self.profile {
            return profile.thread(t, self.binding.cwd, &mut self.thread);
        }
        let created = number(&t["createdAt"])?;
        // historyMode and source are pinned fixture labels only.
        require(
            *t == json!({"id":id,"sessionId":session,"forkedFromId":null,"parentThreadId":null,
            "preview":"","ephemeral":true,"section":null,"sectionEnteredAt":null,"projectId":null,
            "historyMode":"full","modelProvider":"openai","model":b.model,"reasoningEffort":"medium",
            "createdAt":created,"updatedAt":created,"recencyAt":null,"status":{"type":"idle"},
            "path":null,"cwd":b.cwd,"cliVersion":"0.177.4","originator":"marlotte","source":"appServer",
            "threadSource":null,"agentNickname":null,"agentRole":null,"gitInfo":null,"name":null,"turns":[]}),
            Hold::Binding,
        )?;
        if let Some(old) = &self.thread {
            require(old == t, Hold::Conflict)?;
        } else {
            self.thread = Some(t.clone());
        }
        Ok(())
    }

    fn bind_turn(&mut self, t: &Value) -> Result<()> {
        let id = string(&t["id"])?;
        require(id.len() <= 128, Hold::Limit)?;
        #[cfg(any(s6_live, d22_desktop))]
        if self.profile.is_some() {
            return live::turn(t, &mut self.turn);
        }
        let start = number(&t["startedAt"])?;
        require(
            *t == json!({"id":id,"clientTurnId":null,"rootTurnId":id,"items":[],"itemsView":"full",
            "status":"inProgress","error":null,"startedAt":start,"completedAt":null,"durationMs":null}),
            Hold::Binding,
        )?;
        if let Some(old) = &self.turn {
            require(t == old, Hold::Conflict)?;
        } else {
            self.turn = Some(t.clone());
        }
        Ok(())
    }

    fn waiting(&self, r: Request) -> bool {
        self.pending.is_some_and(|(_, p)| p == r)
    }

    fn event(&mut self, name: &str, p: &Value) -> Result<Observation> {
        use Observation::*;
        #[cfg(any(s6_live, d22_desktop))]
        if let Some(profile) = &self.profile {
            #[cfg(d3_native)]
            if matches!(
                name,
                "item/commandExecution/outputDelta"
                    | "item/fileChange/outputDelta"
                    | "turn/diff/updated"
            ) {
                require(
                    self.terminal.is_none() && self.start_event && !self.waiting(Request::Start),
                    Hold::Order,
                )?;
                require(
                    string(&p["threadId"])? == self.thread_id()?
                        && string(&p["turnId"])? == self.turn_id()?,
                    Hold::Conflict,
                )?;
                if name == "turn/diff/updated" {
                    fields(p, &["threadId", "turnId", "diff"])?;
                    require(
                        p["diff"].as_str().is_some_and(|v| v.len() <= 65536),
                        Hold::Limit,
                    )?;
                } else {
                    fields(p, &["threadId", "turnId", "itemId", "delta"])?;
                    let kind = if name == "item/commandExecution/outputDelta" {
                        "commandExecution"
                    } else {
                        "fileChange"
                    };
                    require(
                        profile.development.output(kind, string(&p["itemId"])?),
                        Hold::Conflict,
                    )?;
                    require(
                        p["delta"].as_str().is_some_and(|v| v.len() <= 65536),
                        Hold::Limit,
                    )?;
                }
                return Ok(Metadata);
            }
            if matches!(
                name,
                "item/reasoning/summaryTextDelta"
                    | "item/reasoning/summaryPartAdded"
                    | "item/reasoning/textDelta"
            ) {
                require(
                    self.terminal.is_none() && self.start_event && !self.waiting(Request::Start),
                    Hold::Order,
                )?;
                require(
                    string(&p["threadId"])? == self.thread_id()?
                        && string(&p["turnId"])? == self.turn_id()?,
                    Hold::Conflict,
                )?;
                profile.reasoning_notice(name, p)?;
                return Ok(Metadata);
            }
        }
        #[cfg(any(s6_live, d22_desktop))]
        if self.profile.is_some() && self.live_notice(name, p)? {
            return Ok(Metadata);
        }
        match name {
            "account/updated" => {
                fields(p, &["authMode", "planType", "reason"])?;
                for k in ["authMode", "planType", "reason"] {
                    require(p[k].is_null() || p[k].is_string(), Hold::Shape)?;
                }
                return Err(Hold::Changed);
            }
            "account/rateLimits/updated" => {
                fields(p, &["rateLimits"])?;
                require(p["rateLimits"].is_object(), Hold::Shape)?;
                return Err(Hold::Changed);
            }
            "thread/started" => {
                require(
                    !self.thread_event && (self.waiting(Request::Thread) || self.thread.is_some()),
                    Hold::Order,
                )?;
                fields(p, &["thread"])?;
                self.bind_thread(&p["thread"])?;
                self.thread_event = true;
                return Ok(ThreadStarted);
            }
            "thread/status/changed"
            | "turn/started"
            | "turn/completed"
            | "item/started"
            | "item/completed"
            | "item/agentMessage/delta"
            | "error"
            | "thread/tokenUsage/updated"
            | "model/rerouted"
            | "modelProvider/authRecoveryStarted"
            | "modelProvider/authRecoveryCompleted" => {}
            _ => return Err(Hold::Unexpected),
        }
        require(string(&p["threadId"])? == self.thread_id()?, Hold::Conflict)?;
        if name == "thread/status/changed" {
            fields(p, &["threadId", "status"])?;
            let status = &p["status"];
            if *status == json!({"type":"idle"}) {
                return Ok(Idle);
            }
            if *status == json!({"type":"systemError"}) {
                return Err(Hold::Provider);
            }
            require(
                *status == json!({"type":"active","activeFlags":[]}),
                Hold::Unexpected,
            )?;
            require(
                self.terminal.is_none() && (self.waiting(Request::Start) || self.turn.is_some()),
                Hold::Order,
            )?;
            return Ok(Active);
        }
        if name == "turn/started" {
            fields(p, &["threadId", "turn"])?;
            require(
                !self.start_event && (self.waiting(Request::Start) || self.turn.is_some()),
                Hold::Order,
            )?;
            self.bind_turn(&p["turn"])?;
            self.start_event = true;
            return Ok(if self.waiting(Request::Start) {
                PendingStart
            } else {
                Started
            });
        }
        if name == "turn/completed" {
            fields(p, &["threadId", "turn"])?;
            require(self.terminal.is_none(), Hold::Conflict)?;
            require(
                self.start_event && !self.waiting(Request::Start),
                Hold::Order,
            )?;
            return self.complete(&p["turn"]);
        }
        require(string(&p["turnId"])? == self.turn_id()?, Hold::Conflict)?;
        match name {
            "model/rerouted" => {
                fields(p, &["threadId", "turnId", "fromModel", "toModel", "reason"])?;
                for k in ["fromModel", "toModel", "reason"] {
                    string(&p[k])?;
                }
                return Err(Hold::Reroute);
            }
            "modelProvider/authRecoveryStarted" | "modelProvider/authRecoveryCompleted" => {
                fields(p, &["threadId", "turnId", "provider", "message"])?;
                string(&p["provider"])?;
                require(p["message"].is_string(), Hold::Shape)?;
                return Err(Hold::Retry);
            }
            "error" => {
                fields(p, &["threadId", "turnId", "error", "willRetry"])?;
                check_error(&p["error"])?;
                return match p["willRetry"].as_bool() {
                    Some(true) => Err(Hold::Retry),
                    Some(false) => Err(Hold::Provider),
                    None => Err(Hold::Shape),
                };
            }
            "thread/tokenUsage/updated" => {
                fields(p, &["threadId", "turnId", "tokenUsage"])?;
                let u = &p["tokenUsage"];
                fields(u, &["total", "last", "modelContextWindow"])?;
                // Serde also accepts positional sequences for derived structs.
                require(u["total"].is_object() && u["last"].is_object(), Hold::Shape)?;
                return Ok(Usage(Deserialize::deserialize(u).map_err(|_| Hold::Shape)?));
            }
            _ => {}
        }
        require(
            self.start_event && !self.waiting(Request::Start) && self.terminal.is_none(),
            Hold::Order,
        )?;
        match name {
            "item/started" | "item/completed" => self.item(p, name == "item/started"),
            "item/agentMessage/delta" => {
                fields(p, &["threadId", "turnId", "itemId", "delta"])?;
                #[cfg(d3_native)]
                if let Some((key, stream)) =
                    self.profile.as_mut().and_then(|v| v.commentary.as_mut())
                {
                    require(p["itemId"] == key.as_str(), Hold::Conflict)?;
                    let delta = p["delta"].as_str().ok_or(Hold::Shape)?;
                    require(stream.len() + delta.len() <= MAX_WIRE, Hold::Limit)?;
                    stream.push_str(delta);
                    return Ok(Metadata);
                }
                let Items::Writing { id, text } = &mut self.items else {
                    return Err(Hold::Order);
                };
                require(string(&p["itemId"])? == id.as_str(), Hold::Conflict)?;
                let delta = p["delta"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .ok_or(Hold::Shape)?;
                require(
                    text.len()
                        .checked_add(delta.len())
                        .is_some_and(|n| n <= MAX_WIRE),
                    Hold::Limit,
                )?;
                text.push_str(delta);
                Ok(Delta(delta.into()))
            }
            _ => Err(Hold::Unexpected),
        }
    }

    fn item(&mut self, p: &Value, opening: bool) -> Result<Observation> {
        let mut names = vec!["threadId", "turnId", "item"];
        let clock = if opening {
            "startedAtMs"
        } else {
            "completedAtMs"
        };
        names.push(clock);
        let ms = number(&p[clock])?;
        let start = &self.turn.as_ref().ok_or(Hold::Order)?["startedAt"];
        require(
            ms >= self.last_item_ms && (start.is_null() || ms / 1000 >= number(start)?),
            Hold::Conflict,
        )?;
        self.last_item_ms = ms;
        if !opening {
            if let Some(n) = p.get("contentTokenCount") {
                names.push("contentTokenCount");
                if !n.is_null() {
                    number(n)?;
                }
            }
        }
        fields(p, &names)?;
        let item = &p["item"];
        #[cfg(any(s6_live, d22_desktop))]
        let checked;
        #[cfg(any(s6_live, d22_desktop))]
        let item = if let Some(profile) = self.profile.as_mut() {
            checked = profile.item(item, opening, ms, &self.items)?;
            #[cfg(d3_native)]
            if profile
                .development
                .item(
                    &checked,
                    opening,
                    matches!(self.items, Items::Seen(_)),
                    self.binding.cwd,
                )
                .map_err(|_| Hold::Unexpected)?
            {
                return Ok(Observation::Metadata);
            }
            if checked["type"] == "reasoning" {
                return Ok(Observation::Metadata);
            }
            &checked
        } else {
            item
        };
        let id = string(&item["id"])?;
        match string(&item["type"])? {
            "userMessage" => {
                require(
                    *item
                        == json!({"type":"userMessage","id":id,"clientId":null,"content":self.input()}),
                    Hold::Binding,
                )?;
                match (&self.items, opening) {
                    (Items::Empty, true) => {
                        self.items = Items::User(id.into());
                        Ok(Observation::UserStarted)
                    }
                    (Items::User(old), false) if old == id => {
                        self.items = Items::Seen(id.into());
                        Ok(Observation::UserCompleted)
                    }
                    _ => Err(Hold::Order),
                }
            }
            "agentMessage" => {
                let text = item["text"].as_str().ok_or(Hold::Shape)?;
                require(text.len() <= MAX_WIRE, Hold::Limit)?;
                let phase = &item["phase"];
                #[cfg(d3_native)]
                if phase == "commentary" {
                    require(
                        matches!(&self.items,Items::Seen(user) if user!=id)
                            && *item
                                == json!({"type":"agentMessage","id":id,"text":text,"phase":phase,"moderation":null,"memoryCitation":null,"delivery":null,"questions":null}),
                        Hold::Unexpected,
                    )?;
                    let slot = &mut self.profile.as_mut().ok_or(Hold::Order)?.commentary;
                    if opening {
                        require(text.is_empty() && slot.is_none(), Hold::Order)?;
                        *slot = Some((id.into(), String::new()));
                    } else {
                        let (key, stream) = slot.take().ok_or(Hold::Order)?;
                        require(
                            key == id
                                && !text.trim().is_empty()
                                && (stream.is_empty() || stream == text),
                            Hold::Conflict,
                        )?;
                    }
                    return Ok(Observation::Metadata);
                }
                #[cfg(d3_native)]
                require(
                    self.profile.as_ref().is_none_or(|v| v.commentary.is_none()),
                    Hold::Order,
                )?;
                let valid_phase = phase == "final_answer";
                #[cfg(any(s6_live, d22_desktop))]
                let valid_phase = valid_phase || (self.profile.is_some() && phase.is_null());
                require(
                    valid_phase
                        && *item
                            == json!({"type":"agentMessage","id":id,"text":text,"phase":phase,
                    "moderation":null,"memoryCitation":null,"delivery":null,"questions":null}),
                    Hold::Unexpected,
                )?;
                if opening {
                    require(
                        matches!(&self.items,Items::Seen(user) if user!=id) && text.is_empty(),
                        Hold::Order,
                    )?;
                    self.items = Items::Writing {
                        id: id.into(),
                        text: String::new(),
                    };
                    Ok(Observation::AnswerStarted)
                } else {
                    let Items::Writing {
                        id: old,
                        text: stream,
                    } = &self.items
                    else {
                        return Err(Hold::Order);
                    };
                    require(
                        old == id
                            && !text.trim().is_empty()
                            && (stream.is_empty() || stream == text),
                        Hold::Conflict,
                    )?;
                    self.items = Items::Final(text.into());
                    Ok(Observation::Answer(text.into()))
                }
            }
            "commandExecution" | "mcpToolCall" | "dynamicToolCall" | "fileChange" => {
                Err(Hold::Tool)
            }
            _ => Err(Hold::Unexpected),
        }
    }

    fn fixture_clocks(&self, t: &Value, expected: &mut Value) -> Result<()> {
        let end = number(&t["completedAt"])?;
        let start = number(&expected["startedAt"])?;
        let elapsed = end
            .checked_sub(start)
            .ok_or(Hold::Conflict)?
            .checked_mul(1000)
            .ok_or(Hold::Limit)?;
        // Seconds fields discard the fractional part at both boundaries.
        let duration = number(&t["durationMs"])?;
        require(
            self.last_item_ms / 1000 <= end && duration.abs_diff(elapsed) < 1000,
            Hold::Conflict,
        )?;
        expected["completedAt"] = json!(end);
        expected["durationMs"] = json!(duration);
        Ok(())
    }

    fn complete(&mut self, t: &Value) -> Result<Observation> {
        let mut expected = self.turn.clone().ok_or(Hold::Order)?;
        expected["itemsView"] = json!("notLoaded");
        #[cfg(any(s6_live, d22_desktop))]
        if let Some(profile) = &self.profile {
            #[cfg(d3_native)]
            require(
                profile.development.idle() && profile.commentary.is_none(),
                Hold::Incomplete,
            )?;
            profile.terminal(t, &mut expected)?;
            profile.clocks(t, &mut expected, self.last_item_ms)?;
        } else {
            self.fixture_clocks(t, &mut expected)?;
        }
        #[cfg(not(any(s6_live, d22_desktop)))]
        self.fixture_clocks(t, &mut expected)?;
        let status = string(&t["status"])?;
        expected["status"] = json!(status);
        let (terminal, event) = match status {
            "completed" => {
                require(matches!(self.items, Items::Final(_)), Hold::Incomplete)?;
                (Terminal::Complete, Observation::Completed)
            }
            "interrupted" => (Terminal::Interrupted, Observation::Interrupted),
            "failed" => {
                check_error(&t["error"])?;
                expected["error"] = t["error"].clone();
                (Terminal::Failed, Observation::Failed)
            }
            _ => return Err(Hold::Unexpected),
        };
        // This subset takes item coverage only from the ordered event stream.
        // Refuse unexamined embedded items instead of merging histories.
        require(expected == *t, Hold::Conflict)?;
        self.terminal = Some(terminal);
        Ok(event)
    }

    fn finish(&mut self) -> Result<Option<&str>> {
        self.guard(|s| {
            require(
                s.terminal.is_some() && s.pending.is_none(),
                Hold::Incomplete,
            )?;
            s.closed = true;
            Ok(())
        })?;
        match (&self.items, self.terminal) {
            (Items::Final(answer), Some(Terminal::Complete)) => Ok(Some(answer)),
            _ => Ok(None),
        }
    }
}
fn check_error(e: &Value) -> Result<()> {
    fields(
        e,
        &[
            "message",
            "codexErrorInfo",
            "additionalDetails",
            "misalignment",
        ],
    )?;
    require(
        e["message"].is_string()
            && e["codexErrorInfo"].is_null()
            && e["additionalDetails"].is_null()
            && e["misalignment"].is_null(),
        Hold::Shape,
    )
}

// Only the disabled composition root lends a Session. The Engine owns the
// bootstrap decision, release fence, Stop receipt and authoritative intake.
use super::channel::{Closure, Session, StreamId, WriteOutcome};
use marlotte_engine::{api::interaction::Fact, interaction::receiver as rx};

pub(super) struct Driver<'a> {
    source: &'a rx::Source,
    stream: StreamId,
    codec: Exchange<'a>,
    prefix: rx::Prefix,
    offered: Option<Vec<u8>>,
    sent: bool,
    early: Option<usize>,
    stop: Option<String>,
    answer: Option<(usize, String)>,
    end: Option<usize>,
    usage: Vec<(usize, Usage)>,
}

impl<'a> Driver<'a> {
    pub(super) fn new(source: &'a rx::Source, session: &Session<'_>) -> Result<Self> {
        let t = &source.target;
        let stream = session.stream();
        let target = json!([
            t.assignment,
            t.attempt,
            t.dispatch,
            t.host_generation,
            t.generation
        ])
        .to_string();
        let route = &source.message.route;
        let status = session.status();
        require(
            stream.target.as_ref() == target.as_str()
                && stream.incarnation == source.incarnation
                && source.incarnation != [0; 16]
                && status.closure == Closure::Open
                && !status.stopping
                && status.last == 0
                && matches!(
                    source.message.body.as_str(),
                    "How can I tell two pages with the same title apart?"
                        | "Which label should I use?"
                )
                && t.generation == route.generation
                && source.principal == "person"
                && route.account == "workspace"
                && route.model == "fictional"
                && route.recipient == "Codex"
                && route.payer == "included"
                && route.destination == "direct"
                && route.context == "body"
                && !route.final_only,
            Hold::Binding,
        )?;
        let codec = Exchange::new(Binding {
            generation: t.generation,
            user: &source.principal,
            account: &route.account,
            model: &route.model,
            cwd: "/empty",
            question: &source.message.body,
            cap: route.input_limit,
            ready: true, // fixed offline fixture only
        })?;
        Ok(Self::from_exchange(source, stream.clone(), codec))
    }

    fn from_exchange(source: &'a rx::Source, stream: StreamId, codec: Exchange<'a>) -> Self {
        Self {
            source,
            stream,
            codec,
            prefix: rx::Prefix {
                ids: rx::Correlation {
                    session: String::new(),
                    thread: String::new(),
                    turn: String::new(),
                    input_item: String::new(),
                    answer_item: String::new(),
                    start_rpc: 0,
                },
                frames: Vec::new(),
                observations: Vec::new(),
                stop_reply: None,
                closed: false,
            },
            offered: None,
            sent: false,
            early: None,
            stop: None,
            answer: None,
            end: None,
            usage: Vec::new(),
        }
    }

    fn step<T>(&mut self, s: &Session<'_>, f: impl FnOnce(&mut Self) -> Result<T>) -> Result<T> {
        if let Some(h) = self.codec.hold {
            return Err(h);
        }
        let result = require(s.stream() == &self.stream, Hold::Binding).and_then(|_| f(self));
        if let Err(h) = &result {
            self.codec.hold = Some(*h);
        }
        result
    }

    fn writable(&self, s: &Session<'_>, stopping: bool) -> Result<()> {
        let status = s.status();
        require(
            status.closure == Closure::Open
                && !status.eof
                && status.stopping == stopping
                && status.last == self.prefix.frames.len()
                && self.sent == stopping
                && self.offered.is_none(),
            Hold::Order,
        )
    }

    pub(super) fn setup(&mut self, s: &mut Session<'_>) -> Result<bool> {
        self.step(s, |d| d.writable(s, false))?;
        let Some(request) = self.codec.next else {
            return Ok(false);
        };
        let ordinal = match request {
            Request::Initialize => 1,
            Request::Initialized => 2,
            #[cfg(any(s6_live, d22_desktop))]
            Request::AuthStatus => return self.step(s, |_| Err(Hold::Order)),
            Request::Account => 3,
            Request::Models => 4,
            Request::Thread => 5,
            Request::Limits => 6,
            Request::Start => return Ok(self.codec.thread_event),
            Request::Interrupt => return self.step(s, |_| Err(Hold::Order)),
        };
        let bytes = self.codec.encode(request)?;
        let outcome = s.write_once(ordinal, &bytes);
        self.step(s, |_| {
            require(
                outcome == WriteOutcome::Complete(bytes.len()),
                Hold::Incomplete,
            )?;
            Ok(false)
        })
    }

    pub(super) fn thread(&self) -> Option<&str> {
        self.codec.thread_id().ok()
    }

    // Yield the *only* question frame. The caller fences the actual write.
    pub(super) fn start(&mut self, s: &Session<'_>) -> Result<Vec<u8>> {
        self.step(s, |d| {
            d.writable(s, false)?;
            let bytes = d.codec.encode(Request::Start)?;
            let frame = parse(&bytes)?;
            require(
                frame
                    == json!({"id":6,"method":"turn/start","params":{
                        "threadId":d.codec.thread_id()?,
                        "input":[{"type":"text","text":d.source.message.body,"text_elements":[]}]
                    }}),
                Hold::Binding,
            )?;
            d.prefix.ids.start_rpc = number(&frame["id"])?;
            d.offered = Some(bytes.clone());
            Ok(bytes)
        })
    }

    pub(super) fn confirm(
        &mut self,
        s: &Session<'_>,
        bytes: &[u8],
        outcome: WriteOutcome,
    ) -> Result<()> {
        self.step(s, |d| {
            require(
                d.offered.take().as_deref() == Some(bytes)
                    && outcome == WriteOutcome::Complete(bytes.len()),
                Hold::Incomplete,
            )?;
            d.sent = true;
            Ok(())
        })
    }

    pub(super) fn can_interrupt(&self) -> bool {
        self.sent
            && self.codec.hold.is_none()
            && self.codec.next == Some(Request::Interrupt)
            && self.codec.terminal.is_none()
            && self.stop.is_none()
    }

    pub(super) fn interrupt(&mut self, s: &mut Session<'_>, key: &str) -> Result<()> {
        let bytes = self.step(s, |d| {
            d.writable(s, true)?;
            require(
                d.can_interrupt() && !key.trim().is_empty() && key.len() <= 128,
                Hold::Order,
            )?;
            d.stop = Some(key.into());
            d.codec.encode(Request::Interrupt)
        })?;
        let ordinal = 8;
        #[cfg(any(s6_live, d22_desktop))]
        let ordinal = ordinal + self.codec.profile.as_ref().map_or(0, |p| p.auth_slot());
        let outcome = s.write_once(ordinal, &bytes);
        self.step(s, |_| {
            require(
                outcome == WriteOutcome::Complete(bytes.len()),
                Hold::Incomplete,
            )
        })
    }

    pub(super) fn read(&mut self, s: &Session<'_>) -> Result<usize> {
        self.step(s, |d| {
            require(d.offered.is_none(), Hold::Incomplete)?;
            let status = s.status();
            let before = d.prefix.frames.len();
            require(
                status.last <= d.codec.limits().0
                    && status.last >= before
                    && status.covered <= before,
                Hold::Gap,
            )?;
            // A sealed prefix may have been trimmed. Check every still visible
            // replay against the original before advancing the codec.
            for n in status.covered + 1..=status.last {
                let frame = s.frame(n).ok_or(Hold::Gap)?;
                require(
                    frame.position == n && frame.stream == d.stream,
                    Hold::Conflict,
                )?;
                if let Some(old) = d.prefix.frames.get(n - 1) {
                    require(old.raw.as_slice() == frame.bytes.as_ref(), Hold::Conflict)?;
                    continue;
                }
                let obs = d
                    .codec
                    .receive(d.source.target.generation, n, &frame.bytes)?;
                d.prefix.frames.push(rx::Frame {
                    position: n,
                    raw: frame.bytes.to_vec(),
                });
                d.record(n, obs)?;
            }
            require(status.closure != Closure::Incomplete, Hold::Incomplete)?;
            Ok(status.last - before)
        })
    }

    fn push(&mut self, contributors: Vec<usize>, fact: Fact) -> Result<()> {
        let position = self.prefix.observations.len() + 1;
        require(position <= self.codec.limits().0, Hold::Limit)?;
        self.prefix.observations.push(rx::Observation {
            position,
            contributors,
            fact,
        });
        Ok(())
    }

    fn record(&mut self, n: usize, obs: Observation) -> Result<()> {
        use Observation::*;
        // Record validated provider milestones even if a later frame
        // in the same read fails. They never confer Engine commitment.
        #[cfg(any(s6_live, d22_desktop))]
        if self.codec.installed() {
            match &obs {
                Reply(Request::Start) | ReplyWithStart => eprintln!("s610 acknowledged"),
                Delta(_)
                    if !self
                        .prefix
                        .observations
                        .iter()
                        .any(|o| matches!(o.fact, Fact::Text(_))) =>
                {
                    eprintln!("s610 streaming")
                }
                Completed => eprintln!("s610 completed"),
                Interrupted => eprintln!("s610 interrupted"),
                Failed => eprintln!("s610 failed"),
                _ => {}
            }
        }
        match obs {
            Reply(Request::Thread) => {
                let thread = self.codec.thread.as_ref().ok_or(Hold::Order)?;
                self.prefix.ids.session = string(&thread["sessionId"])?.into();
                self.prefix.ids.thread = self.codec.thread_id()?.into();
            }
            PendingStart => self.early = Some(n),
            Reply(Request::Start) | ReplyWithStart => {
                require(self.sent, Hold::Order)?;
                self.prefix.ids.turn = self.codec.turn_id()?.into();
                self.push(vec![n], Fact::Acknowledged)?;
                if obs == ReplyWithStart {
                    let first = self.early.take().ok_or(Hold::Order)?;
                    self.push(vec![first, n], Fact::Started)?;
                }
            }
            Started => self.push(vec![n], Fact::Started)?,
            UserStarted => {
                let Items::User(id) = &self.codec.items else {
                    return Err(Hold::Order);
                };
                self.prefix.ids.input_item = id.clone();
            }
            AnswerStarted => {
                let Items::Writing { id, .. } = &self.codec.items else {
                    return Err(Hold::Order);
                };
                self.prefix.ids.answer_item = id.clone();
            }
            Delta(part) => self.push(vec![n], Fact::Text(part))?,
            Answer(text) => self.answer = Some((n, text)),
            Usage(u) => self.usage.push((n, u)),
            Reply(Request::Interrupt) => {
                let key = self.stop.as_ref().ok_or(Hold::Order)?;
                self.prefix.stop_reply = Some((key.clone(), 7));
                self.push(vec![n], Fact::StopAcknowledged)?;
            }
            Interrupted | Completed | Failed => self.end = Some(n),
            #[cfg(any(s6_live, d22_desktop))]
            Metadata => {}
            Reply(_) | ThreadStarted | Active | Idle | UserCompleted => {}
        }
        Ok(())
    }

    pub(super) fn usage(&self) -> &[(usize, Usage)] {
        &self.usage
    }

    pub(super) fn done(&self) -> bool {
        self.codec.hold.is_none() && self.end.is_some() && self.codec.pending.is_none()
    }

    pub(super) fn finish(&mut self, s: &Session<'_>) -> Result<()> {
        self.read(s)?;
        self.step(s, |d| {
            let status = s.status();
            require(
                status.closure == Closure::Clean
                    && status.last == d.codec.frames
                    && d.sent
                    && d.done()
                    && !d.prefix.ids.answer_item.is_empty(),
                Hold::Incomplete,
            )?;
            let n = d.end.ok_or(Hold::Incomplete)?;
            let text = d.codec.finish()?.map(str::to_owned);
            match (d.codec.terminal, text) {
                (Some(Terminal::Complete), Some(text)) => {
                    let (p, item) = d.answer.as_ref().ok_or(Hold::Incomplete)?;
                    require(
                        &text == item && d.prefix.observations.len() <= d.codec.limits().0 - 2,
                        Hold::Conflict,
                    )?;
                    d.push(vec![*p], Fact::Answer(text))?;
                    d.push(vec![n], Fact::Completed)?;
                }
                (Some(Terminal::Interrupted), None) if d.codec.stop_ack => {
                    d.push(vec![n], Fact::Stopped)?
                }
                (Some(Terminal::Failed), None) => d.push(vec![n], Fact::Failed)?,
                _ => return Err(Hold::Incomplete),
            }
            d.prefix.closed = true;
            Ok(())
        })
    }

    // Called by the composition tests on a finished exchange. Expected
    // contributors are supplied by the test, never used to construct evidence.
    #[cfg(test)]
    pub(super) fn assert_trace(&self, s: &Session<'_>, expected: &[usize]) {
        let d = self.decoded().unwrap();
        let p = d.prefix;
        assert!(p.closed && !d.fault && !d.pending_rpc && d.finished.is_some());
        assert_eq!(s.stream(), &self.stream);
        let status = s.status();
        assert_eq!(status.closure, Closure::Clean);
        assert_eq!(p.frames.len(), status.last);
        for (index, frame) in p.frames.iter().enumerate() {
            assert_eq!(frame.position, index + 1);
            if frame.position > status.covered {
                let original = s.frame(frame.position).unwrap();
                assert_eq!(original.stream, self.stream);
                assert_eq!(original.position, frame.position);
                assert_eq!(original.bytes.as_ref(), frame.raw.as_slice());
            }
        }
        let ids = &p.ids;
        assert_eq!(
            [
                ids.session.as_str(),
                ids.thread.as_str(),
                ids.turn.as_str(),
                ids.input_item.as_str(),
                ids.answer_item.as_str()
            ],
            ["S", "T", "U", "x", "y"]
        );
        assert_eq!(ids.start_rpc, 6);
        assert_eq!(p.observations.len(), expected.len());
        for (index, (o, tail)) in p.observations.iter().zip(expected).enumerate() {
            assert_eq!(o.position, index + 1);
            assert_eq!(o.contributors.last(), Some(tail));
            assert!(!matches!(o.fact, Fact::Usage(_)));
        }
        if expected == [8, 8, 13, 14, 15, 16] {
            assert_eq!(p.frames.len(), 17);
            assert_eq!(p.observations[1].contributors, [7, 8]);
            assert_eq!(self.usage.len(), 1);
            let (pos, u) = &self.usage[0];
            assert_eq!((*pos, u.model_context_window), (17, Some(8000)));
            let counts = |c: &Counts| {
                [
                    c.total_tokens,
                    c.input_tokens,
                    c.cached_input_tokens,
                    c.cache_write_input_tokens,
                    c.output_tokens,
                    c.reasoning_output_tokens,
                ]
            };
            assert_eq!(counts(&u.total), [18, 12, 4, 1, 6, 2]);
            assert_eq!(counts(&u.last), [9, 6, 2, 0, 3, 1]);
        } else {
            assert!(self.usage.is_empty());
            assert_eq!(p.stop_reply, self.stop.clone().map(|key| (key, 7)));
            assert_eq!(p.observations[3].fact, Fact::StopAcknowledged);
        }
    }

    pub(super) fn decoded(&self) -> Result<rx::Decoded<'_>> {
        require(!self.prefix.ids.answer_item.is_empty(), Hold::Incomplete)?;
        let fault = self.codec.hold.is_some();
        let finished = if self.prefix.closed && !fault {
            Some(match self.codec.terminal {
                Some(Terminal::Complete) => {
                    rx::Finish::Answer(&self.answer.as_ref().ok_or(Hold::Incomplete)?.1)
                }
                Some(Terminal::Interrupted) => rx::Finish::Interrupted,
                Some(Terminal::Failed) => rx::Finish::Failed,
                None => return Err(Hold::Incomplete),
            })
        } else {
            None
        };
        Ok(rx::Decoded {
            source: self.source,
            prefix: &self.prefix,
            pending_rpc: self.codec.pending.is_some(),
            fault,
            finished,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Request::*;

    const Q: &str = "How can I tell two pages with the same title apart?";
    fn binding(q: &str) -> Binding<'_> {
        Binding {
            generation: 8,
            user: "person",
            account: "workspace",
            model: "fictional",
            cwd: "/empty",
            question: q,
            cap: 4096,
            ready: true,
        }
    }

    fn setup() -> Exchange<'static> {
        Exchange::new(binding(Q)).unwrap()
    }

    fn line(v: Value) -> Vec<u8> {
        let mut b = serde_json::to_vec(&v).unwrap();
        b.push(b'\n');
        b
    }

    fn feed(s: &mut Exchange, v: Value) -> Result<Observation> {
        s.receive(8, s.frames + 1, &line(v))
    }

    fn event(name: &str, p: Value) -> Value {
        json!({"method":name,"params":p})
    }

    fn thread() -> Value {
        json!({"id":"T","sessionId":"S","forkedFromId":null,"parentThreadId":null,"preview":"","ephemeral":true,
            "section":null,"sectionEnteredAt":null,"projectId":null,"historyMode":"full","modelProvider":"openai",
            "model":"fictional","reasoningEffort":"medium","createdAt":1,"updatedAt":1,"recencyAt":null,
            "status":{"type":"idle"},"path":null,"cwd":"/empty","cliVersion":"0.177.4","originator":"marlotte",
            "source":"appServer","threadSource":null,"agentNickname":null,"agentRole":null,"gitInfo":null,"name":null,"turns":[]})
    }

    fn turn() -> Value {
        json!({"id":"U","clientTurnId":null,"rootTurnId":"U","items":[],"itemsView":"full","status":"inProgress",
            "error":null,"startedAt":2,"completedAt":null,"durationMs":null})
    }

    fn error() -> Value {
        json!({"message":"offline","codexErrorInfo":null,"additionalDetails":null,"misalignment":null})
    }

    fn terminal(status: &str) -> Value {
        let mut t = turn();
        t["status"] = json!(status);
        t["itemsView"] = json!("notLoaded");
        t["completedAt"] = json!(3);
        t["durationMs"] = json!(1000);
        if status == "failed" {
            t["error"] = error();
        }
        event("turn/completed", json!({"threadId":"T","turn":t}))
    }

    fn response(id: u64) -> Value {
        let r = match id {
            1 => {
                json!({"userAgent":"fiction","codexHome":"/private-fixture","platformFamily":"unix","platformOs":"macos"})
            }
            2 => {
                json!({"account":{"type":"chatgpt","email":null,"planType":"plus","workspaceName":null},"userId":"person","requiresOpenaiAuth":true})
            }
            3 => {
                json!({"data":[{"id":"fictional","model":"fictional","upgrade":null,"upgradeInfo":null,"availabilityNux":null,
                    "displayName":"M","description":"","modelSpecialty":null,"hidden":false,"supportedReasoningEfforts":[],
                    "defaultReasoningEffort":"medium","inputModalities":["text"],"supportsPersonality":false,"multiAgentVersion":null,
                    "additionalSpeedTiers":[],"serviceTiers":[],"defaultServiceTier":null,"availableAccessPrograms":null,"isDefault":true}],"nextCursor":null})
            }
            4 => {
                json!({"thread":thread(),"model":"fictional","modelProvider":"openai","serviceTier":null,
                    "disabledPluginIds":[],"cwd":"/empty","instructionSources":[],"approvalPolicy":"never","approvalsReviewer":"user",
                    "sandbox":{"type":"readOnly","networkAccess":false},"reasoningEffort":"medium"})
            }
            5 => {
                json!({"ordinaryUsageAllowed":true,"rateLimits":{"limitId":"codex","limitName":null,"normalModelSlug":null,
                    "primary":{"usedPercent":10,"windowDurationMins":300,"resetsAt":999},"secondary":null,"credits":null,
                    "individualLimit":null,"spendControlReached":false,"planType":"plus","rateLimitReachedType":null},
                    "rateLimitsByLimitId":null,"rateLimitResetCredits":null,"accountId":"workspace","rateLimitUpsell":null})
            }
            6 => json!({"turn":turn()}),
            7 => json!({}),
            _ => unreachable!(),
        };
        json!({"id":id,"result":r})
    }

    fn send(s: &mut Exchange, r: Request) {
        let expected = match r {
            Initialize => {
                json!({"id":1,"method":"initialize","params":{"clientInfo":{"name":"marlotte","version":"0.0.0","title":null},"capabilities":null}})
            }
            Initialized => json!({"method":"initialized","params":{}}),
            #[cfg(any(s6_live, d22_desktop))]
            AuthStatus => unreachable!(),
            Account => json!({"id":2,"method":"account/read","params":{"refreshToken":false}}),
            Models => {
                json!({"id":3,"method":"model/list","params":{"modelProvider":"openai","includeHidden":false,"limit":8}})
            }
            Thread => {
                json!({"id":4,"method":"thread/start","params":{"cwd":"/empty","model":"fictional","modelProvider":"openai","ephemeral":true,"approvalPolicy":"never","sandbox":"read-only"}})
            }
            Limits => {
                json!({"id":5,"method":"account/rateLimits/read","params":{"threadId":"T","excludeResetCreditDetails":true}})
            }
            Start => {
                json!({"id":6,"method":"turn/start","params":{"threadId":"T","input":[{"type":"text","text":s.binding.question,"text_elements":[]}]}})
            }
            Interrupt => {
                json!({"id":7,"method":"turn/interrupt","params":{"threadId":"T","turnId":"U"}})
            }
        };
        let wire = s.encode(r).unwrap();
        assert_eq!(wire, line(expected.clone()));
        assert_eq!(parse(&wire).unwrap(), expected);
    }

    fn until(s: &mut Exchange, waiting: u64) {
        for (id, op) in [
            (1, Initialize),
            (2, Account),
            (3, Models),
            (4, Thread),
            (5, Limits),
            (6, Start),
        ] {
            send(s, op);
            if id == waiting {
                return;
            }
            assert_eq!(feed(s, response(id)), Ok(Observation::Reply(op)));
            if id == 1 {
                send(s, Initialized);
            }
            if id == 4 {
                assert_eq!(
                    feed(s, event("thread/started", json!({"thread":thread()}))),
                    Ok(Observation::ThreadStarted)
                );
            }
        }
    }

    fn started() -> Value {
        event("turn/started", json!({"threadId":"T","turn":turn()}))
    }

    fn running() -> Exchange<'static> {
        let mut s = setup();
        until(&mut s, 7);
        assert_eq!(feed(&mut s, started()), Ok(Observation::Started));
        s
    }

    fn user() -> Value {
        json!({"type":"userMessage","id":"x","clientId":null,"content":[{"type":"text","text":Q,"text_elements":[]}]})
    }

    fn answer(text: &str) -> Value {
        json!({"type":"agentMessage","id":"y","text":text,"moderation":null,"phase":"final_answer","memoryCitation":null,"delivery":null,"questions":null})
    }

    fn open(i: Value) -> Value {
        let ms = if i["type"] == "agentMessage" {
            2500
        } else {
            2000
        };
        event(
            "item/started",
            json!({"threadId":"T","turnId":"U","item":i,"startedAtMs":ms}),
        )
    }

    fn close(i: Value) -> Value {
        event(
            "item/completed",
            json!({"threadId":"T","turnId":"U","item":i,"completedAtMs":2500}),
        )
    }

    fn delta(text: &str) -> Value {
        event(
            "item/agentMessage/delta",
            json!({"threadId":"T","turnId":"U","itemId":"y","delta":text}),
        )
    }

    fn writing() -> Exchange<'static> {
        let mut s = running();
        assert_eq!(feed(&mut s, open(user())), Ok(Observation::UserStarted));
        assert_eq!(feed(&mut s, close(user())), Ok(Observation::UserCompleted));
        assert_eq!(
            feed(&mut s, open(answer(""))),
            Ok(Observation::AnswerStarted)
        );
        s
    }

    fn idle() -> Value {
        event(
            "thread/status/changed",
            json!({"threadId":"T","status":{"type":"idle"}}),
        )
    }

    fn reject(s: &mut Exchange, v: Value, reason: Hold) {
        assert_eq!(feed(s, v), Err(reason));
        assert_eq!(s.finish(), Err(reason));
        assert_eq!(s.encode(Start), Err(reason));
    }

    #[test]
    fn exact_frames_ordered_deltas_and_terminal_without_usage() {
        let mut s = writing();
        for piece in ["Path ", "→", "→", " folder"] {
            assert_eq!(
                feed(&mut s, delta(piece)),
                Ok(Observation::Delta(piece.into()))
            );
        }
        let a = "Path →→ folder";
        assert_eq!(
            feed(&mut s, close(answer(a))),
            Ok(Observation::Answer(a.into()))
        );
        assert_eq!(
            feed(&mut s, terminal("completed")),
            Ok(Observation::Completed)
        );
        assert_eq!(s.finish(), Ok(Some(a)));
    }
    #[test]
    fn usage_is_distinct_from_the_answer() {
        let c = json!({"totalTokens":8,"inputTokens":6,"cachedInputTokens":4,"cacheWriteInputTokens":1,"outputTokens":2,"reasoningOutputTokens":1});
        let v = event(
            "thread/tokenUsage/updated",
            json!({"threadId":"T","turnId":"U","tokenUsage":{"total":c,"last":c,"modelContextWindow":null}}),
        );
        let mut s = writing();
        feed(&mut s, close(answer("Compare paths."))).unwrap();
        feed(&mut s, terminal("completed")).unwrap();
        let Observation::Usage(u) = feed(&mut s, v.clone()).unwrap() else {
            panic!()
        };
        assert_eq!(u.total, u.last);
        assert_eq!(
            (
                u.last.total_tokens,
                u.last.cached_input_tokens,
                u.model_context_window
            ),
            (8, 4, None)
        );
        assert_eq!(s.finish(), Ok(Some("Compare paths.")));
        for row in ["total", "last"] {
            let mut completed = writing();
            feed(&mut completed, close(answer("Paths"))).unwrap();
            feed(&mut completed, terminal("completed")).unwrap();
            let mut malformed = v.clone();
            malformed["params"]["tokenUsage"][row] = json!([8, 6, 4, 1, 2, 1]);
            reject(&mut completed, malformed, Hold::Shape);
        }
        let mut bad = v;
        bad["params"]["tokenUsage"]["last"]["inputTokens"] = json!(-1);
        reject(&mut running(), bad, Hold::Shape);
    }
    #[test]
    fn interrupted_partial_and_stop_race() {
        let mut s = writing();
        feed(&mut s, delta("Compare")).unwrap();
        send(&mut s, Interrupt);
        assert_eq!(feed(&mut s, response(7)), Ok(Observation::Reply(Interrupt)));
        assert_eq!(
            feed(&mut s, terminal("interrupted")),
            Ok(Observation::Interrupted)
        );
        assert!(
            s.stop_requested
                && s.stop_ack
                && matches!(&s.items,Items::Writing{text,..} if text=="Compare")
        );
        assert_eq!(s.finish(), Ok(None));
        let mut late = writing();
        send(&mut late, Interrupt);
        feed(&mut late, close(answer("Paths"))).unwrap();
        feed(&mut late, terminal("completed")).unwrap();
        feed(&mut late, response(7)).unwrap();
        assert!(late.stop_requested && late.stop_ack);
        assert_eq!(late.finish(), Ok(Some("Paths")));
        let mut lost = running();
        send(&mut lost, Interrupt);
        feed(&mut lost, response(7)).unwrap();
        assert_eq!(lost.finish(), Err(Hold::Incomplete));
        let mut failed = running();
        assert_eq!(
            feed(&mut failed, terminal("failed")),
            Ok(Observation::Failed)
        );
        assert_eq!(failed.finish(), Ok(None));
    }
    #[test]
    fn stop_and_thread_preconditions() {
        let mut early = setup();
        until(&mut early, 6);
        feed(&mut early, started()).unwrap();
        assert_eq!(early.encode(Interrupt), Err(Hold::Order));
        let mut s = setup();
        until(&mut s, 4);
        feed(&mut s, response(4)).unwrap();
        send(&mut s, Limits);
        feed(&mut s, response(5)).unwrap();
        assert_eq!(s.encode(Start), Err(Hold::Order));
        let mut s = running();
        send(&mut s, Interrupt);
        feed(&mut s, terminal("interrupted")).unwrap();
        assert_eq!(s.finish(), Err(Hold::Incomplete));
        reject(
            &mut running(),
            event(
                "thread/status/changed",
                json!({"threadId":"T","status":{"type":"systemError"}}),
            ),
            Hold::Provider,
        );
        reject(
            &mut running(),
            event(
                "modelProvider/authRecoveryStarted",
                json!({"threadId":"T","turnId":"U","provider":"openai","message":"retry"}),
            ),
            Hold::Retry,
        );
    }
    #[test]
    fn early_start_waits_for_reply() {
        let mut s = setup();
        until(&mut s, 6);
        assert_eq!(feed(&mut s, started()), Ok(Observation::PendingStart));
        assert_eq!(feed(&mut s, response(6)), Ok(Observation::ReplyWithStart));
        let mut other = setup();
        until(&mut other, 6);
        feed(&mut other, started()).unwrap();
        let mut bad = response(6);
        bad["result"]["turn"]["id"] = json!("different");
        bad["result"]["turn"]["rootTurnId"] = json!("different");
        reject(&mut other, bad, Hold::Conflict);
    }

    #[test]
    fn exact_utf8_and_caps() {
        let exact = format!("{}🦀", "x".repeat(4092));
        for q in [" \n\"\\\t e\u{301} ", exact.as_str()] {
            let mut s = Exchange::new(binding(q)).unwrap();
            until(&mut s, 6);
        }
        for q in ["", "   \n", &format!("{exact}x")] {
            assert!(matches!(Exchange::new(binding(q)), Err(Hold::Limit)));
        }
        assert!(matches!(
            Exchange::new(Binding {
                cap: Q.len() - 1,
                ..binding(Q)
            }),
            Err(Hold::Limit)
        ));
        assert!(matches!(
            Exchange::new(Binding {
                ready: false,
                ..binding(Q)
            }),
            Err(Hold::Binding)
        ));
    }
    #[test]
    fn admission_changes_and_unexpected_material() {
        for (id, path, value) in [
            (2, "/userId", json!("workspace")),
            (2, "/account/type", json!("apiKey")),
            (3, "/data/0/model", json!("other")),
            (3, "/data/0/hidden", json!(true)),
            (
                4,
                "/thread/status",
                json!({"type":"active","activeFlags":[]}),
            ),
            (4, "/thread/preview", json!("history")),
            (4, "/modelProvider", json!("gateway")),
            (4, "/instructionSources", json!(["/added"])),
            (4, "/sandbox/networkAccess", json!(true)),
            (5, "/accountId", json!("person")),
            (5, "/ordinaryUsageAllowed", Value::Null),
            (6, "/turn/rootTurnId", json!("old")),
        ] {
            let mut s = setup();
            until(&mut s, id);
            let mut bad = response(id);
            *bad["result"].pointer_mut(path).unwrap() = value;
            reject(&mut s, bad, Hold::Binding);
        }
        let mut s = setup();
        until(&mut s, 4);
        feed(&mut s, event("thread/started", json!({"thread":thread()}))).unwrap();
        let mut bad = response(4);
        bad["result"]["thread"]["sessionId"] = json!("other");
        reject(&mut s, bad, Hold::Conflict);
        let mut changed = user();
        changed["content"][0]["text"] = json!("added");
        reject(&mut running(), open(changed), Hold::Binding);
        reject(
            &mut running(),
            event(
                "account/updated",
                json!({"authMode":"chatgpt","planType":"plus","reason":null}),
            ),
            Hold::Changed,
        );
    }
    #[test]
    fn gaps_replays_and_identity_conflicts() {
        let mut s = setup();
        assert_eq!(s.receive(7, 1, &line(response(1))), Err(Hold::Generation));
        let mut s = writing();
        let n = s.frames + 1;
        assert_eq!(s.receive(8, n + 1, &line(delta("a"))), Err(Hold::Gap));
        assert_eq!(s.receive(8, n, &line(delta("a"))), Err(Hold::Gap));
        let mut s = writing();
        feed(&mut s, delta("a")).unwrap();
        assert_eq!(
            s.receive(8, s.frames, &line(delta("b"))),
            Err(Hold::Conflict)
        );
        let mut s = setup();
        until(&mut s, 2);
        reject(&mut s, response(1), Hold::Conflict);
        for field in ["itemId", "turnId", "threadId"] {
            let mut bad = delta("a");
            bad["params"][field] = json!("other");
            reject(&mut writing(), bad, Hold::Conflict);
        }
        let mut s = running();
        feed(&mut s, open(user())).unwrap();
        feed(&mut s, close(user())).unwrap();
        let mut reused = answer("");
        reused["id"] = json!("x");
        reject(&mut s, open(reused), Hold::Order);
        assert_eq!(running().encode(Start), Err(Hold::Order));
        reject(&mut running(), started(), Hold::Order);
    }
    #[test]
    fn reject_clock_conflicts_and_unknown_events() {
        let mut bad = close(answer("Paths"));
        bad["params"]["completedAtMs"] = json!(2499);
        reject(&mut writing(), bad, Hold::Conflict);
        let mut s = writing();
        feed(&mut s, close(answer("Paths"))).unwrap();
        let mut bad = terminal("completed");
        bad["params"]["turn"]["durationMs"] = json!(u64::MAX);
        reject(&mut s, bad, Hold::Conflict);
        reject(
            &mut running(),
            event("new/event", json!({})),
            Hold::Unexpected,
        );
        reject(
            &mut running(),
            event("account/updated", json!({})),
            Hold::Shape,
        );
        reject(
            &mut running(),
            event("model/rerouted", json!({"threadId":"T","turnId":"U"})),
            Hold::Shape,
        );
    }
    #[test]
    fn false_success_and_terminal_conflicts() {
        let mut s = running();
        assert_eq!(
            feed(
                &mut s,
                event(
                    "thread/status/changed",
                    json!({"threadId":"T","status":{"type":"active","activeFlags":[]}})
                )
            ),
            Ok(Observation::Active)
        );
        reject(&mut s, terminal("completed"), Hold::Incomplete);
        let mut s = writing();
        feed(&mut s, delta("a")).unwrap();
        reject(&mut s, close(answer("b")), Hold::Conflict);
        for (k, v) in [
            ("phase", json!("partial_answer")),
            ("moderation", json!({})),
            ("delivery", json!("async")),
            ("phase", Value::Null),
        ] {
            let mut i = answer("Looks fine");
            i[k] = v;
            reject(&mut writing(), close(i), Hold::Unexpected);
        }
        for key in ["error", "items", "itemsView"] {
            let mut s = writing();
            feed(&mut s, close(answer("done"))).unwrap();
            let mut bad = terminal("completed");
            bad["params"]["turn"][key] = match key {
                "error" => error(),
                "items" => json!([user()]),
                _ => json!("summary"),
            };
            reject(&mut s, bad, Hold::Conflict);
        }
        let mut s = writing();
        feed(&mut s, close(answer("done"))).unwrap();
        feed(&mut s, terminal("completed")).unwrap();
        reject(&mut s, terminal("interrupted"), Hold::Conflict);
        let mut s = setup();
        until(&mut s, 6);
        assert_eq!(s.finish(), Err(Hold::Incomplete));
        assert_eq!(s.encode(Start), Err(Hold::Incomplete));
    }
    #[test]
    fn error_retry_reroute_or_tool_cannot_be_success() {
        for retry in [false, true] {
            let mut s = writing();
            feed(&mut s, close(answer("done"))).unwrap();
            let e = event(
                "error",
                json!({"threadId":"T","turnId":"U","error":error(),"willRetry":retry}),
            );
            let why = if retry { Hold::Retry } else { Hold::Provider };
            assert_eq!(feed(&mut s, e), Err(why));
            reject(&mut s, terminal("completed"), why);
        }
        reject(
            &mut running(),
            event(
                "model/rerouted",
                json!({"threadId":"T","turnId":"U","fromModel":"fictional","toModel":"other","reason":"unknown"}),
            ),
            Hold::Reroute,
        );
        reject(
            &mut running(),
            json!({"id":9,"method":"item/commandExecution/requestApproval","params":{}}),
            Hold::Tool,
        );
        reject(
            &mut running(),
            open(json!({"type":"commandExecution","id":"z"})),
            Hold::Tool,
        );
        let mut s = setup();
        until(&mut s, 1);
        reject(
            &mut s,
            json!({"id":1,"error":{"code":-1,"message":"private"}}),
            Hold::Provider,
        );
    }
    #[test]
    fn framing_depth_duplicates_types_and_overflow() {
        for raw in [
            r#"{"id":1,"result":{"a":1,"\u0061":2}}"#,
            r#"{"id":18446744073709551616}"#,
            r#"{}{}"#,
        ] {
            assert_eq!(parse(format!("{raw}\n").as_bytes()), Err(Hold::Malformed));
        }
        assert_eq!(parse(b"{}\n{}\n"), Err(Hold::Framing));
        assert_eq!(parse(b"{}"), Err(Hold::Framing));
        assert_eq!(parse(b"\xff\n"), Err(Hold::Malformed));
        assert_eq!(
            parse(format!("{}0{}\n", "[".repeat(17), "]".repeat(17)).as_bytes()),
            Err(Hold::Malformed)
        );
        for bad in [
            json!({"id":"1","result":{}}),
            json!({"id":1,"error":{},"result":{}}),
            json!({"id":1,"result":{},"extra":true}),
        ] {
            let mut s = setup();
            until(&mut s, 1);
            reject(&mut s, bad, Hold::Shape);
        }
    }
    #[test]
    fn aggregate_limits_include_delimiters() {
        let mut s = running();
        while s.frames < 64 {
            assert_eq!(feed(&mut s, idle()), Ok(Observation::Idle));
        }
        reject(&mut s, idle(), Hold::Limit);
        for extra in [0, 1] {
            let mut s = running();
            let mut wire = line(idle());
            wire.pop();
            wire.resize(65536 - s.bytes - 1 + extra, b' ');
            wire.push(b'\n');
            let result = s.receive(8, s.frames + 1, &wire);
            if extra == 0 {
                assert_eq!(result, Ok(Observation::Idle));
                assert_eq!(s.bytes, 65536);
                reject(&mut s, idle(), Hold::Limit);
            } else {
                assert_eq!(result, Err(Hold::Limit));
            }
        }
    }

    // A2 owns durable decisions. This child test retains synthetic host evidence
    // for one bounded stream only. No production translation or host is installed.
    mod b3 {
        use super::*;
        use marlotte_engine::{
            api::interaction::{
                Fact, Hold as EngineHold, Message, Operation, Origin, Port, Route, StopDecision,
                Target, Turn,
            },
            interaction::{Disposable, Effects, Evidence, Step, SyntheticCustody},
            ManualClock,
        };
        use time::OffsetDateTime;

        #[derive(Default)]
        struct Sink {
            launches: Vec<Target>,
            writes: Vec<Target>,
            cancels: Vec<Target>,
        }
        impl Effects for Sink {
            fn launch(&mut self, t: &Target) -> Option<Target> {
                self.launches.push(t.clone());
                Some(t.clone())
            }
            fn write(&mut self, t: &Target, body: &str, partial: bool) -> Option<(Target, String)> {
                assert_eq!(body.as_bytes(), Q.as_bytes());
                assert!(!partial && !self.writes.contains(t));
                self.writes.push(t.clone());
                Some((t.clone(), body.to_owned()))
            }
            fn cancel(&mut self, t: &Target) {
                self.cancels.push(t.clone());
            }
        }

        fn scenario(test: impl FnOnce(&mut Disposable<'_>)) -> Sink {
            let dir = tempfile::tempdir().unwrap();
            let clock = ManualClock::new(OffsetDateTime::UNIX_EPOCH);
            let mut custody = SyntheticCustody::default();
            let mut sink = Sink::default();
            let origin = Origin {
                engine: "engine".into(),
                history: "history".into(),
                scope: "private".into(),
                actor: "owner".into(),
            };
            let approved = Message {
                intent: "I".into(),
                approval: "P".into(),
                source: "draft".into(),
                revision: "1".into(),
                body: Q.into(),
                route: Route {
                    recipient: "Codex".into(),
                    account: "workspace".into(),
                    payer: "included".into(),
                    destination: "direct".into(),
                    connection: "local".into(),
                    generation: 8,
                    model: "fictional".into(),
                    context: "body".into(),
                    epoch: 1,
                    expires: 100,
                    input_limit: 4096,
                    final_only: false,
                },
            };
            let evidence = Evidence {
                actual: approved.route.clone(),
                approved,
                read: true,
                submit: true,
                interrupt: true,
                bootstrap: true,
                eligible: true,
                cost_enforced: true,
                host_owned: true,
                host_generation: 3,
                reservation_intact: true,
                capacity_including_own: 2,
                valid_until: 200,
                reported_tokens: None,
            };
            {
                let mut e = Disposable::open(
                    &dir.path().join("engine"),
                    origin,
                    &mut custody,
                    evidence,
                    &clock,
                    &mut sink,
                )
                .unwrap();
                test(&mut e);
            }
            assert_eq!(sink.launches.first(), sink.writes.first());
            assert_eq!(sink.launches.len(), 1);
            assert_eq!(sink.writes.len(), 1);
            dir.close().unwrap();
            sink
        }

        fn operation(e: &mut Disposable<'_>, op: Operation) -> Turn {
            let key = op.intent().to_owned();
            let stamp = e.issue();
            let projection = e.exchange(&stamp, op).unwrap();
            assert!(e.current(&projection, &key));
            projection.turn.unwrap()
        }
        fn view(e: &mut Disposable<'_>, intent: &str) -> Turn {
            operation(
                e,
                Operation::Observe {
                    intent: intent.into(),
                    stop: None,
                },
            )
        }

        // The simulated host supplies the full source binding independently of
        // thread IDs. A reused connection can carry a different assignment.
        #[derive(Clone, PartialEq, Eq)]
        struct Source {
            message: Message,
            target: Target,
            stream: &'static str,
            principal: &'static str,
        }
        struct Trace {
            source: Source,
            codec: Exchange<'static>,
            wire: Vec<Vec<u8>>,
            // Physical frame responsible for each contiguous ingest position.
            positions: Vec<usize>,
            usage: Vec<(usize, Usage)>,
            answer: Option<(usize, String)>,
            terminal: Option<(usize, Observation)>,
            fault: Option<Hold>,
        }
        impl Trace {
            fn begin(e: &mut Disposable<'_>) -> Self {
                let message = e.evidence.approved.clone();
                let target = operation(e, Operation::Submit(message.clone()))
                    .target
                    .unwrap();
                e.stage(&target, Step::Claim).unwrap();
                e.stage(&target, Step::Launch).unwrap();
                let mut trace = Self {
                    source: Source {
                        message,
                        target,
                        stream: "pipe-1",
                        principal: "person",
                    },
                    codec: setup(),
                    wire: vec![],
                    positions: vec![],
                    usage: vec![],
                    answer: None,
                    terminal: None,
                    fault: None,
                };
                for (id, request) in [
                    (1, Initialize),
                    (2, Account),
                    (3, Models),
                    (4, Thread),
                    (5, Limits),
                ] {
                    send(&mut trace.codec, request);
                    trace.next(e, response(id)).unwrap();
                    if id == 1 {
                        send(&mut trace.codec, Initialized);
                    }
                    if id == 4 {
                        trace
                            .next(e, event("thread/started", json!({"thread":thread()})))
                            .unwrap();
                    }
                }
                assert_eq!(trace.wire.len(), 6);
                assert!(trace.positions.is_empty());
                e.stage(&trace.source.target, Step::Release).unwrap();
                send(&mut trace.codec, Start);
                trace
            }

            fn active(e: &mut Disposable<'_>) -> Self {
                let mut t = Self::begin(e);
                t.next(e, response(6)).unwrap();
                let ack = view(e, "I");
                assert!(ack.has(Fact::Acknowledged) && !ack.has(Fact::Started) && !ack.resolved());
                t.next(e, started()).unwrap();
                t
            }
            fn writing(&mut self, e: &mut Disposable<'_>) {
                for item in [open(user()), close(user()), open(answer(""))] {
                    self.next(e, item).unwrap();
                }
            }

            fn stop(&mut self, e: &mut Disposable<'_>) {
                self.bound(e, &self.source).unwrap();
                let stopped = operation(
                    e,
                    Operation::Interrupt {
                        intent: self.source.message.intent.clone(),
                        target: self.source.target.clone(),
                        key: "stop-1".into(),
                    },
                );
                assert_eq!(stopped.stops[0].outcome, StopDecision::Requested);
                assert!(stopped.has(Fact::StopRequested));
                send(&mut self.codec, Interrupt);
            }

            fn bound(&self, e: &Disposable<'_>, origin: &Source) -> Result<()> {
                if let Some(h) = self.fault {
                    return Err(h);
                }
                let b = &self.codec.binding;
                let r = &origin.message.route;
                let current = &e.evidence;
                require(
                    origin == &self.source
                        && origin.message == current.approved
                        && r == &current.actual
                        && origin.target.host_generation == current.host_generation
                        && current.host_owned
                        && current.read
                        && current.eligible
                        && origin.target.generation == r.generation
                        && b.generation == r.generation
                        && b.user == origin.principal
                        && b.account == r.account
                        && b.model == r.model
                        && r.recipient == "Codex"
                        && !r.final_only
                        && b.question == origin.message.body
                        && b.cap == r.input_limit,
                    Hold::Binding,
                )
            }

            fn push(&mut self, e: &mut Disposable<'_>, frame: usize, fact: Fact) -> Result<()> {
                let seq = self.positions.len() + 1;
                require(seq <= 64, Hold::Limit)?;
                require(
                    e.ingest(&self.source.target, seq, fact) == Ok(seq),
                    Hold::Conflict,
                )?;
                self.positions.push(frame);
                Ok(())
            }

            fn next(&mut self, e: &mut Disposable<'_>, v: Value) -> Result<()> {
                self.receive(e, &self.source.clone(), self.wire.len() + 1, v)
            }

            fn receive(
                &mut self,
                e: &mut Disposable<'_>,
                origin: &Source,
                n: usize,
                v: Value,
            ) -> Result<()> {
                let result = self.map(e, origin, n, v);
                if let Err(h) = result {
                    self.fault = Some(h);
                }
                result
            }

            fn map(
                &mut self,
                e: &mut Disposable<'_>,
                origin: &Source,
                n: usize,
                v: Value,
            ) -> Result<()> {
                self.bound(e, origin)?;
                require(!self.codec.closed && n > 0, Hold::Order)?;
                let bytes = line(v);
                if let Some(old) = self.wire.get(n - 1) {
                    return require(old == &bytes, Hold::Conflict);
                }
                let obs = self.codec.receive(origin.target.generation, n, &bytes)?;
                // Preserve the exact synthetic input, including RPC, thread, turn and
                // item IDs that the projected Fact and the final codec state omit.
                self.wire.push(bytes);
                match obs {
                    Observation::Reply(Start) => self.push(e, n, Fact::Acknowledged)?,
                    Observation::ReplyWithStart => {
                        self.push(e, n, Fact::Acknowledged)?;
                        self.push(e, n, Fact::Started)?;
                    }
                    Observation::Started => self.push(e, n, Fact::Started)?,
                    Observation::Delta(piece) => self.push(e, n, Fact::Text(piece))?,
                    Observation::Answer(text) => self.answer = Some((n, text)),
                    Observation::Usage(u) => self.usage.push((n, u)),
                    Observation::Reply(Interrupt) => self.push(e, n, Fact::StopAcknowledged)?,
                    Observation::Completed | Observation::Interrupted | Observation::Failed => {
                        self.terminal = Some((n, obs))
                    }
                    #[cfg(any(s6_live, d22_desktop))]
                    Observation::Metadata => {}
                    Observation::Reply(_)
                    | Observation::ThreadStarted
                    | Observation::PendingStart
                    | Observation::Active
                    | Observation::Idle
                    | Observation::UserStarted
                    | Observation::UserCompleted
                    | Observation::AnswerStarted => {}
                }
                Ok(())
            }

            // The caller supplies the synthetic closed stream's physical high-water
            // mark. No RPC response, item or process exit substitutes for that seal.
            fn finish(
                &mut self,
                e: &mut Disposable<'_>,
                source: &Source,
                last: usize,
            ) -> Result<()> {
                let result = self.install(e, source, last);
                if let Err(h) = result {
                    self.fault = Some(h);
                }
                result
            }
            fn install(
                &mut self,
                e: &mut Disposable<'_>,
                source: &Source,
                last: usize,
            ) -> Result<()> {
                self.bound(e, source)?;
                require(
                    last == self.wire.len() && self.codec.frames == last,
                    Hold::Gap,
                )?;
                let output = self.codec.finish()?.map(str::to_owned);
                let (n, kind) = self.terminal.as_ref().ok_or(Hold::Incomplete)?;
                let n = *n;
                let end = match (kind, output) {
                    (Observation::Completed, Some(text)) => {
                        let (pos, body) = self.answer.as_ref().ok_or(Hold::Incomplete)?;
                        require(*body == text, Hold::Conflict)?;
                        require(self.positions.len() <= 62, Hold::Limit)?;
                        self.push(e, *pos, Fact::Answer(text))?;
                        Fact::Completed
                    }
                    (Observation::Interrupted, None)
                        if self.codec.stop_requested && self.codec.stop_ack =>
                    {
                        Fact::Stopped
                    }
                    (Observation::Failed, None) => Fact::Failed,
                    _ => return Err(Hold::Incomplete),
                };
                self.push(e, n, end)
            }
        }

        fn unresolved(e: &mut Disposable<'_>) {
            let t = view(e, "I");
            assert!(!t.resolved() && t.answer().is_none());
            assert!(!t.facts.iter().any(|f| matches!(
                f,
                Fact::Answer(_) | Fact::Completed | Fact::Stopped | Fact::Failed
            )));
        }

        #[test]
        fn sealed_answer_and_native_usage() {
            let effects = scenario(|e| {
                let mut t = Trace::begin(e);
                t.next(e, started()).unwrap();
                assert!(!view(e, "I").has(Fact::Started));
                t.next(e, response(6)).unwrap();
                assert_eq!(t.positions, [8, 8]);
                t.next(e, idle()).unwrap();
                t.writing(e);
                for _ in 0..2 {
                    t.next(e, delta("Path ")).unwrap();
                }
                let src = t.source.clone();
                t.receive(e, &src, 14, delta("Path ")).unwrap();
                t.next(e, close(answer("Path Path "))).unwrap();
                t.next(e, terminal("completed")).unwrap();
                unresolved(e);
                let total = json!({"totalTokens":18,"inputTokens":12,"cachedInputTokens":4,"cacheWriteInputTokens":1,"outputTokens":6,"reasoningOutputTokens":2});
                let last = json!({"totalTokens":9,"inputTokens":6,"cachedInputTokens":2,"cacheWriteInputTokens":0,"outputTokens":3,"reasoningOutputTokens":1});
                t.next(
                    e,
                    event(
                        "thread/tokenUsage/updated",
                        json!({"threadId":"T","turnId":"U",
            "tokenUsage":{"total":total,"last":last,"modelContextWindow":8000}}),
                    ),
                )
                .unwrap();
                assert_eq!(
                    t.usage,
                    vec![(
                        17,
                        Usage {
                            total: Counts {
                                total_tokens: 18,
                                input_tokens: 12,
                                cached_input_tokens: 4,
                                cache_write_input_tokens: 1,
                                output_tokens: 6,
                                reasoning_output_tokens: 2
                            },
                            last: Counts {
                                total_tokens: 9,
                                input_tokens: 6,
                                cached_input_tokens: 2,
                                cache_write_input_tokens: 0,
                                output_tokens: 3,
                                reasoning_output_tokens: 1
                            },
                            model_context_window: Some(8000)
                        }
                    )]
                );
                t.finish(e, &src, 17).unwrap();
                assert_eq!(t.positions, [8, 8, 13, 14, 15, 16]);
                let turn = view(e, "I");
                assert_eq!(turn.target.as_ref(), Some(&src.target));
                assert_eq!(turn.message, src.message);
                assert_eq!(turn.answer(), Some("Path Path "));
                assert_eq!(
                    turn.facts,
                    vec![
                        Fact::Admitted,
                        Fact::Claimed,
                        Fact::LaunchConsumed,
                        Fact::Launched,
                        Fact::Exposed,
                        Fact::Sent,
                        Fact::Acknowledged,
                        Fact::Started,
                        Fact::Text("Path ".into()),
                        Fact::Text("Path ".into()),
                        Fact::Answer("Path Path ".into()),
                        Fact::Completed
                    ]
                );
                println!("17 physical frames -> 6 ingests, 2 equal pieces, one answer, native usage only");
            });
            assert!(effects.cancels.is_empty());
        }

        #[test]
        fn false_success_controls() {
            for case in [
                "no terminal",
                "two terminals",
                "gap",
                "replay",
                "short closure",
                "late error",
                "unrequested stop",
            ] {
                scenario(|e| {
                    let mut t = Trace::active(e);
                    let src = t.source.clone();
                    t.writing(e);
                    t.next(e, delta("a")).unwrap();
                    t.next(e, close(answer("a"))).unwrap();
                    let reason = match case {
                        "no terminal" => Hold::Incomplete,
                        "two terminals" => {
                            t.next(e, terminal("completed")).unwrap();
                            assert_eq!(t.next(e, terminal("failed")), Err(Hold::Conflict));
                            Hold::Conflict
                        }
                        "gap" => {
                            assert_eq!(
                                t.receive(e, &src, 15, terminal("completed")),
                                Err(Hold::Gap)
                            );
                            assert_eq!(t.next(e, terminal("completed")), Err(Hold::Gap));
                            Hold::Gap
                        }
                        "replay" => {
                            assert_eq!(t.receive(e, &src, 12, delta("b")), Err(Hold::Conflict));
                            Hold::Conflict
                        }
                        "short closure" => {
                            t.next(e, terminal("completed")).unwrap();
                            Hold::Gap
                        }
                        "late error" => {
                            t.next(e, terminal("completed")).unwrap();
                            let bad = event(
                                "error",
                                json!({"threadId":"T","turnId":"U","error":error(),"willRetry":true}),
                            );
                            assert_eq!(t.next(e, bad), Err(Hold::Retry));
                            Hold::Retry
                        }
                        _ => {
                            t.next(e, terminal("interrupted")).unwrap();
                            Hold::Incomplete
                        }
                    };
                    let last = t.wire.len() + usize::from(case == "short closure");
                    assert_eq!(t.finish(e, &src, last), Err(reason));
                    unresolved(e);
                    assert!(view(e, "I").has(Fact::Text("a".into())));
                    println!("withheld terminal: {case}");
                });
            }
        }

        #[test]
        fn activity_is_not_start_and_stale_closure_cannot_complete() {
            scenario(|e| {
                let mut t = Trace::begin(e);
                let status = event(
                    "thread/status/changed",
                    json!({"threadId":"T","status":{"type":"active","activeFlags":[]}}),
                );
                t.next(e, status).unwrap();
                let active = view(e, "I");
                assert!(!active.has(Fact::Acknowledged) && !active.has(Fact::Started));
                unresolved(e);
                t.next(e, response(6)).unwrap();
                assert_eq!(t.positions, [8]);
                assert!(!view(e, "I").has(Fact::Started));
                t.next(e, started()).unwrap();
                t.writing(e);
                t.next(e, close(answer("Paths"))).unwrap();
                t.next(e, terminal("completed")).unwrap();
                let mut stale = t.source.clone();
                stale.stream = "unrelated";
                assert_eq!(t.finish(e, &stale, 14), Err(Hold::Binding));
                unresolved(e);
                println!("active alone: no ingests, wrong stream closure: no completion");
            });
        }

        #[test]
        fn wrong_source_never_installs() {
            for key in [
                "assignment",
                "attempt",
                "dispatch",
                "host",
                "generation",
                "stream",
                "principal",
                "account",
                "recipient",
                "intent",
                "connection",
                "body",
            ] {
                scenario(|e| {
                    let mut t = Trace::begin(e);
                    let mut other = t.source.clone();
                    match key {
                        "assignment" => other.target.assignment.push('!'),
                        "attempt" => other.target.attempt.push('!'),
                        "dispatch" => other.target.dispatch.push('!'),
                        "host" => other.target.host_generation += 1,
                        "generation" => other.target.generation += 1,
                        "stream" => other.stream = "pipe-2",
                        "principal" => other.principal = "owner",
                        "account" => other.message.route.account = "person".into(),
                        "recipient" => other.message.route.recipient = "crew".into(),
                        "intent" => other.message.intent.push('!'),
                        "connection" => other.message.route.connection.push('!'),
                        _ => other.message.body.push('!'),
                    }
                    assert_eq!(t.receive(e, &other, 7, response(6)), Err(Hold::Binding));
                    assert_eq!(t.next(e, response(6)), Err(Hold::Binding));
                    assert!(!view(e, "I").has(Fact::Acknowledged));
                    unresolved(e);
                });
            }
            for field in ["threadId", "turnId", "itemId"] {
                scenario(|e| {
                    let mut t = Trace::active(e);
                    t.writing(e);
                    let mut wrong = delta("foreign");
                    wrong["params"][field] = json!("other");
                    assert_eq!(t.next(e, wrong), Err(Hold::Conflict));
                    assert_eq!(t.positions, [7, 8]);
                    unresolved(e);
                });
            }
        }

        #[test]
        fn stop_ack_exit_and_turn_outcome_are_distinct() {
            for result in ["ack only", "interrupted", "failed", "raced"] {
                let effects = scenario(|e| {
                    let mut t = Trace::active(e);
                    let src = t.source.clone();
                    t.writing(e);
                    t.next(e, delta("Path")).unwrap();
                    if result != "failed" {
                        t.stop(e);
                        if result == "raced" {
                            e.stage(&src.target, Step::Exit).unwrap();
                            unresolved(e);
                            t.next(e, close(answer("Path"))).unwrap();
                            t.next(e, terminal("completed")).unwrap();
                        }
                        t.next(e, response(7)).unwrap();
                        assert!(view(e, "I").has(Fact::StopAcknowledged));
                        unresolved(e);
                    }
                    match result {
                        "ack only" => {
                            e.stage(&src.target, Step::Exit).unwrap();
                            assert_eq!(t.finish(e, &src, 13), Err(Hold::Incomplete));
                            unresolved(e);
                        }
                        "raced" => {
                            t.finish(e, &src, 15).unwrap();
                            assert_eq!(t.positions, [7, 8, 12, 15, 13, 14]);
                            let turn = view(e, "I");
                            assert_eq!(turn.answer(), Some("Path"));
                            assert!(turn.has(Fact::Exited) && !turn.has(Fact::Stopped));
                        }
                        "interrupted" => {
                            t.next(e, terminal("interrupted")).unwrap();
                            t.finish(e, &src, 14).unwrap();
                            let turn = view(e, "I");
                            assert!(turn.has(Fact::Stopped) && !turn.has(Fact::Exited));
                            assert!(turn.has(Fact::Text("Path".into())));
                        }
                        _ => {
                            t.next(e, terminal("failed")).unwrap();
                            t.finish(e, &src, 13).unwrap();
                            assert!(view(e, "I").has(Fact::Failed));
                        }
                    }
                    let turn = view(e, "I");
                    assert_eq!(turn.target, Some(src.target));
                    assert!(
                        t.usage.is_empty()
                            && !turn.facts.iter().any(|f| matches!(f, Fact::Usage(_)))
                    );
                    println!("observed {result}, no inferred usage");
                });
                if result == "failed" {
                    assert!(effects.cancels.is_empty());
                } else {
                    assert_eq!(effects.cancels, effects.writes);
                }
            }
        }

        #[test]
        fn reassignment_fences_late_frames_and_stop() {
            let effects = scenario(|e| {
                let mut t = Trace::active(e);
                let src = t.source.clone();
                t.writing(e);
                t.next(e, close(answer("Paths"))).unwrap();
                t.next(e, terminal("completed")).unwrap();
                t.finish(e, &src, 13).unwrap();
                e.stage(&src.target, Step::Exit).unwrap();
                e.stage(
                    &src.target,
                    Step::Reclaim {
                        domain_closed: true,
                        storage_closed: true,
                        detached: true,
                    },
                )
                .unwrap();
                let mut second = src.message.clone();
                second.intent = "J".into();
                second.approval = "P2".into();
                e.evidence.approved = second.clone();
                let new = operation(e, Operation::Submit(second)).target.unwrap();
                assert_ne!(new.assignment, src.target.assignment);
                assert_eq!(new.generation, src.target.generation);
                assert_eq!(new.host_generation, src.target.host_generation);
                e.stage(&new, Step::Claim).unwrap();
                let before = view(e, "J");
                assert_eq!(t.receive(e, &src, 14, delta("late")), Err(Hold::Binding));
                assert_eq!(
                    e.ingest(&src.target, 5, Fact::Failed),
                    Err(EngineHold::Conflict)
                );
                let delayed = operation(
                    e,
                    Operation::Interrupt {
                        intent: "I".into(),
                        target: src.target.clone(),
                        key: "late".into(),
                    },
                );
                assert_eq!(delayed.stops.last().unwrap().outcome, StopDecision::TooLate);
                assert_eq!(delayed.answer(), Some("Paths"));
                let stamp = e.issue();
                assert_eq!(
                    e.exchange(
                        &stamp,
                        Operation::Interrupt {
                            intent: "J".into(),
                            target: src.target,
                            key: "wrong".into()
                        }
                    ),
                    Err(EngineHold::Conflict)
                );
                assert_eq!(view(e, "J"), before);
                println!("same connection and host generations, new claim unchanged by old output and Stop");
            });
            assert!(effects.cancels.is_empty());
        }
    }
}
