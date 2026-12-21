//! Native host only. Resolve an existing two-role conversation from a binding.
//! Do not choose a thread by recency, label or subject. No owner fallback.
#![allow(unexpected_cfgs)]
#[cfg(crew_messaging)]
pub use enabled::*;
#[cfg(crew_messaging)]
mod subscription;
#[cfg(crew_messaging)]
pub use subscription::{EventStop, Opening, Subscription, SubscriptionError};

#[cfg(crew_messaging)]
mod enabled {
    use crate::EngineClient;
    use marlotte_engine_api::{
        Call, CallerKind, ControlMessage, CrewRoles, Cursor, ListRoles, ListThreads, PostMessage,
        ReadThread, Reply, Scope, ThreadPostedData, ThreadScope, ThreadsList, ThreadsPost,
        ThreadsRead, BINDING_HEADER, THREAD_POSTED,
    };
    use sha2::{Digest, Sha256};

    /// From trusted launch state, never renderer input.
    #[derive(Clone)]
    pub struct ThreadTarget {
        pub scope: ThreadScope,
        pub role: String,
        pub peer: String,
        pub binding: String,
        pub epoch: u32,
        /// An existing thread ID, if known. Without one the match must be unique.
        pub thread: Option<String>,
    }

    #[derive(Debug, PartialEq, Eq)]
    pub enum ThreadError {
        InvalidSession,
        Missing,
        Ambiguous,
        WrongThread,
        InvalidKey,
        /// A post may already have committed. Recover using the original key.
        Unconfirmed,
    }

    pub struct BoundThread {
        pub(super) events: super::subscription::Events,
        client: EngineClient,
        target: ThreadTarget,
        role_id: String,
        peer_id: String,
        thread: String,
    }

    impl ThreadTarget {
        async fn checked(&self, client: &EngineClient, call: Call) -> Result<Reply, ThreadError> {
            let op = call.op.clone();
            let v = call.v;
            let digest = call
                .idempotency_key
                .as_ref()
                .map(|k| format!("{:x}", Sha256::digest(k.as_bytes())));
            let reply = tokio::time::timeout(std::time::Duration::from_secs(10), client.call(call))
                .await
                .map_err(|_| ThreadError::Unconfirmed)?
                .map_err(|_| ThreadError::Unconfirmed)?;
            let receipt = &reply.receipt;
            let c = &receipt.caller;
            if receipt.op != op
                || receipt.v != v
                || c.authenticated
                || receipt.owner_channel.is_some()
                || c.kind != CallerKind::Agent
                || c.id != format!("{}@{}", self.role, self.scope.ship)
                || c.binding.as_ref() != Some(&self.binding)
                || c.epoch != Some(self.epoch)
                || (!reply.ok
                    && (c.key_sha256 != digest
                        || reply.result.is_some()
                        || !reply
                            .error
                            .as_ref()
                            .is_some_and(|e| e.code.as_str() == receipt.outcome)))
                || (reply.ok
                    && (reply.result.is_none() || c.key_sha256.is_some() && c.key_sha256 != digest))
                || (reply.ok
                    && (receipt.id.is_empty() || receipt.outcome != "ok" || reply.error.is_some()))
            {
                return Err(ThreadError::Unconfirmed);
            }
            Ok(reply)
        }
    }

