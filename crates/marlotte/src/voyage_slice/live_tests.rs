//! The live output, run receipt and action card as the Lab mounts them, driven as a person drives them.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use gpui::{div, point, px, size, AnyView, Bounds, Context, Entity, Modifiers, Pixels, Role, ScrollDelta, ScrollEvent, TestAppContext, VisualTestContext, Window};

use super::*;
use crate::design_lab::LabScope;
use crate::labels::{label_root, Drawn, LabelBook};
use crate::shared_states::tab_root;
use crate::theme;
use crate::theme::tests::scratch;
use crate::voyage_row_fixture::load_fonts;
use crate::voyage_slice::at_mark;
use crate::voyage_slice::lab::{action_card_specimen, presence_card_specimen, run_receipt_specimen, ActionSpecimen, LiveSpecimen};

struct Root(AnyView);

impl Render for Root {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        label_root(tab_root(div().size_full().child(self.0.clone())))
    }
}

struct Mounted {
    cx: VisualTestContext,
    view: AnyView,
    dir: PathBuf,
}

/// A specimen in a window 1024 points wide.
fn mount(name: &str, build: impl FnOnce(&mut Window, &mut App) -> AnyView + 'static) -> Mounted {
    let mut cx = TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()));
    let dir = scratch(name);
    cx.update(|cx| {
        theme::init(&dir, cx).unwrap();
        load_fonts(cx).unwrap();
    });
    let window = cx.add_window(move |window, cx| Root(build(window, cx)));
    let view = window.read_with(&cx, |root, _| root.0.clone()).unwrap();
    let cx = VisualTestContext::from_window(window.into(), &cx);
    cx.simulate_resize(size(px(1024.), px(800.)));
    cx.run_until_parked();
    Mounted { cx, view, dir }
}

impl Mounted {
    fn drawn(&mut self) -> Vec<Drawn> {
        self.cx.update(|window, cx| cx.global::<LabelBook>().drawn(window.window_handle().window_id()).to_vec())
    }

    fn find(&mut self, role: Role, name: &str) -> Option<Drawn> {
        self.drawn().into_iter().find(|drawn| drawn.role == role && drawn.name == name)
    }

    fn entity<V: 'static>(&self) -> Entity<V> {
        self.view.clone().downcast::<V>().unwrap_or_else(|_| panic!("the specimen's view"))
    }

    fn click(&mut self, at: Bounds<Pixels>) {
        self.cx.simulate_click(at.center(), Modifiers::none());
        self.cx.run_until_parked();
    }

    /// The tooltip hovering `at` shows.
    fn tip(&mut self, at: Bounds<Pixels>) -> String {
        self.cx.simulate_mouse_move(at.center(), None, Modifiers::none());
        self.cx.executor().advance_clock(Duration::from_secs(2));
        self.cx.run_until_parked();
        let tip = self.drawn().into_iter().find(|drawn| drawn.role == Role::Tooltip).expect("hovering shows the tooltip");
        tip.name.to_string()
    }
}

