//! Owner-only development client. A failed exchange never triggers a retry.
use marlotte_engine_api::interaction::build::*;

pub struct Client<P> {
    port: P,
    scope: String,
    seen: Vec<Receipt>,
}
impl<P: OwnerPort> Client<P> {
    pub fn new(port: P, scope: String) -> Self {
        Self {
            port,
            scope,
            seen: vec![],
        }
    }
    pub fn call(&mut self, request: Request) -> Result<Reply, Refusal> {
        let expected = match &request {
            Request::Read {} => None,
            Request::Import(item) => Some((&item.scope, &item.id, item.head, Operation::Import)),
            Request::Start { scope, id, head } => Some((scope, id, *head, Operation::Start)),
            Request::Approve {
                scope, id, head, ..
            } => Some((scope, id, *head, Operation::Approve)),
        };
        if expected.is_some_and(|(scope, ..)| scope != &self.scope) {
            return Err(Refusal::Scope);
        }
        let intent = expected.map(|(_, id, head, op)| (id.clone(), head, op));
        let importing = match &request {
            Request::Import(item) => Some(item.clone()),
            _ => None,
        };
        let reply = self.port.dispatch(request)?;
        let state = &reply.state;
        if state.scope != self.scope
            || !state.receipts.starts_with(&self.seen)
            || state.head != state.receipts.len() as u64
        {
            return Err(Refusal::Held);
        }
        if importing.is_some() && importing != reply.assignment_return {
            return Err(Refusal::Held);
        }
        match (&reply.assignment_return, state.receipts.last()) {
            (Some(item), Some(r))
                if r.op == Operation::Import
                    && r.id == item.id
                    && item.scope == self.scope
                    && item.head == 2
                    && state.head == 3
                    && r.head == 3
                    && state.approved
                    && state.plan == Some(item.plan) => {}
            (None, _)
                if state.head <= 2 && !state.receipts.iter().any(|r| r.op == Operation::Import) => {
            }
            _ => return Err(Refusal::Held),
        }
        if let Some((id, head, op)) = intent {
            if !state
                .receipts
                .iter()
                .any(|r| r.id == id && r.op == op && r.head.checked_sub(1) == Some(head))
            {
                return Err(Refusal::Held);
            }
        }
        self.seen.clone_from(&state.receipts);
        Ok(reply)
    }
}
