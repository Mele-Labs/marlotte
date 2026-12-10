//! The fixture player: a [`Feed`] that plays a script of Fleet messages, one JSON object per line. Besides events
//! and `subscription.gap`, a script holds lines Fleet never sends:
//!
//! - `{"type": "mark", "name": …, "expect": {…}}` names a drawn state at that point;
//! - `{"type": "fixture.disconnect"}` and `{"type": "fixture.reconnect"}` drive the feed's connection;
//! - `{"type": "fixture.press"}`: the person presses Approve;
//! - `{"type": "fixture.reply", "op": …, "reply": {…}}` answers the oldest open call of that op.
//!
//! While disconnected the player holds what it would deliver. After a reconnect, the next line that isn't a mark
//! sends the held messages first, unless that line is a gap: then the gap is delivered in their place, as Fleet does
//! when retention has removed them.

use std::collections::{HashMap, VecDeque};

use serde_json::Value;

use super::wire::{Call, Reply, Streamed};
use super::{Connection, Delivery, Feed};

/// A line the player hands back to whoever drives it, in place of delivering it.
#[derive(Clone, Debug, PartialEq)]
pub enum Cue {
    Mark { name: String, expect: Value },
    Press,
}

enum Line {
    Message(Streamed),
    Mark { name: String, expect: Value },
    Disconnect,
    Reconnect,
    Press,
    Reply { op: String, reply: Reply },
}

pub struct Player {
    lines: VecDeque<Line>,
    delivered: VecDeque<Delivery>,
    connected: bool,
    /// Set by a reconnect until the next line that isn't a mark.
    resuming: bool,
    held: Vec<Delivery>,
    /// Calls sent and not yet answered, oldest first.
    open: VecDeque<Call>,
    /// Each reply given, by idempotency key, so a repeated call gets the same one.
    replies: HashMap<String, Reply>,
}

impl Player {
    pub fn new(script: &str) -> Result<Player, String> {
        let lines = script.lines().enumerate().filter(|(_, text)| !text.trim().is_empty())
            .map(|(at, text)| parse(text).map_err(|why| format!("script line {}: {why}", at + 1)))
            .collect::<Result<_, _>>()?;
        Ok(Player {
            lines,
            delivered: VecDeque::new(),
            connected: true,
            resuming: false,
            held: Vec::new(),
            open: VecDeque::new(),
            replies: HashMap::new(),
        })
    }

    /// Plays lines up to the next cue and returns it; `None` at the end of the script.
    pub fn advance(&mut self) -> Result<Option<Cue>, String> {
        while let Some(line) = self.lines.pop_front() {
            if self.resuming && !matches!(line, Line::Mark { .. }) {
                self.resuming = false;
                self.connected = true;
                let held = std::mem::take(&mut self.held);
                let gap = matches!(line, Line::Message(Streamed::Gap(_)));
                if !gap {
                    self.delivered.extend(held);
                }
                self.delivered.push_back(Delivery::Connection(Connection::Resumed));
            }
            match line {
                Line::Mark { name, expect } => return Ok(Some(Cue::Mark { name, expect })),
                Line::Press => return Ok(Some(Cue::Press)),
                Line::Message(message) => self.deliver(Delivery::Streamed(message)),
                Line::Disconnect => {
                    self.connected = false;
                    self.delivered.push_back(Delivery::Connection(Connection::Interrupted));
                }
                Line::Reconnect => {
                    self.resuming = true;
                    self.delivered.push_back(Delivery::Connection(Connection::Reconnecting));
                }
                Line::Reply { op, reply } => {
                    let at = self.open.iter().position(|call| call.op == op)
                        .ok_or_else(|| format!("the script answers {op}, and no {op} call is open"))?;
                    let call = self.open.remove(at).expect("found above");
                    let key = call.idempotency_key.unwrap_or_default();
                    self.replies.insert(key.clone(), reply.clone());
                    self.deliver(Delivery::Reply { key, reply });
                }
            }
        }
        Ok(None)
    }

    fn deliver(&mut self, delivery: Delivery) {
        match self.connected {
            true => self.delivered.push_back(delivery),
            false => self.held.push(delivery),
        }
    }
}

impl Feed for Player {
    fn poll(&mut self) -> Option<Delivery> {
        self.delivered.pop_front()
    }

