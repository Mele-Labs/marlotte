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
            Request::Assign { .. }
            | Request::Grant { .. }
            | Request::Dispatch { .. }
            | Request::Revoke { .. } => {
                let (scope, id, head, _, op) = request.binding().ok_or(Refusal::Invalid)?;
                Some((scope, id, head, op))
            }
            Request::Import(item) => Some((
                item.scope.as_str(),
                item.id.as_str(),
                item.head,
                Operation::Import,
            )),
            Request::Start { scope, id, head } => {
                Some((scope.as_str(), id.as_str(), *head, Operation::Start))
            }
            Request::Approve {
                scope, id, head, ..
            } => Some((scope.as_str(), id.as_str(), *head, Operation::Approve)),
        };
        if expected.is_some_and(|(scope, ..)| scope != &self.scope) {
            return Err(Refusal::Scope);
        }
        let intent = expected.map(|(_, id, head, op)| (id.to_owned(), head, op));
        let importing = match &request {
            Request::Import(item) => Some(item.clone()),
            _ => None,
        };
        let target = request.binding().map(|b| b.3.clone());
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
        match (&reply.assignment_return, state.receipts.get(2)) {
            (Some(item), Some(r))
                if r.op == Operation::Import
                    && r.id == item.id
                    && item.scope == self.scope
                    && item.head == 2
                    && state.head >= 3
                    && r.head == 3
                    && state.approved
                    && state.plan == Some(item.plan) => {}
            (None, _)
                if state.head <= 2 && !state.receipts.iter().any(|r| r.op == Operation::Import) => {
            }
            _ => return Err(Refusal::Held),
        }
        if let Some(view) = &reply.followup {
            let item = reply.assignment_return.as_ref().ok_or(Refusal::Held)?;
            let valid = matches!(
                (state.head, view.phase),
                (3, Phase::Available)
                    | (4, Phase::Assigned)
                    | (5, Phase::Granted | Phase::Expired)
                    | (6, Phase::Revoked | Phase::Unknown)
                    | (7, Phase::Returned)
            );
            if let Some(reason) = &view.reason {
                let assigned = state.receipts.get(3).ok_or(Refusal::Held)?;
                if reason.trim().is_empty()
                    || assigned.op != Operation::Assign
                    || assigned.head != 4
                    || !valid_id(&assigned.id)
                    || state.receipts[..3].iter().any(|r| r.id == assigned.id)
                {
                    return Err(Refusal::Held);
                }
            }
            if !valid
                || view.verified
                || view.result.is_some() != (state.head == 7)
                || view.target.is_some() != (state.head >= 4)
                || target.is_some() && target != view.target
                || view.target.as_ref().is_some_and(|t| {
                    t.import_id != item.id
                        || t.input_digest != item.input_digest
                        || !view.choices.contains(t)
                })
                || view.grant_id.as_ref() != state.receipts.get(4).map(|r| &r.id)
                || state.head == 7
                    && (state.receipts[6].op != Operation::Result
                        || state.receipts[6].id != state.receipts[5].id)
            {
                return Err(Refusal::Held);
            }
        } else if target.is_some() || state.head > 3 {
            return Err(Refusal::Held);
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
