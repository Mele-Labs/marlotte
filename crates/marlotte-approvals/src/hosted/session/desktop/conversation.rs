//! The owner's side of their one conversation with a crew role, on the thread between the two of
//! them. The caller names a role, words and an idempotency key. It never names a thread, a Ship or
//! a credential, and nothing here speaks as the role: the role answers under its own binding.
use super::{DesktopHost, PageError};
use crate::enrollment::Role;
use marlotte_engine_api::{
    CrewRoles, ErrorCode, ListRoles, ListThreads, MessageKind, OpenThread, PostMessage, Posted,
    ReadThread, RoleName, Scope, ThreadMessages, ThreadScope, ThreadShown, ThreadsList,
    ThreadsOpen, ThreadsPost, ThreadsRead, With, OWNER_PARTY,
};

const PAGE: u32 = 200;

/// The oldest thread of this Ship, outside any Voyage, that is this conversation and nobody else's.
fn conversation(threads: Vec<ThreadShown>, ship: &str, role: &str, subject: &str) -> Option<String> {
    threads
        .into_iter()
        .filter(|t| t.scope.ship == ship && t.scope.voyage.is_none() && t.subject == subject)
        .filter(|t| {
            t.participants.len() == 2
                && [OWNER_PARTY, role]
                    .iter()
                    .all(|party| t.participants.iter().any(|p| p.party == *party))
        })
        .min_by(|a, b| (&a.opened_at, &a.thread).cmp(&(&b.opened_at, &b.thread)))
        .map(|t| t.thread)
}

impl DesktopHost {
    fn ship_wide(&self) -> ThreadScope {
        ThreadScope {
            ship: self.app.ship.clone(),
            voyage: None,
        }
    }

    /// None before the first message. Looked up each time, because the Engine forgets the key that
    /// opened a thread long before it forgets the thread.
    async fn conversation_with(&self, role: Role) -> Result<Option<String>, PageError> {
        let scope = Scope {
            ship: self.app.ship.clone(),
        };
        let roles = self
            .read_page_op::<CrewRoles>(ListRoles {
                scope: Some(scope),
                presets: None,
            })
            .await?;
        let party = roles
            .roles
            .into_iter()
            .find(|r| r.ship == self.app.ship && r.name == role.name())
            .ok_or(PageError::Refused {
                code: ErrorCode::NotFound,
            })?
            .role
            .id;
        let listed = self
            .read_page_op::<ThreadsList>(ListThreads {
                unread: None,
                scope: Some(self.ship_wide()),
            })
            .await?;
        Ok(conversation(
            listed.threads,
            &self.app.ship,
            &party,
            &subject(role),
        ))
    }

    /// One page of what was said, oldest first. None when nothing has been.
    pub async fn read_conversation(
        &self,
        role: Role,
        after: Option<u64>,
    ) -> Result<Option<ThreadMessages>, PageError> {
        let Some(thread) = self.conversation_with(role).await? else {
            return Ok(None);
        };
        let read = self
            .read_page_op::<ThreadsRead>(ReadThread {
                thread: thread.clone(),
                after,
                limit: Some(PAGE),
                key: None,
            })
            .await?;
        if read.thread == thread {
            Ok(Some(read))
        } else {
            Err(PageError::Unavailable)
        }
    }

    /// The owner's words, with the thread they are now in. `Unknown` may have been kept: only the
    /// same words under the same key may be sent again, and the Engine then keeps them once.
    pub async fn post_conversation(
        &self,
        role: Role,
        body: String,
        reply_to: Option<String>,
        key: String,
    ) -> Result<(String, Posted), PageError> {
        let thread = match self.conversation_with(role).await? {
            Some(thread) => thread,
            None => self.open_conversation(role).await?,
        };
        self.verify().map_err(|_| PageError::Unavailable)?;
        let posted = self
            .send_page::<ThreadsPost>(
                &PostMessage {
                    thread: thread.clone(),
                    kind: MessageKind::Message,
                    body,
                    refs: Vec::new(),
                    reply_to,
                    corrects: None,
                },
                Some(key),
            )
            .await?;
        if posted.message.starts_with("ms_") && posted.seq > 0 {
            Ok((thread, posted))
        } else {
            Err(PageError::Unknown)
        }
    }

    /// Nothing the owner wrote is in it yet, so an unknown outcome has lost nothing. The key is
    /// fixed, so asking again finds the same thread.
    async fn open_conversation(&self, role: Role) -> Result<String, PageError> {
        let ship = self.app.ship.clone();
        let key = format!("conversation-{ship}-{}", role.name());
        let opened = self
            .send_page::<ThreadsOpen>(
                &OpenThread {
                    with: vec![With::Role(RoleName {
                        ship,
                        role: role.name().into(),
                    })],
                    subject: subject(role),
                    scope: self.ship_wide(),
                },
                Some(key),
            )
            .await
            .map_err(|error| match error {
                PageError::Unknown => PageError::Unavailable,
                error => error,
            })?;
        if opened.thread.starts_with("th_") {
            Ok(opened.thread)
        } else {
            Err(PageError::Unavailable)
        }
    }
}

fn subject(role: Role) -> String {
    format!("Conversation with {}", role.title())
}

#[cfg(test)]
mod tests;
