use super::*;
use marlotte_engine::interaction::Cut;

fn with_peer(
    mode: Mode,
    test: impl FnOnce(
        &mut Disposable,
        &ManualClock,
        &rx::Source,
        &RefCell<Option<Peer>>,
        &mut Driver,
        &[u8],
    ),
) {
    let mut rig = Rig::new();
    rig.sink.mode = Some(mode);
    let live = rig.sink.live.clone();
    {
        let mut engine = Disposable::open(
            &rig.dir.path().join("engine"),
            origin(),
            &mut rig.c,
            evidence(),
            &rig.clock,
            &mut rig.sink,
        )
        .unwrap();
        let e = &mut engine;
        let stamp = e.issue();
        let turn = e
            .exchange(&stamp, Operation::Submit(message()))
            .unwrap()
            .turn
            .unwrap();
        let t = turn.target.as_ref().unwrap();
        e.stage(t, Step::Claim).unwrap();
        e.stage(t, Step::Launch).unwrap();
        // Lend the host only for synchronous steps. Stop must access this slot.
        let mut host = live.borrow_mut().take().unwrap();
        let src = source(turn, &host);
        let (mut d, b) = prepare(e, &src, &mut host);
        *live.borrow_mut() = Some(host);
        test(e, &rig.clock, &src, &live, &mut d, &b);
        close_peer(&mut live.borrow_mut().take().unwrap());
    }
    assert_eq!(rig.sink.starts.len(), 1);
    rig.dir.close().unwrap();
}
fn stop(e: &mut Disposable, s: &rx::Source) {
    let stamp = e.issue();
    e.exchange(
        &stamp,
        Operation::Interrupt {
            intent: s.message.intent.clone(),
            target: s.target.clone(),
            key: "K".into(),
        },
    )
    .unwrap();
}

