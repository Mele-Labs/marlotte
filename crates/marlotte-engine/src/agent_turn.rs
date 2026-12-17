//! Local construction only. The Engine supplies the immutable approval and a
//! separately verified snapshot. Neither the envelope nor a hold grants a send.
//! Release must recheck live authority, reserve exposure and commit audit first.

#![allow(unexpected_cfgs)]
use crate::Clock;
use time::OffsetDateTime;

const MAX_BYTES: usize = 4096;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct Selection<'a> {
    pub(crate) source: &'a str,
    pub(crate) revision: &'a str,
    pub(crate) text: &'a str,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Billing {
    IncludedOnly,
    // 05-S6-F permits existing credits on this one managed connection.
    // Zero micro_usd here excludes a separate metered reservation.
    #[cfg(s6_live)]
    ManagedChatGpt,
    Metered,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct Limits {
    pub(crate) input_bytes: usize,
    pub(crate) output_tokens: u32,
    pub(crate) seconds: u32,
    pub(crate) micro_usd: u64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct Binding<'a> {
    pub(crate) approval: &'a str,
    pub(crate) assignment: &'a str,
    pub(crate) attempt: &'a str,
    pub(crate) purpose: &'a str,
    pub(crate) scope: &'a str,
    pub(crate) grant: &'a str,
    pub(crate) grant_epoch: u64,
    pub(crate) expires: OffsetDateTime,
    pub(crate) connection: &'a str,
    pub(crate) generation: u64,
    pub(crate) account: &'a str,
    pub(crate) organization: &'a str,
    pub(crate) payer: &'a str,
    pub(crate) billing: Billing,
    pub(crate) recipient: &'a str,
    pub(crate) destination: &'a str,
    pub(crate) model: &'a str,
    pub(crate) runtime: &'a str,
    pub(crate) limits: Limits,
    pub(crate) review_attempts: u32,
    pub(crate) review_micro_usd: u64,
    // The first profile permits exactly one direct, unaugmented text request.
    pub(crate) tools: &'a [&'a str],
    pub(crate) additions: &'a [&'a str],
    pub(crate) intermediaries: &'a [&'a str],
    pub(crate) retries: u32,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.trim() == id && !id.chars().any(char::is_control)
}

impl Binding<'_> {
    fn supported(&self) -> bool {
        let ids = [
            self.approval,
            self.assignment,
            self.attempt,
            self.purpose,
            self.scope,
            self.grant,
            self.connection,
            self.account,
            self.organization,
            self.payer,
            self.recipient,
            self.destination,
            self.model,
            self.runtime,
        ];
        ids.into_iter().all(valid_id)
            && self.grant_epoch != 0
            && self.generation != 0
            && (if cfg!(all(
                d3_mounted,
                d3_assignment,
                any(c2_fixture, d3_attended),
                s6_live
            )) {
                self.purpose == "development"
                    && self.tools
                        == [
                            "repository-inspection",
                            "workspace-edit",
                            "development-commands",
                        ]
            } else {
                self.tools.is_empty()
            })
            && self.additions.is_empty()
            && self.intermediaries.is_empty()
            && self.retries == 0
            && self.limits.seconds > 0
            && match self.billing {
                Billing::IncludedOnly => {
                    self.limits.output_tokens > 0 && self.limits.micro_usd == 0
                }
                #[cfg(s6_live)]
                Billing::ManagedChatGpt => {
                    // No provider token cap is asserted in this trial.
                    self.limits.output_tokens == 0
                        && self.limits.seconds == 120
                        && self.payer == "managed-chatgpt"
                        && self.runtime == "codex-app-server"
                        && self.purpose
                            == if cfg!(all(d3_mounted, d3_assignment, any(c2_fixture, d3_attended)))
                            {
                                "development"
                            } else {
                                "conversation"
                            }
                        && self.destination == "direct"
                        && self.recipient == "Codex"
                        && self.limits.micro_usd == 0
                }
                Billing::Metered => self.limits.output_tokens > 0 && self.limits.micro_usd > 0,
            }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Approval<'a> {
    // The Engine must resolve this approval identity to one immutable selection.
    pub(crate) binding: Binding<'a>,
    pub(crate) selected: Selection<'a>,
}

/// Current capacity before this attempt, including the protected review share.
/// This snapshot cannot spend or release a reservation.
#[derive(Clone, Copy)]
pub(crate) struct Capacity {
    pub(crate) attempts: u32,
    pub(crate) micro_usd: u64,
}

