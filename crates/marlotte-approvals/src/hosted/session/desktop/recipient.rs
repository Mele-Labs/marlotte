//! Bound A-013 recipients. This authenticated snapshot checks the exact
//! standing-rule set. It cannot prove process confinement, one-time grants
//! or what the rules will be at delivery. Posting still pins the holder.
use crate::{enrollment::Role, native::NON_THREAD_DEFAULTS, Outcome};
use marlotte_engine_api::{Mode, RosterEntry, RosterList, RosterState};
use std::collections::HashSet;

fn restricted(row: &RosterEntry, role: Role) -> bool {
    let Some(rules) = &row.rules else {
        return false;
    };
    let mut expected = HashSet::from(NON_THREAD_DEFAULTS);
    expected.insert("threads");
    if role == Role::FirstMate {
        expected.insert("narrative.write");
    }
    let ship = format!("ship:{}", row.ship);
    for rule in rules {
        if rule.held
            || rule.expired
            || !expected.remove(rule.capability.as_str())
            || rule.scope
                != if rule.capability == "app.settings" {
                    "app"
                } else {
                    ship.as_str()
                }
            || rule.mode
                != if rule.capability == "threads" {
                    Mode::Automatic
                } else {
                    Mode::Prohibited
                }
        {
            return false;
        }
    }
    expected.is_empty()
}

pub(super) fn recipient(
    ship: &str,
    role: Role,
    roster: &RosterList,
) -> Result<(String, String, u32, String), Outcome> {
    let mut ids = HashSet::new();
    let mut names = HashSet::new();
    let mut holders = HashSet::new();
    for row in &roster.roles {
        if row.ship != ship
            || !ids.insert(&row.role.id)
            || !names.insert(&row.name)
            || row
                .holder
                .as_ref()
                .is_some_and(|h| !holders.insert(&h.binding))
        {
            return Err(Outcome::Changed);
        }
    }
    let row = roster
        .roles
        .iter()
        .find(|row| row.name == role.name())
        .ok_or(Outcome::Changed)?;
    let holder = row.holder.as_ref().ok_or(Outcome::Changed)?;
    let id = |s: &str, prefix: &str| {
        s.strip_prefix(prefix).is_some_and(|tail| {
            tail.len() == 26
                && tail
                    .bytes()
                    .all(|b| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&b))
        })
    };
    if row.role.kind != "role"
        || row.role.title.as_deref() != Some(role.title())
        || !id(&row.role.id, "cr_")
        || !id(&holder.binding, "bd_")
        || holder.epoch == 0
        || holder.since.is_empty()
        || row.waiting_for_approval
        || !matches!(
            (&row.state, row.listening),
            (RosterState::Listening, true) | (RosterState::NotListening, false)
        )
    {
        return Err(Outcome::Changed);
    }
    if !restricted(row, role) {
        return Err(Outcome::ReviewRequired);
    }
    Ok((
        row.role.id.clone(),
        holder.binding.clone(),
        holder.epoch,
        holder.since.clone(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use marlotte_engine_api::RosterRule;
    use serde_json::json;

    fn fixture(role: Role) -> RosterList {
        let mut rules = Vec::new();
        for cap in NON_THREAD_DEFAULTS
            .into_iter()
            .chain(["threads"])
            .chain((role == Role::FirstMate).then_some("narrative.write"))
        {
            rules.push(RosterRule {
                capability: cap.into(),
                scope: if cap == "app.settings" {
                    "app"
                } else {
                    "ship:demo"
                }
                .into(),
                mode: if cap == "threads" {
                    Mode::Automatic
                } else {
                    Mode::Prohibited
                },
                held: false,
                expired: false,
            });
        }
        serde_json::from_value(json!({"as_of":"now","roles":[{
            "role":{"kind":"role","id":"cr_00000000000000000000000001","title":role.title()},
            "name":role.name(),"ship":"demo","state":"not_listening","listening":false,"waiting_for_approval":false,
            "holder":{"binding":"bd_00000000000000000000000002","epoch":2,"since":"now","provider":"test","harness":"test","label":"test"},
            "rules":rules
        }]})).unwrap()
    }

    #[test]
    fn requires_all_standing_denials_and_only_automatic_threads() {
        for role in [Role::Engineer, Role::FirstMate] {
            let mut roster = fixture(role);
            assert_eq!(recipient("demo", role, &roster).unwrap().2, 2);
            let rules = roster.roles[0].rules.take().unwrap();
            assert_eq!(
                recipient("demo", role, &roster),
                Err(Outcome::ReviewRequired)
            );
            for index in 0..rules.len() {
                for fault in 0..6 {
                    let mut bad = rules.clone();
                    match fault {
                        0 => {
                            bad.remove(index);
                        }
                        1 => bad.push(rules[index].clone()),
                        2 => bad[index].held = true,
                        3 => bad[index].expired = true,
                        4 => bad[index].scope = "ship:other".into(),
                        _ => {
                            bad[index].mode = if rules[index].capability == "threads" {
                                Mode::Prohibited
                            } else {
                                Mode::Automatic
                            }
                        }
                    }
                    roster.roles[0].rules = Some(bad);
                    assert_eq!(
                        recipient("demo", role, &roster),
                        Err(Outcome::ReviewRequired)
                    );
                }
            }
        }
    }

    #[test]
    fn only_one_unambiguous_bound_recipient_in_the_enrolled_ship() {
        let role = Role::Engineer;
        let mut roster = fixture(role);
        assert!(recipient("elsewhere", role, &roster).is_err());
        assert!(recipient("demo", Role::FirstMate, &roster).is_err());
        roster.roles.push(roster.roles[0].clone());
        assert!(recipient("demo", role, &roster).is_err());
        roster.roles.pop();
        roster.roles[0].waiting_for_approval = true;
        assert!(recipient("demo", role, &roster).is_err());
        roster.roles[0].waiting_for_approval = false;
        roster.roles[0].state = RosterState::Listening;
        assert!(recipient("demo", role, &roster).is_err());
        roster.roles[0].listening = true;
        assert!(recipient("demo", role, &roster).is_ok());
        roster.roles[0].holder = None;
        assert!(recipient("demo", role, &roster).is_err());
    }
}
