use std::fs;
use std::sync::Arc;
use std::time::Duration;

use gpui::{point, px, Bounds, EntityId, Pixels, ScrollDelta, ScrollEvent, TestAppContext, VisualTestContext, WindowHandle};

use super::*;
use crate::theme::tests::scratch;
use crate::theme::{Picks, Selection};

/// A test app that lays text out with Core Text, so a change of face shows in the layout.
fn app() -> TestAppContext {
    TestAppContext::build_with_text_system(gpui::TestDispatcher::new(0), None, Arc::new(gpui_apple::AppleTextSystem::new()))
}

/// What a switch must leave alone in one window, and the heading it must reflow.
#[derive(Clone, Debug, PartialEq)]
struct Kept {
    focused: bool,
    draft: String,
    offset: Pixels,
    top: (usize, Pixels),
    blocks: Vec<EntityId>,
    evidence: bool,
}

fn kept(window: WindowHandle<ThemeProof>, evidence: &Arc<Image>, cx: &mut TestAppContext) -> Kept {
    window.update(cx, |proof, window, _| Kept {
        focused: proof.draft_focus.is_focused(window),
        draft: proof.draft.clone(),
        offset: proof.scroll.offset().y,
        top: proof.scroll.logical_scroll_top(),
        blocks: proof.blocks.iter().map(|block| block.entity_id()).collect(),
        evidence: Arc::ptr_eq(&proof.evidence, evidence) && proof.evidence.bytes() == EVIDENCE,
    }).unwrap()
}

fn heading(window: WindowHandle<ThemeProof>, cx: &TestAppContext) -> Bounds<Pixels> {
    VisualTestContext::from_window(window.into(), cx).debug_bounds("heading").expect("the heading is drawn")
}

fn drawn(window: WindowHandle<ThemeProof>, cx: &mut TestAppContext) -> u64 {
    window.update(cx, |proof, _, _| proof.drawn()).unwrap()
}

/// Delivers the frame each window asked for, as the display link would.
fn next_frame(windows: [WindowHandle<ThemeProof>; 2], cx: &mut TestAppContext) {
    for handle in windows {
        handle.update(cx, |_, window, cx| window.simulate_next_frame(cx)).unwrap();
    }
    cx.run_until_parked();
}

/// `text` as the keystrokes that type it.
fn keys(text: &str) -> String {
    text.chars().map(|c| if c == ' ' { "space".into() } else { c.to_string() }).collect::<Vec<_>>().join(" ")
}

/// Two windows, each with focus, a draft and a scroll position of its own, and a check still running in one.
fn open_two(evidence: &Arc<Image>, cx: &mut TestAppContext) -> [WindowHandle<ThemeProof>; 2] {
    let windows = [(); 2].map(|()| cx.add_window(|_, cx| ThemeProof::new(evidence.clone(), cx)));
    for (handle, typed, scrolled) in [(windows[0], "ship the row", 260.), (windows[1], "review fieldnotes", 140.)] {
        handle.update(cx, |proof, window, cx| window.focus(&proof.draft_focus, cx)).unwrap();
        cx.simulate_keystrokes(handle.into(), &keys(typed));
        let mut visual = VisualTestContext::from_window(handle.into(), cx);
        let blocks = visual.debug_bounds("blocks").expect("the block list is drawn");
        visual.simulate_event(ScrollEvent {
            position: blocks.center(),
            delta: ScrollDelta::Pixels(point(px(0.), px(-scrolled))),
            ..Default::default()
        });
    }
    windows[0].update(cx, |proof, _, cx| proof.start_checks(cx)).unwrap();
    cx.run_until_parked();
    windows
}

