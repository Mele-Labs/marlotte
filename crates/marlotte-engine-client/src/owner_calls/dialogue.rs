//! A single conversation selected by trusted main. Never hand a generic
//! authenticated EngineClient to the window. Errors never imply safe retry.
mod watch;
use super::{call::by_owner, OwnerCalls};
use crate::EngineClient;
use marlotte_engine_api::{Call, Reply};
use serde_json::{json, Value};
use std::time::Duration;
pub use watch::{Wake, Watch};

/// The request shape, recipient and thread are fixed before any message is sent.
pub struct OwnerDialogue {
    client: EngineClient,
    expected: Value,
    open_key: Option<String>,
    thread: Option<String>,
    watch: Option<std::sync::Arc<Watch>>,
}

fn identifier(s: &str, prefix: &str) -> bool {
    s.strip_prefix(prefix).is_some_and(|id| {
        id.len() == 26
            && id
                .bytes()
                .all(|b| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&b))
    })
}
fn verified(op: &str, reply: &Reply) -> bool {
    let r = &reply.receipt;
    if r.op != op
        || r.v != Some(1)
        || !identifier(&r.id, "rc_")
        || !by_owner(r)
        || r.caller.epoch.is_some()
        || r.caller.key_sha256.is_some()
        || r.caller.device.is_some()
        || r.authorization.is_some()
        || r.rule.is_some()
    {
        return false;
    }
    match (&reply.result, &reply.error, reply.ok) {
        (Some(Value::Object(_)), None, true) => r.outcome == "ok",
        (None, Some(error), false) => r.outcome == error.code.as_str(),
        _ => false,
    }
}

impl OwnerDialogue {
    /// Requires an already authenticated client. No credential discovery or fallback.
    pub fn new(
        client: EngineClient,
        ship: &str,
        voyage: &str,
        role: &str,
        binding: &str,
        epoch: u32,
    ) -> Option<Self> {
        OwnerCalls::new(client.clone())?;
        if epoch == 0
            || !identifier(binding, "bd_")
            || [ship, voyage, role].iter().any(|s| {
                s.is_empty()
                    || s.len() > 64
                    || s.starts_with('-')
                    || s.ends_with('-')
                    || !s
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            })
        {
            return None;
        }
        Some(Self {
            client,
            expected: json!({"ship":ship,"voyage":voyage,"role":role,"binding":binding,"epoch":epoch}),
            open_key: None,
            thread: None,
            watch: None,
        })
    }

    fn permits(&self, c: &Call) -> bool {
        if c.v != Some(1) {
            return false;
        }
        let i = &c.input;
        let key = c.idempotency_key.as_deref();
        let ship = &self.expected["ship"];
        let scope = json!({"ship":ship,"voyage":self.expected["voyage"]});
        let draft = |k: &str| {
            k.strip_prefix("draft-").is_some_and(|s| {
                s.len() == 36
                    && s.bytes().enumerate().all(|(i, b)| match i {
                        8 | 13 | 18 | 23 => b == b'-',
                        14 => b == b'4',
                        19 => matches!(b, b'8' | b'9' | b'a' | b'b'),
                        _ => b.is_ascii_hexdigit() && !b.is_ascii_uppercase(),
                    })
            })
        };
        match c.op.as_str() {
            "crew.roles" => key.is_none() && i == &json!({"scope":{"ship":ship}}),
            "threads.open" => {
                key.is_some_and(|k| {
                    self.open_key.as_deref().is_none_or(|known| known == k)
                        && k.strip_prefix("owner-role-v1-").is_some_and(|d| {
                            d.len() == 64 && d.bytes().all(|b| b.is_ascii_hexdigit())
                        })
                }) && i
                    == &json!({"scope":scope,"with":[{"ship":ship,"role":self.expected["role"]}],"subject":"Voyage conversation"})
            }
            _ if self.thread.is_none() => false,
            "threads.list" => key.is_none() && i == &json!({"scope":scope}),
            "threads.read" => {
                key.is_none()
                    && (i == &json!({"thread":self.thread})
                        || i["after"].as_u64().is_some()
                            && i == &json!({"thread":self.thread,"after":i["after"]})
                        || i["key"].as_str().is_some_and(draft)
                            && i == &json!({"thread":self.thread,"key":i["key"]}))
            }
            "threads.post_to_holder" => {
                key.is_some_and(draft)
                    && i["message"]["body"].as_str().is_some_and(|s| {
                        !s.trim().is_empty() && s.len() <= 4096 && !s.contains('\0')
                    })
                    && i == &json!({"expected":self.expected,"message":{"thread":self.thread,"kind":"request","body":i["message"]["body"]}})
            }
            _ => false,
        }
    }