impl Capacity {
    fn covers(self, b: &Binding<'_>) -> bool {
        let limit = b.limits.micro_usd;
        b.review_attempts > 0
            && self.attempts > b.review_attempts
            && (limit == 0 || b.review_micro_usd > 0)
            && self
                .micro_usd
                .checked_sub(b.review_micro_usd)
                .is_some_and(|spare| spare >= limit)
    }
}

/// All required facts must be known for this exact attempt. Supply None for
/// incomplete evidence. Restoration requires a new, never-reused grant epoch.
#[derive(Clone, Copy)]
pub(crate) struct Evidence<'a> {
    pub(crate) actual: Binding<'a>,
    // Earliest deadline across grant, route, host and capacity evidence.
    pub(crate) valid_until: OffsetDateTime,
    pub(crate) grant_active: bool,
    pub(crate) eligible: bool,
    pub(crate) sharing: bool,
    pub(crate) host_enforced: bool,
    pub(crate) cost_enforced: bool,
    pub(crate) capacity: Capacity,
    pub(crate) reported_tokens: Option<u64>,
}

pub(crate) struct Envelope<'a> {
    // Local correlation and accounting stay outside the sole payload field.
    approval: &'a Approval<'a>,
    reported_tokens: Option<u64>,
    text: &'a str,
}

#[derive(Debug)]
pub(crate) struct Hold;

pub(crate) fn construct<'a>(
    clock: &dyn Clock,
    selection: Selection<'_>,
    approval: &'a Approval<'a>,
    evidence: Option<Evidence<'_>>,
) -> Result<Envelope<'a>, Hold> {
    let e = evidence.ok_or(Hold)?;
    let b = &approval.binding;
    let now = clock.now();
    if !e.grant_active
        || !e.eligible
        || !e.sharing
        || !e.host_enforced
        || !e.cost_enforced
        || now >= b.expires
        || now >= e.valid_until
        || !b.supported()
        || *b != e.actual
        || !e.capacity.covers(b)
        || selection.text.is_empty()
        || selection.text.len() > MAX_BYTES.min(b.limits.input_bytes)
        || !valid_id(selection.source)
        || !valid_id(selection.revision)
        || selection != approval.selected
    {
        return Err(Hold);
    }

    Ok(Envelope::new(approval, e.reported_tokens))
}

impl<'a> Envelope<'a> {
    fn new(approval: &'a Approval<'a>, reported_tokens: Option<u64>) -> Self {
        #[cfg(test)]
        CONSTRUCTIONS.with(|n| n.set(n.get() + 1));
        Self {
            approval,
            reported_tokens,
            text: approval.selected.text,
        }
    }
}