#[test]
fn changed_authority_or_earlier_stop_consumes_no_turn_write() {
    for case in 0..8 {
        with_peer(Mode::Golden, |e, clock, s, live, d, b| {
            assert_eq!(e.stage(&s.target, Step::Release), Err(Hold::Denied));
            let mut changed = b.to_vec();
            changed.push(b' ');
            assert_eq!(
                rx::release(e, s, "T", &changed, |_| panic!()),
                Err(Hold::Invalid)
            );
            match case {
                0 => e.evidence.host_owned = false,
                1 => e.evidence.reservation_intact = false,
                2 => clock.advance(time::Duration::seconds(201)),
                3 => e.evidence.approved.body = NEXT.to_owned(),
                4 => e.evidence.actual.generation += 1,
                5 => e.evidence.submit = false,
                6 => stop(e, s),
                _ => e.revoke().unwrap(),
            }
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            assert!(release(e, s, h, d, b).is_err());
            assert!(rx::setup(e, s, || -> Result<(), Hold> { panic!() }).is_err());
            assert_eq!(h.writes().len(), 6);
            assert!(h.cancel());
        });
    }
}
#[test]
fn possible_exposure_is_consumed_even_without_confirmation() {
    for (mode, cut, n) in [
        (Mode::Short, Cut::None, 7),
        (Mode::Timeout, Cut::None, 7),
        (Mode::Unconfirmed, Cut::None, 7),
        (Mode::Golden, Cut::BeforeWrite, 6),
        (Mode::Golden, Cut::AfterWrite, 7),
    ] {
        with_peer(mode, |e, _, s, live, d, b| {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            e.cut = cut;
            assert_eq!(release(e, s, h, d, b), Err(Hold::Unknown));
            e.cut = Cut::None;
            assert!(rx::release(e, s, "T", b, |_| panic!()).is_err());
            let t = observe(e, "I");
            assert!(t.has(Exposed) && !t.has(Sent) && t.answer().is_none());
            assert_eq!(h.writes().len(), n);
            if n == 7 {
                let writes = h.writes();
                assert_eq!(
                    writes[6].as_slice(),
                    if mode == Mode::Short { &b[..7] } else { b }
                );
            }
            assert!(h.cancel());
        })
    }
}
#[test]
fn actual_prefix_closed_once_and_lost_credit_reconciled() {
    with_peer(Mode::Delayed, |e, _, s, live, d, b| {
        let mut slot = live.borrow_mut();
        let h = slot.as_mut().unwrap();
        release(e, s, h, d, b).unwrap();
        assert!(rx::release(e, s, "T", b, |_| panic!()).is_err());
        read_cut(h, d, 12);
        assert_eq!(d.read(&h.session()).unwrap(), 0);
        assert!(!d.decoded().unwrap().prefix.closed);
        assert_eq!(seal(e, s, h, d, false), Ok((12, 2)));
        let t = observe(e, "I");
        assert!(t.has(Started) && t.answer().is_none());
        assert!(h.deliver());
        assert!(h.close());
        d.finish(&h.session()).unwrap();
        equivalent(h, s, false);
        d.assert_trace(&h.session(), &[8, 8, 13, 14, 15, 16]);
        assert_eq!(seal(e, s, h, d, true), Ok((17, 6)));
        assert_eq!(h.status().covered, 12);
        let committed = observe(e, "I");
        assert_eq!(seal(e, s, h, d, false), Ok((17, 6)));
        assert_eq!(observe(e, "I"), committed);
        assert_eq!(committed.answer(), Some("Path Path "));
        assert!(committed.has(Completed));
        assert_eq!(h.writes().len(), 7);
    })
}
#[test]
fn original_stop_and_racing_terminal_have_different_outcomes() {
    for mode in [Mode::Interrupted, Mode::Raced] {
        with_peer(mode, |e, _, s, live, d, b| {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            release(e, s, h, d, b).unwrap();
            read_cut(h, d, 12);
            assert_eq!(seal(e, s, h, d, false), Ok((12, 3)));
            assert!(!observe(e, "I").has(Text("Path".into())));
            drop(slot);
            stop(e, s);
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            assert!(h.status().stopping);
            assert!(rx::interrupt(e, s, "wrong", || panic!()).is_err());
            interrupt(e, s, h, d, "K").unwrap();
            assert_eq!(rx::interrupt(e, s, "K", || panic!()), Err(Hold::Conflict));
            read_cut(h, d, if mode == Mode::Interrupted { 14 } else { 15 });
            assert!(d.done());
            assert!(h.close());
            d.finish(&h.session()).unwrap();
            let expected: &[usize] = if mode == Mode::Interrupted {
                &[7, 8, 12, 13, 14]
            } else {
                &[7, 8, 12, 15, 13, 14]
            };
            equivalent(h, s, mode == Mode::Interrupted);
            d.assert_trace(&h.session(), expected);
            assert_eq!(
                seal(e, s, h, d, false),
                Ok(if mode == Mode::Interrupted {
                    (14, 5)
                } else {
                    (15, 6)
                })
            );
            let t = observe(e, "I");
            assert!(t.has(StopAcknowledged));
            assert_eq!(t.has(Stopped), mode == Mode::Interrupted);
            assert_eq!(
                t.answer(),
                if mode == Mode::Interrupted {
                    None
                } else {
                    Some("Path")
                }
            );
            assert_eq!(h.writes().len(), 8);
        })
    }
}
#[test]
fn trailing_fault_or_incomplete_end_never_commits() {
    for mode in [Mode::Trailing, Mode::Truncated] {
        with_peer(mode, |e, _, s, live, d, b| {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            release(e, s, h, d, b).unwrap();
            #[cfg(s51_supervised)]
            assert!(h.wait_frames(if mode == Mode::Trailing { 18 } else { 17 }));
            assert!(h.close());
            assert_eq!(
                h.status().last,
                if mode == Mode::Trailing { 18 } else { 17 }
            );
            let read = d.read(&h.session());
            assert!(d.finish(&h.session()).is_err());
            if mode == Mode::Trailing {
                assert_eq!(h.status().closure, Closure::Clean);
                assert_eq!(h.originals().last().unwrap().bytes.as_ref(), b"{\n");
                #[cfg(s51_supervised)]
                assert!(h.exited() && h.exit_code() == Some(0) && h.reclaimed());
                assert!(read.is_err());
            } else {
                assert_eq!(h.status().closure, Closure::Incomplete);
            }
            assert!(seal(e, s, h, d, false).is_err());
            assert_eq!(h.status().covered, 0);
            let t = observe(e, "I");
            assert!(!t.has(Completed) && t.answer().is_none());
        })
    }
}