#[test]
fn a_switch_in_two_windows_keeps_focus_draft_scroll_blocks_and_pending_work() {
    let mut cx = app();
    let dir = scratch("proof-switch");
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install_test_patterns(cx).unwrap();
    });
    let evidence = ThemeProof::evidence();
    let windows = open_two(&evidence, &mut cx);
    let before = windows.map(|window| kept(window, &evidence, &mut cx));
    assert_eq!((before[0].draft.as_str(), before[1].draft.as_str()), ("ship the row", "review fieldnotes"));
    assert!(before.iter().all(|kept| kept.focused && kept.evidence && kept.offset < px(0.) && kept.top.0 > 0), "{before:?}");
    let headings = windows.map(|window| heading(window, &cx));
    let roots = windows.map(|window| window.entity(&cx).unwrap().entity_id());
    assert_eq!(windows[0].update(&mut cx, |proof, _, _| proof.checks).unwrap(), Checks::Running);

    // From window one's toolbar: Fieldnotes, then the Expedition Crew, test pattern A and B as the crew, then Voyage
    // Midnight picked over Fieldnotes' own. The control pressed takes focus there; the other window keeps its own.
    for control in ["appearance", "crew", "crew", "crew", "illustration"] {
        let mut visual = VisualTestContext::from_window(windows[0].into(), &cx);
        let at = visual.debug_bounds(control).unwrap_or_else(|| panic!("{control} is drawn")).center();
        visual.simulate_click(at, gpui::Modifiers::none());
        cx.run_until_parked();
    }
    next_frame(windows, &mut cx);

    let current = cx.update(|cx| theme::current(cx));
    assert_eq!(current.selection.explicit, Picks { appearance: built_in(FIELDNOTES), crew: pick(CREW_B), illustration: IllustrationPick::Pack(PackRef::new("voyage-midnight", "1.0.0")) });
    assert_eq!(current.illustration.as_ref().unwrap().manifest.id, "voyage-midnight");
    let generation = current.generation;
    assert_eq!(generation, 6, "one switch per press");
    assert!(windows[0].update(&mut cx, |proof, window, _| proof.buttons[2].is_focused(window)).unwrap(), "the illustration control has focus");
    for (ix, window) in windows.into_iter().enumerate() {
        assert_eq!(drawn(window, &mut cx), generation, "window {ix} draws the new generation");
        let expected = Kept { focused: ix != 0, ..before[ix].clone() };
        assert_eq!(kept(window, &evidence, &mut cx), expected, "window {ix} keeps its draft, scroll, blocks and evidence");
        assert_eq!(window.entity(&cx).unwrap().entity_id(), roots[ix]);
        // New York replaces SF Pro for display text, and the open view reflows to it.
        let after = heading(window, &cx);
        assert_ne!(after.size.width, headings[ix].size.width, "window {ix}'s heading reflows");
    }

    // The check started before the switch finishes into the same view.
    cx.executor().advance_clock(CHECKS + Duration::from_millis(100));
    cx.run_until_parked();
    assert_eq!(windows[0].update(&mut cx, |proof, _, _| proof.checks).unwrap(), Checks::Passed);
    assert_eq!(windows[0].entity(&cx).unwrap().entity_id(), roots[0]);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_toolbar_controls_take_focus_and_press_from_the_keyboard() {
    let mut cx = app();
    let dir = scratch("proof-toolbar");
    cx.update(|cx| assert_eq!(theme::init(&dir, cx), Ok(None)));
    let window = cx.add_window(|_, cx| ThemeProof::new(ThemeProof::evidence(), cx));
    window.update(&mut cx, |proof, window, cx| window.focus(&proof.draft_focus, cx)).unwrap();
    cx.run_until_parked();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    // Shift-Tab from the draft goes back to the toolbar's last control, Run checks, which draws its ring.
    visual.simulate_keystrokes("shift-tab");
    visual.run_until_parked();
    assert!(window.update(&mut cx, |proof, window, _| proof.buttons[5].is_focused(window)).unwrap());
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    assert!(visual.debug_bounds("checks-ring").is_some());
    let named = visual.update(|window, cx| {
        let book = cx.global::<crate::labels::LabelBook>();
        ["Appearance: Midnight", "Crew: None (monograms)", "Illustration: Follow appearance (Voyage Midnight)", "Character art: On", "Reduce Motion: Off", "Run checks"]
            .into_iter().filter(|name| book.find(window.window_handle().window_id(), gpui::Role::Button, name).is_none()).collect::<Vec<_>>()
    });
    assert_eq!(named, Vec::<&str>::new(), "each control is a button named as it reads");
    // Enter presses it.
    visual.simulate_keystrokes("enter");
    visual.simulate_event(gpui::KeyUpEvent { keystroke: gpui::Keystroke::parse("enter").unwrap() });
    visual.run_until_parked();
    assert_eq!(window.update(&mut cx, |proof, _, _| proof.checks).unwrap(), Checks::Running);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_draft_and_each_avatar_are_named_for_what_they_are() {
    let mut cx = app();
    let dir = scratch("proof-names");
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install_test_patterns(cx).unwrap();
    });
    let window = cx.add_window(|_, cx| ThemeProof::new(ThemeProof::evidence(), cx));
    cx.run_until_parked();
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    let unnamed = |visual: &mut VisualTestContext| visual.update(|window, cx| {
        let book = cx.global::<crate::labels::LabelBook>();
        let id = window.window_handle().window_id();
        let mut missing: Vec<&str> = ["First mate", "Navigator", "Bosun", "Lookout"].into_iter()
            .filter(|name| book.find(id, gpui::Role::Image, name).is_none()).collect();
        if book.find(id, gpui::Role::TextInput, "Draft").is_none() {
            missing.push("Draft");
        }
        missing
    });
    assert_eq!(unnamed(&mut visual), Vec::<&str>::new(), "with monograms");
    // With a crew pack's art in place of the monograms, each is still named for its role.
    window.update(&mut cx, |proof, window, cx| window.focus(&proof.buttons[1], cx)).unwrap();
    visual.simulate_keystrokes("enter");
    visual.simulate_event(gpui::KeyUpEvent { keystroke: gpui::Keystroke::parse("enter").unwrap() });
    visual.run_until_parked();
    assert_eq!(cx.update(|cx| theme::current(cx).crew.as_ref().map(|pack| pack.manifest.id.clone())).as_deref(), Some(theme::BUILT_IN_CREWS[0]));
    let mut visual = VisualTestContext::from_window(window.into(), &cx);
    assert_eq!(unnamed(&mut visual), Vec::<&str>::new(), "with the crew pack's art");
    fs::remove_dir_all(dir).unwrap();
}