#[cfg(test)]
thread_local! {
    static CONSTRUCTIONS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ManualClock;
    use time::{macros::datetime, Duration};

    fn fixture() -> (ManualClock, Approval<'static>, Evidence<'static>) {
        let now = datetime!(2026-12-14 12:00 UTC);
        let binding = Binding {
            approval: "approval-1",
            assignment: "assignment-3",
            attempt: "attempt-9",
            purpose: "compare counts",
            scope: "one fictional selection",
            grant: "grant-4",
            grant_epoch: 1,
            expires: now + Duration::minutes(2),
            connection: "connection-8",
            generation: 7,
            account: "subject-2",
            organization: "tenant-5",
            payer: "payer-6",
            billing: Billing::Metered,
            recipient: "recipient-2",
            destination: "direct-3",
            model: "model-4",
            runtime: "build-5",
            limits: Limits {
                input_bytes: MAX_BYTES,
                output_tokens: 32,
                seconds: 60,
                micro_usd: 7,
            },
            review_attempts: 1,
            review_micro_usd: 3,
            tools: &[],
            additions: &[],
            intermediaries: &[],
            retries: 0,
        };
        let selected = Selection {
            source: "fiction",
            revision: "r4",
            text: "Row A: 4\nRow B: 7\nWhich is larger? Cite its row.\n",
        };
        let evidence = Evidence {
            actual: binding,
            valid_until: now + Duration::minutes(1),
            grant_active: true,
            eligible: true,
            sharing: true,
            host_enforced: true,
            cost_enforced: true,
            capacity: Capacity {
                attempts: 2,
                micro_usd: 10,
            },
            reported_tokens: None,
        };
        (
            ManualClock::new(now),
            Approval { binding, selected },
            evidence,
        )
    }

    fn entries() -> usize {
        CONSTRUCTIONS.with(|n| n.get())
    }

    fn held(clock: &dyn Clock, s: Selection<'_>, a: &Approval<'_>, e: Option<Evidence<'_>>) {
        assert_no_construction(|| construct(clock, s, a, e));
    }

    fn assert_no_construction<'a>(decide: impl FnOnce() -> Result<Envelope<'a>, Hold>) {
        let before = entries();
        let result = decide();
        assert_eq!(entries(), before, "constructed on denial");
        assert!(matches!(result, Err(Hold)));
    }

    #[test]
    fn exact_selection_and_attempt_only() {
        let (clock, a, e) = fixture();
        let before = entries();
        let turn = construct(&clock, a.selected, &a, Some(e)).unwrap();
        assert_eq!(entries(), before + 1);
        assert_eq!(turn.text.as_bytes(), a.selected.text.as_bytes());
        assert!(std::ptr::eq(turn.approval, &a));
        assert_eq!(turn.approval.binding.assignment, "assignment-3");
        assert_eq!(turn.approval.binding.attempt, "attempt-9");
        assert_eq!(turn.approval.binding.generation, 7);
        assert_eq!(turn.reported_tokens, None);
    }

    #[test]
    fn missing_or_unusable_evidence_holds_without_fallback() {
        let (clock, a, e) = fixture();
        held(&clock, a.selected, &a, None);
        for denied in [
            Evidence {
                grant_active: false,
                ..e
            },
            Evidence {
                valid_until: clock.now() - Duration::seconds(1),
                ..e
            },
            Evidence {
                eligible: false,
                ..e
            },
            Evidence {
                sharing: false,
                ..e
            },
            Evidence {
                host_enforced: false,
                ..e
            },
            Evidence {
                cost_enforced: false,
                ..e
            },
            Evidence {
                valid_until: clock.now(),
                ..e
            },
        ] {
            held(&clock, a.selected, &a, Some(denied));
        }
        clock.advance(Duration::minutes(2));
        let fresh = Evidence {
            valid_until: clock.now() + Duration::minutes(1),
            ..e
        };
        held(&clock, a.selected, &a, Some(fresh));
    }

    #[test]
    fn every_approved_dimension_is_bound_to_the_actual_turn() {
        let (clock, a, e) = fixture();
        let mismatch = |change: fn(&mut Binding<'static>)| {
            let mut changed = e;
            change(&mut changed.actual);
            held(&clock, a.selected, &a, Some(changed));
        };
        mismatch(|b| b.approval = "other");
        mismatch(|b| b.assignment = "other");
        mismatch(|b| b.attempt = "other");
        mismatch(|b| b.purpose = "other");
        mismatch(|b| b.scope = "other");
        mismatch(|b| b.grant = "other");
        mismatch(|b| b.grant_epoch += 1);
        mismatch(|b| b.expires += Duration::seconds(1));
        mismatch(|b| b.connection = "default");
        mismatch(|b| b.generation += 1);
        mismatch(|b| b.account = "other");
        mismatch(|b| b.organization = "other");
        mismatch(|b| b.payer = "other");
        mismatch(|b| b.billing = Billing::IncludedOnly);
        mismatch(|b| b.recipient = "other");
        mismatch(|b| b.destination = "other");
        mismatch(|b| b.model = "other");
        mismatch(|b| b.runtime = "other");
        mismatch(|b| b.intermediaries = &["gateway"]);
        mismatch(|b| b.additions = &["private draft"]);
        mismatch(|b| b.tools = &["read"]);
        mismatch(|b| b.retries = 1);
        mismatch(|b| b.review_attempts = 2);
        mismatch(|b| b.review_micro_usd = 2);
        mismatch(|b| b.limits.micro_usd = 8);
        mismatch(|b| b.limits.input_bytes = 512);
        mismatch(|b| b.limits.output_tokens = 33);
        mismatch(|b| b.limits.seconds = 61);
    }

    #[test]
    fn matching_unsupported_policies_are_still_denied() {
        let (clock, a, e) = fixture();
        let unsupported = |change: fn(&mut Binding<'static>)| {
            let mut binding = a.binding;
            change(&mut binding);
            let current = Evidence {
                actual: binding,
                ..e
            };
            held(
                &clock,
                a.selected,
                &Approval { binding, ..a },
                Some(current),
            );
        };
        unsupported(|b| b.grant = " ");
        unsupported(|b| b.approval = "");
        unsupported(|b| b.account = " subject");
        unsupported(|b| b.payer = "pay\ner");
        unsupported(|b| b.generation = 0);
        unsupported(|b| b.grant_epoch = 0);
        unsupported(|b| b.retries = 1);
        unsupported(|b| b.intermediaries = &["proxy"]);
        unsupported(|b| b.tools = &["read"]);
        unsupported(|b| b.additions = &["ambient"]);
        unsupported(|b| b.billing = Billing::IncludedOnly);
        unsupported(|b| b.review_attempts = 0);
        unsupported(|b| b.review_micro_usd = 0);
        unsupported(|b| b.review_micro_usd = u64::MAX);
        unsupported(|b| b.limits.seconds = 0);
        unsupported(|b| b.limits.micro_usd = 0);
        unsupported(|b| b.limits.input_bytes = 1);
        unsupported(|b| b.limits.output_tokens = 0);
    }

    #[test]
    fn capacity_excludes_protected_review_even_at_the_boundary() {
        let (clock, a, e) = fixture();
        for capacity in [
            Capacity {
                attempts: 1,
                micro_usd: 10,
            },
            Capacity {
                attempts: 2,
                micro_usd: 9,
            },
            Capacity {
                attempts: 2,
                micro_usd: 0,
            },
        ] {
            held(&clock, a.selected, &a, Some(Evidence { capacity, ..e }));
        }
        let binding = Binding {
            billing: Billing::IncludedOnly,
            limits: Limits {
                micro_usd: 0,
                ..a.binding.limits
            },
            review_micro_usd: 0,
            ..a.binding
        };
        let approved = Approval { binding, ..a };
        let current = Evidence {
            actual: binding,
            capacity: Capacity {
                attempts: 2,
                micro_usd: 0,
            },
            reported_tokens: Some(0),
            ..e
        };
        assert_eq!(
            construct(&clock, a.selected, &approved, Some(current))
                .unwrap()
                .reported_tokens,
            Some(0)
        );
    }

    #[test]
    fn compare_revision_and_every_utf8_byte_without_normalizing() {
        let (clock, a, e) = fixture();
        let full = "é".repeat(MAX_BYTES / 2);
        let selected = Selection {
            text: &full,
            ..a.selected
        };
        let approved = Approval { selected, ..a };
        assert_eq!(
            construct(&clock, selected, &approved, Some(e))
                .unwrap()
                .text
                .len(),
            MAX_BYTES
        );
        let changed = format!("{}è", &full[..MAX_BYTES - 2]);
        for candidate in [
            Selection {
                source: "other",
                ..selected
            },
            Selection {
                revision: "r5",
                ..selected
            },
            Selection {
                text: &changed,
                ..selected
            },
        ] {
            held(&clock, candidate, &approved, Some(e));
        }
        for bad in [
            Selection {
                source: " padded",
                ..selected
            },
            Selection {
                revision: "",
                ..selected
            },
        ] {
            held(&clock, bad, &Approval { selected: bad, ..a }, Some(e));
        }
        let mut a = a;
        let mut e = e;
        a.binding.limits.input_bytes = MAX_BYTES - 1;
        e.actual = a.binding;
        held(&clock, selected, &Approval { selected, ..a }, Some(e));
        a.binding.limits.input_bytes = 1;
        e.actual = a.binding;
        let single = Selection {
            text: "é",
            ..selected
        };
        held(
            &clock,
            single,
            &Approval {
                selected: single,
                ..a
            },
            Some(e),
        );
        a.binding.limits.input_bytes = MAX_BYTES + 1;
        e.actual = a.binding;
        let over = format!("{full}!");
        for text in ["", over.as_str()] {
            let s = Selection { text, ..selected };
            held(&clock, s, &Approval { selected: s, ..a }, Some(e));
        }
        let s = Selection {
            text: "é",
            ..selected
        };
        held(
            &clock,
            Selection {
                text: "e\u{301}",
                ..s
            },
            &Approval { selected: s, ..a },
            Some(e),
        );
    }

    #[test]
    fn restoring_permission_does_not_restore_an_old_approval() {
        let (clock, old, mut current) = fixture();
        current.sharing = false;
        held(&clock, old.selected, &old, Some(current));
        current.actual.grant_epoch += 1;
        current.sharing = true;
        held(&clock, old.selected, &old, Some(current));
        current.actual.approval = "fresh";
        let renewed = Approval {
            binding: current.actual,
            ..old
        };
        let before = entries();
        assert!(construct(&clock, renewed.selected, &renewed, Some(current)).is_ok());
        assert_eq!(entries(), before + 1);
    }

    #[test]
    #[should_panic(expected = "constructed on denial")]
    fn probe_detects_a_discarded_envelope_even_if_the_result_is_a_hold() {
        let (clock, old, mut restored) = fixture();
        restored.actual.grant_epoch += 1;
        assert_no_construction(|| {
            // Deliberately violate ordering, then return the real stale-grant hold.
            let _discarded = Envelope::new(&old, None);
            construct(&clock, old.selected, &old, Some(restored))
        });
    }
}