impl Drop for Mounted {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

#[test]
fn elapsed_and_durations_are_worked_out_from_fleets_times() {
    assert_eq!(elapsed("2026-12-10T14:22:00Z", "2026-12-10T14:22:07Z").as_deref(), Some("7s"));
    assert_eq!(elapsed("2026-12-10T14:22:00Z", "2026-12-10T14:23:05Z").as_deref(), Some("1m 05s"));
    assert_eq!(elapsed("2026-12-10T23:59:50Z", "2026-12-11T00:00:10Z").as_deref(), Some("20s"), "across midnight");
    assert_eq!(elapsed("2026-12-10T14:22:09Z", "2026-12-10T14:22:00Z").as_deref(), Some("0s"), "never below none");
    assert_eq!(elapsed("not a time", "2026-12-10T14:22:00Z"), None);
    assert_eq!(duration(9_400), "9.4s");
    assert_eq!(duration(65_000), "1m 05s");
    assert_eq!(paused_words(0), "Paused · Jump to latest ↓");
    assert_eq!(paused_words(1), "Paused · 1 new line ↓");
    assert_eq!(paused_words(14), "Paused · 14 new lines ↓");
}

#[test]
fn the_status_line_says_each_run_state_in_words_from_fleets_times() {
    // The words, then the count drawn after them, which stays out of the status's name.
    let words = |mark: &str| run_status(&at_mark(mark), None).map(|(_, words, count, tone)| (words, count, tone));
    let counted = |words: &str, count: &str, tone| Some((words.to_owned(), Some(count.to_owned()), tone));
    let said = |words: &str, tone| Some((words.to_owned(), None, tone));
    assert_eq!(words("presence-none"), None, "no run yet");
    assert_eq!(words("queued"), said("Queued", "ink-secondary"));
    assert_eq!(words("executing"), counted("Running", "10s", "execution"));
    assert_eq!(words("rest"), counted("Streaming", "25s", "execution"));
    assert_eq!(words("interrupted"), said("Interrupted · last update 14:22:39", "attention"));
    assert_eq!(words("reconnecting"), said("Reconnecting… · last update 14:22:39", "attention"));
    assert_eq!(words("gap"), counted("Streaming", "52s", "execution"));
    assert_eq!(words("unresolved"), said("Outcome not known yet. Fleet is checking.", "attention"));
    let shape = |mark: &str| run_status(&at_mark(mark), None).map(|(shape, ..)| shape);
    assert_eq!(shape("unresolved"), Some(Glyph::Waiting), "unresolved waits on Fleet, as interrupted does");
    for ended in ["failed", "cancelled", "receipt"] {
        assert_eq!(words(ended), None, "the receipt says how the run ended at {ended}");
    }
}

/// The log's accessible name, after its run.
const LOG: &str = "Live output, Contrast and focus checks";

/// The live output at the gap mark in a frame too short for its lines, following.
fn live(name: &str) -> Mounted {
    mount(name, |_, cx| {
        let follow = Follow::new(cx);
        cx.new(|_| LiveSpecimen::new(at_mark("gap"), follow, Some(px(112.)))).into()
    })
}

#[test]
fn the_output_follows_its_newest_line_and_holds_the_readers_place_while_paused() {
    let mut lab = live("live-follow");
    let specimen = lab.entity::<LiveSpecimen>();
    let follow = lab.cx.update(|_, cx| specimen.read(cx).follow.clone());
    let at_bottom = |follow: &Follow| follow.scroll().offset().y == -follow.scroll().max_offset().y;
    assert!(follow.scroll().max_offset().y > px(0.), "the frame is too short for every line");
    assert!(at_bottom(&follow) && !follow.is_paused(), "it starts on the newest line");
    assert!(lab.find(Role::Region, "Live verification").is_some());
    assert!(lab.find(Role::Splitter, "Some output wasn't kept. Showing the current state.").is_some(), "the gap is marked");

    // Scrolling up pauses it.
    let output = lab.find(Role::Log, LOG).expect("the lines are a log").bounds;
    lab.cx.simulate_event(ScrollEvent { position: output.center(), delta: ScrollDelta::Pixels(point(px(0.), px(40.))), ..Default::default() });
    lab.cx.run_until_parked();
    assert!(follow.is_paused(), "scrolling away from the newest line pauses");
    let held = follow.scroll().offset().y;
    assert!(lab.find(Role::Button, "Paused · Jump to latest ↓").is_some());

    // A line arrives: the place holds and the control counts it.
    lab.cx.update(|_, cx| specimen.update(cx, |specimen, cx| {
        specimen.slice.run.lines.push(Line { seq: 99, check: "test_late".into(), result: LineResult::Ok, text: "test_late ... ok".into() });
        cx.notify();
    }));
    lab.cx.run_until_parked();
    assert_eq!(follow.scroll().offset().y, held, "the reading position holds while lines arrive");
    let resume = lab.find(Role::Button, "Paused · 1 new line ↓").expect("the control counts what arrived").bounds;

    // Pressing it follows again, on the newest line.
    lab.click(resume);
    assert!(!follow.is_paused());
    assert!(at_bottom(&follow), "following again scrolls to the newest line");
    assert!(lab.find(Role::Button, "Paused · 1 new line ↓").is_none());
}

#[test]
fn scrolling_back_to_the_newest_line_follows_again() {
    let mut lab = live("live-scroll-back");
    let specimen = lab.entity::<LiveSpecimen>();
    let follow = lab.cx.update(|_, cx| specimen.read(cx).follow.clone());
    let output = lab.find(Role::Log, LOG).unwrap().bounds;
    let scroll = |lab: &mut Mounted, by: f32| {
        lab.cx.simulate_event(ScrollEvent { position: output.center(), delta: ScrollDelta::Pixels(point(px(0.), px(by))), ..Default::default() });
        lab.cx.run_until_parked();
    };
    scroll(&mut lab, 40.);
    assert!(follow.is_paused());
    scroll(&mut lab, -400.);
    assert!(!follow.is_paused(), "back on the newest line, it follows");
}

#[test]
fn the_log_is_a_tab_stop_that_scrolls_by_key() {
    let mut lab = live("live-keys");
    let specimen = lab.entity::<LiveSpecimen>();
    let follow = lab.cx.update(|_, cx| specimen.read(cx).follow.clone());
    let press = |lab: &mut Mounted, key: &str| {
        lab.cx.simulate_keystrokes(key);
        lab.cx.run_until_parked();
    };
    let offset = |follow: &Follow| follow.scroll().offset().y;
    let bottom = -follow.scroll().max_offset().y;
    assert!(lab.find(Role::Log, LOG).is_some(), "the log is named after its run");

    let focused = |lab: &mut Mounted| lab.cx.update(|window, cx| window.focused(cx));
    lab.cx.update(|window, cx| window.focus(follow.log(), cx));
    lab.cx.run_until_parked();

    let line = lab.cx.update(|_, cx| theme::current(cx).text("mono-sm").line_height);
    press(&mut lab, "up");
    assert_eq!(offset(&follow), bottom + line, "↑ scrolls back a line");
    assert!(follow.is_paused(), "and holds the place");
    let up = offset(&follow);
    press(&mut lab, "down");
    assert_eq!(offset(&follow), (up - line).max(-follow.scroll().max_offset().y), "↓ scrolls on a line");
    // The paused control takes a line of the frame, so the newest line can be more than a line away.
    for _ in 0..4 {
        if follow.is_paused() {
            press(&mut lab, "down");
        }
    }
    assert!(!follow.is_paused(), "back on the newest line, it follows");

    press(&mut lab, "home");
    assert_eq!(offset(&follow), px(0.), "Home goes to the top");
    assert!(follow.is_paused());
    assert!(lab.find(Role::Button, "Paused · Jump to latest ↓").is_some(), "with nothing new, the control offers the latest");
    // The paused control comes before the log in tab order.
    let jump = lab.cx.update(|_, cx| specimen.read(cx).follow.clone());
    lab.cx.update(|window, cx| window.focus(&jump.focus, cx));
    press(&mut lab, "tab");
    assert_eq!(focused(&mut lab).as_ref(), Some(follow.log()), "Tab reaches the log");
    let page = follow.scroll().bounds().size.height;
    press(&mut lab, "pagedown");
    assert_eq!(offset(&follow), (-page).max(bottom), "Page Down scrolls a page");

    press(&mut lab, "end");
    assert!(!follow.is_paused(), "End follows again");
    assert_eq!(offset(&follow), bottom, "on the newest line");
}

#[test]
fn the_count_ticks_each_second_and_stops_when_the_feed_drops() {
    let mut lab = mount("live-tick", |_, cx| {
        let follow = Follow::new(cx);
        cx.new(|_| LiveSpecimen::new(at_mark("executing"), follow, None)).into()
    });
    let specimen = lab.entity::<LiveSpecimen>();
    let wait = |lab: &mut Mounted, seconds: u64| {
        lab.cx.executor().advance_clock(Duration::from_secs(seconds));
        lab.cx.run_until_parked();
    };
    // The status's name, then the count's: only the count ticks.
    let status = |lab: &mut Mounted| {
        let drawn = lab.drawn();
        let name = |role| drawn.iter().find(|drawn| drawn.role == role).map(|drawn| drawn.name.to_string());
        name(Role::Status).map(|status| name(Role::Timer).map_or(status.clone(), |count| format!("{status} · {count}")))
    };
    let named = |lab: &mut Mounted| lab.drawn().into_iter().find(|drawn| drawn.role == Role::Status).map(|drawn| drawn.name.to_string());
    let set = |lab: &mut Mounted, change: &dyn Fn(&mut Slice)| {
        lab.cx.update(|_, cx| specimen.update(cx, |specimen, cx| {
            change(&mut specimen.slice);
            cx.notify();
        }));
        lab.cx.run_until_parked();
    };
    assert_eq!(status(&mut lab).as_deref(), Some("Running · 10s"), "from Fleet's started_at to its latest time");
    wait(&mut lab, 1);
    assert_eq!(status(&mut lab).as_deref(), Some("Running · 11s"), "a second on the local clock");
    wait(&mut lab, 5);
    assert_eq!(status(&mut lab).as_deref(), Some("Running · 16s"));
    assert_eq!(named(&mut lab).as_deref(), Some("Running"), "the seconds stay out of the status's name");

    // Fleet's next time, ahead of the local count, moves it on; one behind it doesn't take it back.
    set(&mut lab, &|slice| *slice = at_mark("rest"));
    assert_eq!(status(&mut lab).as_deref(), Some("Streaming · 25s"), "never less than Fleet's latest time");
    wait(&mut lab, 3);
    assert_eq!(status(&mut lab).as_deref(), Some("Streaming · 28s"));
    set(&mut lab, &|slice| slice.at = Some("2026-12-10T14:22:40Z".into()));
    assert_eq!(status(&mut lab).as_deref(), Some("Streaming · 28s"), "the count never runs backwards");

    // While the feed is down it stops, and says when Fleet last spoke.
    set(&mut lab, &|slice| *slice = at_mark("interrupted"));
    let stopped = status(&mut lab);
    assert_eq!(stopped.as_deref(), Some("Interrupted · last update 14:22:39"));
    wait(&mut lab, 3);
    assert_eq!(status(&mut lab), stopped, "no tick while interrupted");
}

#[test]
fn a_wrapped_presence_word_drops_its_separator() {
    for (state, wraps) in [("working", false), ("waiting", true)] {
        let mut lab = mount(&format!("presence-{state}"), move |window, cx| presence_card_specimen(state, &LabScope::app(), window, cx));
        let heading = lab.cx.debug_bounds("presence-card.heading").expect("the heading is drawn");
        let separator = lab.cx.debug_bounds("presence-card.separator").expect("the separator is laid out");
        let line = lab.cx.update(|_, cx| theme::current(cx).text("body-md").line_height);
        assert_eq!(heading.size.height > line, wraps, "{state} wraps at the sidebar's width: {heading:?}");
        // Wrapped, the word starts its own line and the "·" lies left of the heading, which clips it.
        assert_eq!(separator.right() <= heading.left(), wraps, "{state}: {separator:?} in {heading:?}");
    }
}

#[test]
fn the_receipt_lists_failed_checks_first() {
    let mut lab = mount("receipt-failed", |window, cx| run_receipt_specimen("failed", &LabScope::app(), window, cx));
    let summary = "Contrast and focus checks, Failed, 1 failed · 4 passed · 9.4s";
    assert!(lab.find(Role::Region, summary).is_some(), "the receipt is named by its run and how it ended");
    let shown = receipt_summary(&at_mark("failed")).map(|(shape, words, ..)| (shape, words));
    assert_eq!(shown, Some((Some(Glyph::Failed), "1 failed · 4 passed · 9.4s".into())), "the glyph says how it ended, the words how many");
    let cancelled = receipt_summary(&at_mark("cancelled")).map(|(shape, words, ..)| (shape, words));
    assert_eq!(cancelled, Some((None, "Cancelled by Navigator".into())), "a cancelled run has no glyph");
    let lines: Vec<_> = lab.drawn().into_iter().filter(|drawn| drawn.role == Role::ListItem).map(|drawn| drawn.name.to_string()).collect();
    assert_eq!(lines.len(), 5);
    assert!(lines[0].starts_with("test_inspector_sheet_width ... FAILED"), "the failed check leads: {lines:?}");
    assert!(lab.find(Role::Status, "Saving evidence…").is_some());
}

#[test]
fn command_return_approves_once_and_locks_the_card() {
    let mut lab = mount("action-approve", |window, cx| action_card_specimen("focused", &LabScope::app(), window, cx));
    let specimen = lab.entity::<ActionSpecimen>();
    assert!(lab.find(Role::Group, "First mate's note, 14:22").is_some());
    let approve = lab.find(Role::Button, "Approve Step 2").expect("Approve is drawn");
    assert!(!approve.disabled);
    let sitting = lab.find(Role::Button, "Open Sitting").expect("Open Sitting is drawn").bounds;

    lab.cx.simulate_keystrokes("cmd-enter cmd-enter");
    lab.cx.run_until_parked();
    assert_eq!(lab.cx.update(|_, cx| specimen.read(cx).slice.approval_state()), "pressed", "⌘↵ presses Approve");
    let locked = lab.find(Role::Button, "Approving…").expect("the press reads Approving… at once, in Approve's place");
    assert!(locked.disabled, "the press locks it until Fleet answers");
    assert_eq!(locked.bounds, approve.bounds, "Approve holds its place and width through the press");
    assert_eq!(lab.find(Role::Button, "Open Sitting").unwrap().bounds, sitting, "nothing beside it moves");
    lab.click(locked.bounds);
    let approve_focus = lab.cx.update(|_, cx| specimen.read(cx).approve.clone());
    assert_eq!(lab.cx.update(|window, cx| window.focused(cx)), Some(approve_focus), "focus stays on the locked button");

    let calls = lab.cx.update(|_, cx| specimen.update(cx, |specimen, _| [specimen.slice.outgoing(), specimen.slice.outgoing()]));
    assert!(calls[0].is_some() && calls[1].is_none(), "two ⌘↵ and a click send one call");
}

#[test]
fn open_sitting_is_disabled_with_its_reason() {
    let mut lab = mount("action-sitting", |window, cx| action_card_specimen("requested", &LabScope::app(), window, cx));
    let sitting = lab.find(Role::Button, "Open Sitting").expect("Open Sitting is drawn");
    assert!(sitting.disabled);
    assert_eq!(lab.tip(sitting.bounds), "Sittings aren't in this build.");
}

#[test]
fn a_stale_or_offline_approval_disables_approve_and_says_why() {
    for (state, why) in [
        ("stale", "The plan changed to rev 4. Approve returns when Fleet sends the new request."),
        ("offline", "Offline. Approve once the feed reconnects."),
    ] {
        let mut lab = mount(&format!("action-{state}"), move |window, cx| action_card_specimen(state, &LabScope::app(), window, cx));
        let approve = lab.find(Role::Button, "Approve Step 2").unwrap_or_else(|| panic!("Approve is drawn {state}"));
        assert!(approve.disabled, "Approve is disabled {state}");
        assert_eq!(lab.tip(approve.bounds), why);
        let specimen = lab.entity::<ActionSpecimen>();
        assert!(!lab.cx.update(|_, cx| specimen.update(cx, |specimen, _| specimen.slice.press_approve())), "no press goes through {state}");
    }
}

#[test]
fn the_approved_line_reads_fleets_recorded_time() {
    let mut lab = mount("action-approved", |window, cx| action_card_specimen("approved", &LabScope::app(), window, cx));
    let specimen = lab.entity::<ActionSpecimen>();
    let line = lab.cx.update(|_, cx| match specimen.read(cx).slice.approval.as_ref().map(|view| &view.state) {
        Some(ApprovalState::Approved { by, at, revision }) => format!("Approved by {} · {} · rev {revision}", by.label(), clock(at)),
        other => panic!("the fixture approves: {other:?}"),
    });
    assert_eq!(line, "Approved by you · 14:23 · rev 4");
}

#[test]
fn approve_holds_its_width_while_sending() {
    let mut requested = mount("action-width-requested", |window, cx| action_card_specimen("requested", &LabScope::app(), window, cx));
    let mut sending = mount("action-width-sending", |window, cx| action_card_specimen("sending", &LabScope::app(), window, cx));
    let at = |lab: &mut Mounted, approve: &str| (lab.find(Role::Button, approve).unwrap().bounds, lab.find(Role::Button, "Open Sitting").unwrap().bounds);
    assert_eq!(at(&mut requested, "Approve Step 2"), at(&mut sending, "Approving…"));
}

#[test]
fn approve_and_retry_show_their_keys_from_768() {
    for (state, button) in [("requested", "Approve Step 2"), ("refused", "Retry")] {
        let mut lab = mount(&format!("action-keys-{state}"), move |window, cx| action_card_specimen(state, &LabScope::app(), window, cx));
        let pressable = lab.find(Role::Button, button).unwrap_or_else(|| panic!("{button} is drawn {state}")).bounds;
        let keys = lab.cx.debug_bounds("action-card.keys");
        assert!(keys.is_some_and(|keys| pressable.contains(&keys.center())), "{button} shows ⌘↵ at 1024");

        lab.cx.simulate_resize(size(px(767.), px(800.)));
        lab.cx.run_until_parked();
        assert!(lab.cx.debug_bounds("action-card.keys").is_none(), "{button} leaves ⌘↵ out below 768");
    }
}

#[test]
fn a_number_keeps_to_the_word_before_it() {
    assert_eq!(bound("Approved by you · 14:23 · rev 4"), "Approved by you · 14:23 · rev\u{a0}4");
    assert_eq!(bound("PR #42 and Step 2."), "PR\u{a0}#42 and Step\u{a0}2.");
    assert_eq!(bound("all 48 checks · 2. Validate"), "all\u{a0}48 checks · 2. Validate", "a number after a word only");
}

#[test]
fn focus_moves_to_the_card_when_approve_goes_or_is_disabled() {
    for (mark, name) in [
        ("approval-approved", "Approved · 2. Validate Fieldnotes in GPUI lab · rev 4"),
        ("approval-stale", "Plan changed · 2. Validate Fieldnotes in GPUI lab · rev 4"),
        ("interrupted", "Offline · 2. Validate Fieldnotes in GPUI lab · rev 3"),
    ] {
        let mut lab = mount(&format!("action-hold-{mark}"), |window, cx| action_card_specimen("focused", &LabScope::app(), window, cx));
        let specimen = lab.entity::<ActionSpecimen>();
        let (approve, card) = lab.cx.update(|_, cx| (specimen.read(cx).approve.clone(), specimen.read(cx).card.clone()));
        assert_eq!(lab.cx.update(|window, cx| window.focused(cx)), Some(approve));

        lab.cx.update(|_, cx| specimen.update(cx, |specimen, cx| {
            specimen.slice = at_mark(mark);
            cx.notify();
        }));
        lab.cx.run_until_parked();
        assert_eq!(lab.cx.update(|window, cx| window.focused(cx)), Some(card.clone()), "at {mark}: focus is on the card");
        let group = lab.find(Role::Group, name).unwrap_or_else(|| panic!("at {mark}: the card is named by its state: {:?}",
            lab.drawn().into_iter().filter(|drawn| drawn.role == Role::Group).map(|drawn| drawn.name).collect::<Vec<_>>()));
        // The card is drawn, and in it, the focused card's ring: focus is on something on screen.
        assert!(lab.cx.debug_bounds("action-card.ring").is_some_and(|ring| ring.contains(&group.bounds.center())), "at {mark}: the card shows its ring");
    }
}