// Withdrawal can win even after the final bytes and EOF, before acceptance.
#[test]
fn revoked_between_verified_exit_and_commit() {
    with_peer(Mode::Delayed, |e, _, s, live, d, b| {
        {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            release(e, s, h, d, b).unwrap();
            read_cut(h, d, 12);
            assert_eq!(seal(e, s, h, d, false), Ok((12, 2)));
            assert!(h.deliver() && h.close());
            d.finish(&h.session()).unwrap();
            equivalent(h, s, false);
            e.stage(&s.target, Step::Exit).unwrap();
        }
        e.revoke().unwrap();
        let mut slot = live.borrow_mut();
        let h = slot.as_mut().unwrap();
        assert_eq!(seal(e, s, h, d, false), Err(Hold::Denied));
        assert_eq!(h.status().covered, 12);
        let stamp = e.issue();
        assert_eq!(
            e.exchange(
                &stamp,
                Operation::Observe {
                    intent: "I".into(),
                    stop: None
                }
            ),
            Err(Hold::Denied)
        );
        e.evidence.actual.epoch += 1;
        e.evidence.read = true;
        let t = observe(e, "I");
        assert!(
            t.has(ContainmentRequested) && t.has(Started) && !t.resolved() && t.answer().is_none()
        );
        assert_eq!(seal(e, s, h, d, false), Err(Hold::Denied));
        e.stage(&s.target, reclaim()).unwrap();
    });
}

#[test]
fn uncertain_stop_never_repeats_the_callback() {
    with_peer(Mode::Interrupted, |e, _, s, live, d, b| {
        {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            release(e, s, h, d, b).unwrap();
            read_cut(h, d, 12);
            seal(e, s, h, d, false).unwrap();
        }
        stop(e, s);
        let mut slot = live.borrow_mut();
        let h = slot.as_mut().unwrap();
        let result = rx::interrupt(e, s, "K", || {
            d.interrupt(&mut h.session(), "K").unwrap();
            Err(Hold::Unknown)
        });
        assert_eq!(result, Err(Hold::Unknown));
        assert_eq!(rx::interrupt(e, s, "K", || panic!()), Err(Hold::Conflict));
        let pending = observe(e, "I");
        assert!(
            pending.has(StopRequested) && !pending.has(Stopped) && !pending.has(StopAcknowledged)
        );
        read_cut(h, d, 14);
        assert!(h.close());
        d.finish(&h.session()).unwrap();
        equivalent(h, s, true);
        assert_eq!(seal(e, s, h, d, false), Ok((14, 5)));
        let terminal = observe(e, "I");
        assert!(
            terminal.has(Stopped) && terminal.has(StopAcknowledged) && terminal.answer().is_none()
        );
    });
}

