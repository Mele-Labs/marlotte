//! Native host only. Resolve an existing two-role conversation from a binding.
//! Do not choose a thread by recency, label or subject. No owner fallback.
#![allow(unexpected_cfgs)]
#[cfg(crew_messaging)]
pub use enabled::*;

#[cfg(crew_messaging)]
mod enabled {
    use crate::EngineClient;
    use marlotte_engine_api::{
        Call, CallerKind, CrewRoles, ListRoles, ListThreads, PostMessage, ReadThread, Reply, Scope,
        ThreadScope, ThreadsList, ThreadsPost, ThreadsRead, BINDING_HEADER,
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

    impl EngineClient {
        /// No mutation, message fetch or read acknowledgement during discovery.
        pub async fn bound_thread(&self, target: ThreadTarget) -> Result<BoundThread, ThreadError> {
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
                .await?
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
                client: self.clone(),
                target,
                role_id,
                peer_id,
                thread,
            })
        }
    }

    impl BoundThread {
        pub fn thread(&self) -> &str {
            &self.thread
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
            if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
                return Err(ThreadError::InvalidKey);
            }
            self.target
                .checked(
                    &self.client,
                    Call::of::<ThreadsPost>(&input).with_idempotency_key(key),
                )
                .await
        }
    }
}
