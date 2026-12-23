//! Disposable desktop only. These two operations exist solely in the Engine
//! test harness. Never fall back to a sequence of grants after a failed check.
use super::*;
use marlotte_engine_api::{Operation, Permission};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

struct Preview;
impl Operation for Preview {
    const NAME: &'static str = "authority.preview_messaging_limit";
    const V: u32 = 1;
    const PERMISSION: Option<Permission> = None;
    const MUTATING: bool = false;
    type Input = Value;
    type Output = Value;
}

pub(super) struct Confirm;
impl Operation for Confirm {
    const NAME: &'static str = "authority.limit_to_messaging";
    const V: u32 = 1;
    const PERMISSION: Option<Permission> = None;
    const MUTATING: bool = true;
    type Input = Value;
    type Output = Value;
}

fn expected(plan: &Limits) -> Value {
    let mut rows: Vec<_> = plan.changes.iter().map(|rule| json!({
        "capability":rule.capability, "scope":rule.scope, "mode":"prohibited", "source":"owner",
        "parent":null,"delegable":false,"held":false,"expired":false,"known":true,
        "not_after":null,"conditions":null
    })).collect();
    rows.push(
        json!({"capability":"threads","scope":"ship:fixture","mode":"automatic",
        "source":"default","new":true,"delegable":false,"held":false,"expired":false,"known":true}),
    );
    // The Engine's order: by text, every object's keys sorted, whatever serde_json features this build has.
    rows.iter_mut().for_each(Value::sort_all_objects);
    rows.sort_by_cached_key(Value::to_string);
    Value::Array(rows)
}

impl Window {
    pub async fn review_atomic_limits(&mut self, role: Role) -> Result<Limits, Outcome> {
        self.dismiss();
        if self.client.ship != "fixture" {
            return Err(Outcome::ReviewRequired);
        }
        let mut plan = self.restrictions(role).await?;
        if plan.applied != 0 {
            return Err(Outcome::ReviewRequired);
        }
        let (shown, _) = self
            .client
            .call::<Preview>(&json!({"role":plan.id}), None)
            .await?;
        let proposal = &shown["proposal"];
        let before = &proposal["before"];
        let after = expected(&plan);
        // Same canonical subject as the Engine. Reject an altered projection
        // even when its pin still matches an earlier, legitimate preview.
        let mut subject = json!({"input":proposal,"op":"subject","v":1});
        subject.sort_all_objects();
        let pin = format!("{:x}", Sha256::digest(subject.to_string().as_bytes()));
        if shown["role"] != plan.id
            || shown["title"] != role.title()
            || shown.get("blocked") != Some(&Value::Null)
            || shown["pin"] != pin
            || proposal["version"] != 1
            || proposal["role"] != plan.id
            || proposal["title"] != role.title()
            || before["role"] != plan.id
            || before["name"] != role.name()
            || before["ship"] != "fixture"
            || proposal["after"] != after
        {
            return Err(Outcome::ReviewRequired);
        }
        plan.atomic = Some((pin, after));
        Ok(plan)
    }
}