/// The crew control reaches the shipped crew first, then the test patterns, then none; each row draws its role's own
/// portrait, and only a test pattern's art is captioned as one.
#[test]
fn the_crew_control_reaches_the_shipped_crew_and_captions_only_test_patterns() {
    let mut cx = app();
    let dir = scratch("proof-crew");
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install_test_patterns(cx).unwrap();
    });
    let window = cx.add_window(|_, cx| ThemeProof::new(ThemeProof::evidence(), cx));
    cx.run_until_parked();
    let mut seen = Vec::new();
    for _ in 0..4 {
        let mut visual = VisualTestContext::from_window(window.into(), &cx);
        let at = visual.debug_bounds("crew").expect("the crew control is drawn").center();
        visual.simulate_click(at, gpui::Modifiers::none());
        cx.run_until_parked();
        let theme = cx.update(|cx| theme::current(cx));
        let id = theme.crew.as_ref().map(|pack| pack.manifest.id.clone());
        let pattern = matches!(id.as_deref(), Some(CREW_A | CREW_B));
        for (role, state, _) in CREW {
            let look = theme.crew(role, state);
            let marked = source_words(look.step, &theme) == " · test pattern";
            assert_eq!(marked, pattern && look.art.is_some(), "{id:?}: {role}.{state} drawn at {:?}", look.step);
            if id.as_deref() == Some(theme::BUILT_IN_CREWS[0]) {
                let own = theme.crew(role, "neutral").art.unwrap().still.clone();
                assert!(Arc::ptr_eq(&look.art.unwrap().still, &own), "{role}.{state} draws its role's portrait");
            }
        }
        seen.push(id);
    }
    assert_eq!(seen.iter().map(Option::as_deref).collect::<Vec<_>>(), [Some(theme::BUILT_IN_CREWS[0]), Some(CREW_A), Some(CREW_B), None]);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_refused_switch_leaves_the_generation_and_both_windows_alone() {
    let mut cx = app();
    let dir = scratch("proof-refused");
    cx.update(|cx| {
        assert_eq!(theme::init(&dir, cx), Ok(None));
        install_test_patterns(cx).unwrap();
    });
    let evidence = ThemeProof::evidence();
    let windows = open_two(&evidence, &mut cx);
    let before = windows.map(|window| kept(window, &evidence, &mut cx));
    let headings = windows.map(|window| heading(window, &cx));

    // A crew pack offered as the appearance is refused whole, its crew change included.
    windows[0].update(&mut cx, |proof, _, cx| proof.switch(|selection| {
        selection.explicit = Picks { appearance: pick(CREW_A), crew: pick(CREW_B), illustration: IllustrationPick::Off };
    }, cx)).unwrap();
    cx.run_until_parked();
    next_frame(windows, &mut cx);

    let current = cx.update(|cx| theme::current(cx));
    assert_eq!((current.generation, &current.selection), (1, &Selection::default()));
    for (ix, window) in windows.into_iter().enumerate() {
        assert_eq!(drawn(window, &mut cx), 1);
        assert_eq!(kept(window, &evidence, &mut cx), before[ix]);
        assert_eq!(heading(window, &cx), headings[ix]);
    }
    let report = windows[0].update(&mut cx, |proof, _, _| proof.report.clone()).unwrap();
    assert_eq!(report.as_deref(), Some("test-pattern-crew-a@1.0.0: test-pattern-crew-a@1.0.0 is not an appearance pack; the previous appearance stays"));
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn the_top_block_stays_put_when_a_switch_reflows_the_blocks_above_it() {
    let mut cx = app();
    let dir = scratch("proof-anchor");
    cx.update(|cx| assert_eq!(theme::init(&dir, cx), Ok(None)));
    let evidence = ThemeProof::evidence();
    let windows = open_two(&evidence, &mut cx);
    let before = kept(windows[0], &evidence, &mut cx);

    // The first block grows in the same frame the switch lands, as a face with wider glyphs would make it wrap.
    windows[0].update(&mut cx, |proof, _, cx| {
        proof.blocks[0].update(cx, |block, cx| {
            block.body = BLOCKS.iter().map(|(_, body)| *body).collect::<Vec<_>>().join("\n").into();
            cx.notify();
        });
        proof.switch(|selection| selection.explicit.appearance = built_in(FIELDNOTES), cx);
    }).unwrap();
    cx.run_until_parked();
    next_frame(windows, &mut cx);

    let after = kept(windows[0], &evidence, &mut cx);
    assert_eq!(after.top, before.top, "the same block, the same distance from the top");
    assert!(after.offset < before.offset, "the list scrolled by the first block's growth: {after:?}");
    fs::remove_dir_all(dir).unwrap();
}