    fn call(&mut self, call: Call) {
        let answered = call.idempotency_key.as_ref().and_then(|key| self.replies.get(key).map(|reply| (key.clone(), reply.clone())));
        match answered {
            Some((key, reply)) => self.deliver(Delivery::Reply { key, reply }),
            None => self.open.push_back(call),
        }
    }
}

fn parse(text: &str) -> Result<Line, String> {
    let mut value: Value = serde_json::from_str(text).map_err(|why| why.to_string())?;
    let field = |value: &mut Value, name: &str| value[name].take();
    Ok(match value["type"].as_str().unwrap_or_default() {
        "mark" => Line::Mark {
            name: value["name"].as_str().ok_or("a mark needs a name")?.to_owned(),
            expect: field(&mut value, "expect"),
        },
        "fixture.disconnect" => Line::Disconnect,
        "fixture.reconnect" => Line::Reconnect,
        "fixture.press" => Line::Press,
        "fixture.reply" => Line::Reply {
            op: value["op"].as_str().ok_or("a reply needs an op")?.to_owned(),
            reply: serde_json::from_value(field(&mut value, "reply")).map_err(|why| why.to_string())?,
        },
        _ => Line::Message(Streamed::from_value(value).map_err(|why| why.to_string())?),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fleet::wire::Envelope;

    fn event(id: &str) -> String {
        format!(r#"{{"id":"{id}","cursor":"c_{id}","at":"2026-12-10T14:22:00Z","v":1,"voyage":"v-04","type":"plan.revised","data":{{"revision":3}}}}"#)
    }

    fn ids(player: &mut Player) -> Vec<String> {
        std::iter::from_fn(|| player.poll()).map(|delivery| match delivery {
            Delivery::Streamed(Streamed::Event(Envelope { id, .. })) => id,
            Delivery::Streamed(Streamed::Gap(_)) => "gap".into(),
            Delivery::Connection(connection) => format!("{connection:?}"),
            Delivery::Reply { key, .. } => key,
        }).collect()
    }

    #[test]
    fn a_reconnect_replays_what_was_held_or_reports_a_gap_in_its_place() {
        let gap = r#"{"type":"subscription.gap","data":{"missed_from":"c_2","resume_cursor":"c_9","state":{"runs":[],"steps":[]}}}"#;
        let script = [event("ev_1"), r#"{"type":"fixture.disconnect"}"#.into(), event("ev_2"),
            r#"{"type":"fixture.reconnect"}"#.into(), r#"{"type":"mark","name":"reconnecting"}"#.into(), event("ev_3"),
            r#"{"type":"fixture.disconnect"}"#.into(), event("ev_4"), r#"{"type":"fixture.reconnect"}"#.into(), gap.into()].join("\n");
        let mut player = Player::new(&script).unwrap();
        assert_eq!(player.advance().unwrap(), Some(Cue::Mark { name: "reconnecting".into(), expect: Value::Null }));
        assert_eq!(ids(&mut player), ["ev_1", "Interrupted", "Reconnecting"]);
        assert_eq!(player.advance().unwrap(), None);
        assert_eq!(ids(&mut player), ["ev_2", "Resumed", "ev_3", "Interrupted", "Reconnecting", "Resumed", "gap"]);
    }

    #[test]
    fn a_repeated_call_gets_the_first_reply_and_its_receipt() {
        let reply = r#"{"type":"fixture.reply","op":"approvals.approve","reply":{"ok":true,"result":{},"receipt":{"id":"rc_1","op":"approvals.approve","v":1,"caller":{},"at":"2026-12-10T14:23:00Z"}}}"#;
        let mut player = Player::new(reply).unwrap();
        player.call(Call::approve("ap_1", 3, 1));
        player.advance().unwrap();
        player.call(Call::approve("ap_1", 3, 1));
        let receipts: Vec<_> = std::iter::from_fn(|| player.poll()).map(|delivery| match delivery {
            Delivery::Reply { key, reply } => (key, reply.receipt.id),
            other => panic!("{other:?}"),
        }).collect();
        let first = ("approve:ap_1:3:1".to_owned(), "rc_1".to_owned());
        assert_eq!(receipts, [first.clone(), first]);
    }

    #[test]
    fn a_reply_with_no_open_call_is_a_script_error() {
        let reply = r#"{"type":"fixture.reply","op":"approvals.approve","reply":{"ok":true,"receipt":{"id":"rc_1","op":"approvals.approve","v":1,"caller":{},"at":"2026-12-10T14:23:00Z"}}}"#;
        assert!(Player::new(reply).unwrap().advance().is_err());
    }
}