    /// One explicit open for a verified pair. Retain the original key and
    /// identical intent for reconciliation if no confirmed receipt arrives.
    pub struct PreparedThread {
        client: EngineClient,
        target: ThreadTarget,
    }
    impl PreparedThread {
        pub async fn open(self, subject: String, key: &str) -> Result<Reply, ThreadError> {
            use marlotte_engine_api::{OpenThread, RoleName, ThreadsOpen, With};
            check_key(key)?;
            let input = OpenThread {
                scope: self.target.scope.clone(),
                subject,
                with: vec![With::Role(RoleName {
                    ship: self.target.scope.ship.clone(),
                    role: self.target.peer.clone(),
                })],
            };
            self.target
                .checked(
                    &self.client,
                    Call::of::<ThreadsOpen>(&input).with_idempotency_key(key.to_owned()),
                )
                .await
        }
    }
    fn check_key(key: &str) -> Result<(), ThreadError> {
        if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(ThreadError::InvalidKey);
        }
        Ok(())
    }

    impl EngineClient {
        async fn verified_parties(
            &self,
            target: &ThreadTarget,
        ) -> Result<(String, String), ThreadError> {
            if !matches!(&self.caller,Some((header,value)) if *header==BINDING_HEADER && !value.is_empty())
                || target.role == target.peer
                || target.epoch == 0
                || target.binding.is_empty()
                || target.scope.voyage.as_deref().is_none_or(str::is_empty)
            {
                return Err(ThreadError::InvalidSession);
            }
            let roles = target
                .checked(
                    self,
                    Call::of::<CrewRoles>(&ListRoles {
                        scope: Some(Scope {
                            ship: target.scope.ship.clone(),
                        }),
                        presets: None,
                    }),
                )
                .await?;
            if roles.error.as_ref().is_some_and(|e| {
                e.details.get("reason").and_then(|v| v.as_str()) == Some("binding_ended")
            }) {
                return Err(ThreadError::InvalidSession);
            }
            let roles = roles
                .into_result::<CrewRoles>()
                .map_err(|_| ThreadError::Unconfirmed)?
                .roles;
            let role = |name: &str| {
                let mut matches = roles
                    .iter()
                    .filter(|r| r.ship == target.scope.ship && r.name == name);
                let row = matches.next().ok_or(ThreadError::Missing)?;
                if matches.next().is_some()
                    || row.role.kind != "role"
                    || !row.role.id.starts_with("cr_")
                {
                    return Err(ThreadError::InvalidSession);
                }
                Ok(row)
            };
            let me = role(&target.role)?;
            if !me
                .holder
                .as_ref()
                .is_some_and(|h| h.binding == target.binding && h.epoch == target.epoch)
            {
                return Err(ThreadError::InvalidSession);
            }
            let role_id = me.role.id.clone();
            let peer_id = role(&target.peer)?.role.id.clone();
            if peer_id == role_id {
                return Err(ThreadError::InvalidSession);
            }
            Ok((role_id, peer_id))
        }

        /// Validate before the host's last Stop check. No mutation here.
        pub async fn prepare_thread(
            &self,
            target: ThreadTarget,
        ) -> Result<PreparedThread, ThreadError> {
            if target.thread.is_some() {
                return Err(ThreadError::WrongThread);
            }
            self.verified_parties(&target).await?;
            Ok(PreparedThread {
                client: self.clone(),
                target,
            })
        }

        /// No mutation, message fetch or read acknowledgement during discovery.
        pub async fn bound_thread(&self, target: ThreadTarget) -> Result<BoundThread, ThreadError> {
            let (role_id, peer_id) = self.verified_parties(&target).await?;
            let listed = target
                .checked(
                    self,
                    Call::of::<ThreadsList>(&ListThreads {
                        scope: Some(target.scope.clone()),
                        unread: None,
                    }),
                )
                .await?
                .into_result::<ThreadsList>()
                .map_err(|_| ThreadError::Unconfirmed)?;
            let mut candidates = listed.threads.into_iter().filter(|t| {
                t.scope == target.scope
                    && t.participants.len() == 2
                    && t.participants.iter().any(|p| p.party == role_id)
                    && t.participants.iter().any(|p| p.party == peer_id)
                    && t.thread.starts_with("th_")
                    && target.thread.as_ref().is_none_or(|id| id == &t.thread)
            });
            let thread = candidates.next().ok_or(ThreadError::Missing)?.thread;
            if candidates.next().is_some() {
                return Err(ThreadError::Ambiguous);
            }
            Ok(BoundThread {
                events: Default::default(),
                client: self.clone(),
                target,
                role_id,
                peer_id,
                thread,
            })
        }
    }

    impl BoundThread {
        /// Launch identity verified at attachment. The selected thread is
        /// returned separately because discovery may have omitted its ID.
        pub fn target(&self) -> &ThreadTarget {
            &self.target
        }

        pub fn thread(&self) -> &str {
            &self.thread
        }
        pub(super) fn holder(&self) -> (&str, u32) {
            (&self.target.binding, self.target.epoch)
        }

        pub fn participants(&self) -> (&str, &str) {
            (&self.role_id, &self.peer_id)
        }

        /// Only the selected thread's metadata. The Engine receipt covers the list operation.
        pub async fn listing(&self) -> Result<Reply, ThreadError> {
            let mut reply = self
                .target
                .checked(
                    &self.client,
                    Call::of::<ThreadsList>(&ListThreads {
                        scope: Some(self.target.scope.clone()),
                        unread: None,
                    }),
                )
                .await?;
            if reply.ok {
                let rows = reply
                    .result
                    .as_mut()
                    .and_then(|v| v.get_mut("threads"))
                    .and_then(|v| v.as_array_mut())
                    .ok_or(ThreadError::Unconfirmed)?;
                rows.retain(|r| r["thread"] == self.thread);
                if rows.len() != 1 {
                    return Err(ThreadError::WrongThread);
                }
            }
            Ok(reply)
        }

        /// First fetch records delivery. No automatic mark-read or retries.
        pub async fn read(&self, input: ReadThread) -> Result<Reply, ThreadError> {
            if input.thread != self.thread {
                return Err(ThreadError::WrongThread);
            }
            self.target
                .checked(&self.client, Call::of::<ThreadsRead>(&input))
                .await
        }

        pub async fn post(&self, input: PostMessage, key: &str) -> Result<Reply, ThreadError> {
            if input.thread != self.thread {
                return Err(ThreadError::WrongThread);
            }
            check_key(key)?;
            self.target
                .checked(
                    &self.client,
                    Call::of::<ThreadsPost>(&input).with_idempotency_key(key),
                )
                .await
        }
    }
    /// A hint is never delivery evidence. Read through the bound route to obtain messages.
    #[derive(Debug, PartialEq, Eq)]
    pub enum ThreadWake {
        Posted(u64),
        CatchUp,
    }

    /// One subscription per active binding and thread. Drop it on Stop or route change.
    /// Global cursors are opaque and distinct from per-thread message sequences.
    pub struct ThreadListener {
        stream: Option<crate::EventStream>,
        thread: String,
        sender: String,
        recipient: String,
        cursor: Option<Cursor>,
    }

    impl BoundThread {
        /// Subscribe before the initial catch-up. On disconnect revalidate the route,
        /// resume from the previous cursor, then catch up from the last consumed message.
        pub async fn listen(&self, cursor: Option<Cursor>) -> Result<ThreadListener, ThreadError> {
            // A route may outlive the connection or a role assignment.
            // Pin the original thread even if discovery was once unambiguous.
            // Check only metadata here. Delivery begins with the caller's
            // catch-up read after the listener is open.
            let mut target = self.target.clone();
            target.thread = Some(self.thread.clone());
            let verified = self.client.bound_thread(target).await?;
            if verified.participants() != self.participants() {
                return Err(ThreadError::WrongThread);
            }
            let stream = tokio::time::timeout(
                std::time::Duration::from_secs(10),
                self.client.events(cursor),
            )
            .await
            .map_err(|_| ThreadError::Unconfirmed)?
            .map_err(|_| ThreadError::Unconfirmed)?;
            Ok(ThreadListener {
                stream: Some(stream),
                thread: self.thread.clone(),
                sender: self.peer_id.clone(),
                recipient: self.role_id.clone(),
                cursor,
            })
        }
    }

    impl ThreadListener {
        pub fn cursor(&self) -> Option<Cursor> {
            self.cursor
        }

        /// No raw event, label, body or credential crosses this boundary.
        pub async fn next_hint(&mut self) -> Result<ThreadWake, ThreadError> {
            loop {
                let stream = self.stream.as_mut().ok_or(ThreadError::InvalidSession)?;
                match stream.next().await {
                    Some(Ok(crate::StreamItem::Control(ControlMessage::Gap(gap)))) => {
                        self.cursor = Some(gap.resume_cursor);
                        return Ok(ThreadWake::CatchUp);
                    }
                    Some(Ok(crate::StreamItem::Event(event))) => {
                        self.cursor = Some(event.cursor);
                        if event.kind != THREAD_POSTED || event.data["thread"] != self.thread {
                            continue;
                        }
                        if event.v != 1 {
                            return Ok(ThreadWake::CatchUp);
                        }
                        let Ok(data) = serde_json::from_value::<ThreadPostedData>(event.data)
                        else {
                            return Ok(ThreadWake::CatchUp);
                        };
                        if data.from == self.recipient {
                            continue;
                        }
                        if data.from != self.sender
                            || data.to.len() != 1
                            || data.to[0] != self.recipient
                            || data.seq == 0
                        {
                            return Ok(ThreadWake::CatchUp);
                        }
                        return Ok(ThreadWake::Posted(data.seq));
                    }
                    Some(Err(crate::ClientError::Closed { code: 1008, .. })) => {
                        self.stream = None;
                        return Err(ThreadError::InvalidSession);
                    }
                    _ => {
                        self.stream = None;
                        return Err(ThreadError::Unconfirmed);
                    }
                }
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::super::SubscriptionError;
        use super::*;
        use std::{sync::Arc, time::Duration};
        use tokio::{net::UnixListener, time::timeout};

        #[tokio::test]
        async fn stop_while_authenticating_does_not_cancel_the_next_attempt() {
            let dir = tempfile::tempdir().unwrap();
            let client = EngineClient::at(dir.path()).with_binding_token("fixture");
            let socket = UnixListener::bind(client.socket_path()).unwrap();
            let route = Arc::new(BoundThread {
                client,
                events: Default::default(),
                target: ThreadTarget {
                    scope: ThreadScope {
                        ship: "test".into(),
                        voyage: Some("test".into()),
                    },
                    role: "engineer".into(),
                    peer: "mate".into(),
                    binding: "fixture".into(),
                    epoch: 1,
                    thread: None,
                },
                role_id: "a".into(),
                peer_id: "b".into(),
                thread: "th_test".into(),
            });
            let first = route.begin_events().unwrap();
            let stop = first.stop_handle();
            let task = tokio::spawn(first.open());
            // Accept the connection but never answer the identity lookup.
            let (_stalled, _) = timeout(Duration::from_secs(2), socket.accept())
                .await
                .unwrap()
                .unwrap();
            assert!(matches!(route.begin_events(), Err(SubscriptionError::Busy)));
            stop.cancel();
            let second = route.begin_events().unwrap();
            stop.cancel();
            assert!(matches!(
                timeout(Duration::from_secs(2), task)
                    .await
                    .unwrap()
                    .unwrap(),
                Err(SubscriptionError::Closed)
            ));
            assert!(matches!(route.begin_events(), Err(SubscriptionError::Busy)));
            drop(second);
            let third = route.begin_events().unwrap();
            route.stop_events();
            assert!(matches!(third.open().await, Err(SubscriptionError::Closed)));
            assert!(route.begin_events().is_ok());
        }
    }
}