#[cfg(s51_supervised)]
#[test]
fn exit_and_deadline_are_not_terminal_evidence() {
    for mode in [Mode::UnexpectedExit, Mode::Deadline] {
        with_peer(mode, |e, _, s, live, d, b| {
            let mut slot = live.borrow_mut();
            let h = slot.as_mut().unwrap();
            release(e, s, h, d, b).unwrap();
            read_cut(h, d, 12);
            seal(e, s, h, d, false).unwrap();
            assert!(h.close() && h.exited() && h.reclaimed());
            assert_eq!(h.deadline_killed(), mode == Mode::Deadline);
            eprintln!(
                "S51 failure {mode:?} deadline_killed={} exit={:?}",
                h.deadline_killed(),
                h.exit_code()
            );
            assert_eq!(
                h.exit_code(),
                if mode == Mode::UnexpectedExit {
                    Some(23)
                } else {
                    None
                }
            );
            assert_eq!(h.status().closure, Closure::Incomplete);
            assert!(d.finish(&h.session()).is_err());
            assert!(seal(e, s, h, d, false).is_err());
            assert_eq!(h.status().covered, 12);
            let t = observe(e, "I");
            assert!(t.has(Started) && !t.resolved() && t.answer().is_none());
            assert!(rx::release(e, s, "T", b, |_| panic!()).is_err());
            assert_eq!(h.writes().len(), 7);
        });
    }
}

#[cfg(s51_supervised)]
#[test]
fn read_only_reopening_after_custody_or_confirmation_loss() {
    for mode in [Mode::Delayed, Mode::Unconfirmed] {
        let mut rig = Rig::new();
        rig.sink.mode = Some(mode);
        let live = rig.sink.live.clone();
        let disk = rig.local();
        let db = rig.dir.path().join("engine");
        let mut proof = evidence();
        let (receipt, src, wire);
        {
            let mut e =
                Disposable::open(&db, origin(), &mut rig.c, proof, &rig.clock, &mut rig.sink)
                    .unwrap();
            let mut client = Conversation::reopen(disk.clone(), &mut e).unwrap();
            client.edit(BODY.into()).unwrap();
            client.send(&mut e, message()).unwrap();
            let t = client.turn().unwrap().clone();
            receipt = t.receipt.clone();
            let target = t.target.as_ref().unwrap();
            e.stage(target, Step::Claim).unwrap();
            e.stage(target, Step::Launch).unwrap();
            let mut host = live.borrow_mut().take().unwrap();
            src = source(t, &host);
            let (mut d, b) = prepare(&mut e, &src, &mut host);
            wire = b;
            let released = release(&mut e, &src, &mut host, &mut d, &wire);
            if mode == Mode::Delayed {
                released.unwrap();
                read_cut(&mut host, &mut d, 12);
                seal(&mut e, &src, &mut host, &d, false).unwrap();
                assert!(host.lose_custody());
                e.stage(&src.target, Step::Lost).unwrap();
                e.evidence.host_owned = false;
                assert!(seal(&mut e, &src, &mut host, &d, false).is_err());
            } else {
                assert_eq!(released, Err(Hold::Unknown));
                assert!(host.cancel());
            }
            close_peer(&mut host);
            assert_eq!(host.writes().len(), 7);
            proof = std::mem::replace(&mut e.evidence, evidence());
        }
        {
            let mut e =
                Disposable::open(&db, origin(), &mut rig.c, proof, &rig.clock, &mut rig.sink)
                    .unwrap();
            let mut client = Conversation::reopen(disk, &mut e).unwrap();
            let t = client.turn().unwrap().clone();
            assert_eq!(t.receipt, receipt);
            assert!(t.has(Exposed) && !t.resolved() && t.answer().is_none());
            assert_eq!(t.has(Lost), mode == Mode::Delayed);
            assert_eq!(t.has(Sent), mode == Mode::Delayed);
            assert_eq!(client.transcript(&mut e).unwrap(), vec![t]);
            assert!(rx::release(&mut e, &src, "T", &wire, |_| panic!()).is_err());
            assert!(e.stage(&src.target, Step::Launch).is_err());
            client.edit(NEXT.into()).unwrap();
            assert_eq!(
                client.submit_draft(&mut e, message().route, "other".into()),
                Err(Hold::Busy)
            );
            assert_eq!(client.draft(), NEXT);
            eprintln!("S51 reopen {mode:?} receipt={receipt} unresolved, no replacement");
        }
        assert_eq!(rig.sink.starts.len(), 1);
        rig.dir.close().unwrap();
    }
}