    /// Send once. None means no verified result. Reconcile a pending post
    /// by the original draft key before offering any explicit retry.
    pub async fn send(&mut self, call: Call) -> Option<Reply> {
        if !self.permits(&call) {
            return None;
        }
        let op = call.op.clone();
        if op == "threads.open" {
            self.open_key = call.idempotency_key.clone()
        }
        let reply = tokio::time::timeout(Duration::from_secs(10), self.client.call(call))
            .await
            .ok()?
            .ok()?;
        if !verified(&op, &reply) {
            return None;
        }
        if op == "threads.open" && reply.ok {
            let thread = reply.result.as_ref()?["thread"].as_str()?;
            if !identifier(thread, "th_") || self.thread.as_deref().is_some_and(|id| id != thread) {
                return None;
            }
            self.thread = Some(thread.to_owned())
        }
        Some(reply)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const ID: &str = "bd_00000000000000000000000000";

    #[test]
    fn owner_only_and_one_guarded_recipient() {
        let client = EngineClient::at("unused");
        let route = |client| OwnerDialogue::new(client, "ship", "voyage", "engineer", ID, 2);
        assert!(route(client.clone()).is_none());
        assert!(route(client.clone().with_caller("person:owner")).is_none());
        assert!(route(client.clone().with_owner_token("not valid")).is_none());
        let mut d = route(client.with_owner_token("synthetic")).unwrap();
        let thread = "th_00000000000000000000000000";
        let mut c=Call::new("threads.post_to_holder",json!({"expected":d.expected,"message":{"thread":thread,"kind":"request","body":"Review this"}})).with_idempotency_key("draft-12345678-1234-4000-8000-000000000000");
        c.v = Some(1);
        assert!(!d.permits(&c));
        d.thread = Some(thread.to_owned());
        assert!(d.permits(&c));
        for op in [
            "threads.post",
            "threads.mark_read",
            "authority.decide",
            "crew.bind",
        ] {
            let mut bad = c.clone();
            bad.op = op.to_owned();
            assert!(!d.permits(&bad))
        }
        for path in [
            "/expected/role",
            "/expected/ship",
            "/expected/voyage",
            "/expected/binding",
            "/expected/epoch",
            "/message/thread",
            "/message/body",
            "/message/kind",
        ] {
            let mut bad = c.clone();
            *bad.input.pointer_mut(path).unwrap() = json!("");
            assert!(!d.permits(&bad))
        }
        c.input["message"]["reply_to"] = json!("other");
        assert!(!d.permits(&c));
    }

    #[test]
    fn contradictory_owner_receipts_are_unconfirmed() {
        let good = json!({"ok":true,"result":{},"receipt":{
            "id":"rc_00000000000000000000000000","op":"threads.read","v":1,
            "at":"2026-12-22T00:00:00Z","outcome":"ok","owner_channel":"file",
            "caller":{"kind":"person","id":"owner","via":"socket","authenticated":true}}});
        let check = |x| verified("threads.read", &serde_json::from_value(x).unwrap());
        assert!(check(good.clone()));
        for key in ["epoch", "key_sha256", "device", "binding"] {
            let mut bad = good.clone();
            bad["receipt"]["caller"][key] = if key == "epoch" {
                json!(2)
            } else {
                json!("other")
            };
            assert!(!check(bad))
        }
        for (key, val) in [
            ("authorization", "au_other"),
            ("outcome", "refused"),
            ("owner_channel", "other"),
        ] {
            let mut bad = good.clone();
            bad["receipt"][key] = json!(val);
            assert!(!check(bad))
        }
        let mut bad = good;
        bad["ok"] = json!(false);
        assert!(!check(bad.clone()));
        bad.as_object_mut().unwrap().remove("result");
        bad["error"] = json!({"code":"refused","reason":"holder_changed","message":"Changed"});
        bad["receipt"]["outcome"] = json!("refused");
        assert!(check(bad.clone()));
        bad["receipt"]["outcome"] = json!("forbidden");
        assert!(!check(bad))
    }
}
