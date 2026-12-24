//! The owner's words to a crew role, and what was said, in the Engine's field names. Every result
//! has a `state`, as in `pages`. JS names a role, words and an idempotency key, never a thread.
use super::{
    pages::{keyed, told, whole},
    NativeCrew,
};
use marlotte_approvals::enrollment::Role;
use napi_derive::napi;
use serde_json::{json, Value};

/// The Engine's own limit, checked here so that words it would refuse are never sent.
const BODY_MAX: usize = 4096;

fn invalid<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The message is not valid.")
}

fn named(role: &str) -> napi::Result<Role> {
    [Role::FirstMate, Role::Engineer]
        .into_iter()
        .find(|r| r.name() == role)
        .ok_or_else(|| invalid(()))
}

fn sendable(body: &str, key: &str, reply_to: Option<&str>) -> bool {
    !body.trim().is_empty()
        && body.len() <= BODY_MAX
        && keyed(key)
        && reply_to.is_none_or(|id| id.starts_with("ms_") && keyed(id))
}

#[napi]
impl NativeCrew {
    /// `{state: "ok", thread, messages, next_after}`, oldest first. No thread and no messages
    /// before the first one.
    #[napi]
    pub async fn read_conversation(&self, role: String, after: Option<f64>) -> napi::Result<Value> {
        let role = named(&role)?;
        let after = after
            .map(|n| whole(n).ok_or_else(|| invalid(())))
            .transpose()?;
        told(
            self.host.read_conversation(role, after).await,
            |read| match read {
                Some(read) => {
                    json!({ "state": "ok", "thread": read.thread, "messages": read.messages, "next_after": read.next_after })
                }
                None => {
                    json!({ "state": "ok", "thread": null, "messages": [], "next_after": null })
                }
            },
        )
    }

    /// Posts as the owner. `{state: "posted", thread, message, seq}`, `{state: "unknown"}`, or an
    /// outcome that kept nothing. `replyTo` joins a later part of long words to the first.
    #[napi]
    pub async fn post_conversation(
        &self,
        role: String,
        body: String,
        key: String,
        reply_to: Option<String>,
    ) -> napi::Result<Value> {
        let role = named(&role)?;
        if !sendable(&body, &key, reply_to.as_deref()) {
            return Err(invalid(()));
        }
        told(
            self.host.post_conversation(role, body, reply_to, key).await,
            |(thread, posted)| json!({ "state": "posted", "thread": thread, "message": posted.message, "seq": posted.seq }),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_crew_role_and_words_the_engine_would_keep_are_sent() {
        assert_eq!(named("first-mate").unwrap(), Role::FirstMate);
        for role in ["", "owner", "First mate", "first-mate@other"] {
            assert!(named(role).is_err(), "{role}");
        }
        assert!(sendable("Hello", "k-1", None));
        assert!(sendable(&"a".repeat(BODY_MAX), "k-1", Some("ms_1")));
        for (body, key, reply_to) in [
            (" \n", "k-1", None),
            (&"a".repeat(BODY_MAX + 1) as &str, "k-1", None),
            (&"é".repeat(BODY_MAX / 2 + 1), "k-1", None),
            ("Hello", "", None),
            ("Hello", "k 1", None),
            ("Hello", "k-1", Some("th_1")),
            ("Hello", "k-1", Some("ms_ 1")),
        ] {
            assert!(!sendable(body, key, reply_to), "{key} {reply_to:?}");
        }
    }
}
