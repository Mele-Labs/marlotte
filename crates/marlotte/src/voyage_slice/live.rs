//! The slice's live work: the check run's output as it streams, its receipt once it ends, and the First mate's note
//! asking for an approval. Each draws one state of the slice as the scope's event map names it, from theme roles
//! alone. Every time shown is one Fleet sent; only a running count ticks on, on a local clock between Fleet's messages,
//! and never behind Fleet's latest time.

use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use gpui::{div, point, prelude::*, px, App, Div, FocusHandle, KeyDownEvent, Pixels, Role, ScrollHandle, SharedString, Window};

use super::shell::AVATAR;
use super::{ApprovalState, Run, Slice};
use crate::fleet::wire::{clock, clock_seconds, seconds, Counts, Decision, Line, LineResult, Outcome};
use crate::glyphs::{glyph, Glyph};
use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, disabled_button, inert, keycap, ring_around, state_chip, widest_of, Look, Run as Press, State};
use crate::theme::registry::registry;
use crate::theme::ThemeSnapshot;
use crate::theme_proof::avatar_at;
use crate::view_state::ScrollPlace;

/// Whether the live output follows its newest line, study 3's Follow and Pause. Scrolling away from the newest line
/// pauses it, and the reading position holds while lines arrive; scrolling back to the newest line, or pressing the
/// paused control, follows again. The log is a tab stop that scrolls by key: ↑/↓ a line, Page Up/Down a page, Home to
/// the top and End to the newest line, following again. The block that draws the output keeps one for as long as it
/// shows the run.
#[derive(Clone)]
pub struct Follow {
    scroll: ScrollHandle,
    /// The paused control's.
    focus: FocusHandle,
    /// The log's.
    log: FocusHandle,
    /// While paused, how many lines were shown when the reader scrolled away.
    paused_at: Rc<Cell<Option<usize>>>,
    /// The scroll offset at the last draw, so a draw can tell that the reader moved it.
    last: Rc<Cell<Pixels>>,
}

impl Follow {
    pub fn new(cx: &mut App) -> Self {
        Follow {
            scroll: ScrollHandle::new(),
            focus: cx.focus_handle().tab_stop(true),
            log: cx.focus_handle().tab_stop(true),
            paused_at: Rc::default(),
            last: Rc::default(),
        }
    }

    /// Pauses, with `shown` lines read so far.
    pub fn pause(&self, shown: usize) {
        if self.paused_at.get().is_none() {
            self.paused_at.set(Some(shown));
        }
    }

    /// Follows the newest line again, scrolling to it at the next layout.
    pub fn resume(&self) {
        self.paused_at.set(None);
        self.scroll.scroll_to_bottom();
    }

    pub fn is_paused(&self) -> bool {
        self.paused_at.get().is_some()
    }

    pub fn scroll(&self) -> &ScrollHandle {
        &self.scroll
    }

    /// Where the reader is: paused with how many lines were shown then, or following, and the log's top line as
    /// last laid out.
    pub fn place(&self) -> (Option<usize>, Option<ScrollPlace>) {
        (self.paused_at.get(), ScrollPlace::of_children(&self.scroll))
    }

    /// Puts the reader back where [`Follow::place`] found them, in the log as now laid out. The move is the view's,
    /// so the next draw doesn't take it for the reader scrolling.
    pub fn hold(&self, paused_at: Option<usize>, top: Option<ScrollPlace>) {
        self.paused_at.set(paused_at);
        if let (Some(_), Some(top)) = (paused_at, top) {
            top.restore_children(&self.scroll);
            self.last.set(self.scroll.offset().y);
        }
    }

    pub fn log(&self) -> &FocusHandle {
        &self.log
    }

    /// Moves the reading position for a key pressed in the log, `line` a line's height; the next draw reads the move
    /// as the reader's scrolling. Whether the key was one the log takes.
    fn key(&self, key: &str, line: Pixels) -> bool {
        let offset = self.scroll.offset();
        let page = self.scroll.bounds().size.height;
        let to = match key {
            "up" => offset.y + line,
            "down" => offset.y - line,
            "pageup" => offset.y + page,
            "pagedown" => offset.y - page,
            "home" => px(0.),
            "end" => {
                self.resume();
                return true;
            }
            _ => return false,
        };
        self.scroll.set_offset(point(offset.x, to.clamp(-self.scroll.max_offset().y, px(0.))));
        true
    }

    /// Reads the reader's scrolling since the last draw and, while following, keeps the newest line in view. While
    /// paused, gives how many lines arrived since.
    fn read(&self, shown: usize) -> Option<usize> {
        let offset = self.scroll.offset().y;
        if offset != self.last.get() {
            self.last.set(offset);
            match offset <= -self.scroll.max_offset().y + px(0.5) {
                true => self.paused_at.set(None),
                false => self.pause(shown),
            }
        }
        match self.paused_at.get() {
            None => {
                self.scroll.scroll_to_bottom();
                None
            }
            Some(at) => Some(shown.saturating_sub(at)),
        }
    }
}

/// The paused control's words: what arrived while paused.
pub fn paused_words(new: usize) -> String {
    match new {
        0 => "Paused · Jump to latest ↓".into(),
        1 => "Paused · 1 new line ↓".into(),
        new => format!("Paused · {new} new lines ↓"),
    }
}

/// The seconds from Fleet's `from` to Fleet's `to`, as "7s" or "1m 05s".
pub fn elapsed(from: &str, to: &str) -> Option<String> {
    Some(count(seconds(to)? - seconds(from)?))
}

/// A count of seconds as "7s" or "1m 05s", never below none.
fn count(total: i64) -> String {
    let total = total.max(0);
    match total {
        0..60 => format!("{total}s"),
        _ => format!("{}m {:02}s", total / 60, total % 60),
    }
}

/// The status line's local clock. Fleet's times step with its messages; between them the running count ticks on once
/// a second from when Fleet's latest time arrived here. The count stays anchored to Fleet's `started_at`, never shows
/// less than Fleet's latest time, and never runs backwards. The block keeps one beside its [`Follow`].
#[derive(Clone, Default)]
pub struct Ticker {
    /// Fleet's latest time as it arrived, in seconds, what the count read then, and when that was here.
    heard: Rc<Cell<Option<(i64, i64, Instant)>>>,
}

impl Ticker {
    /// The time on Fleet's clock, in seconds, to count to at `now`, with `at` the latest time Fleet sent.
    pub fn read(&self, at: i64, now: Instant) -> i64 {
        let on = |from: i64, when: Instant| from + now.saturating_duration_since(when).as_secs() as i64;
        match self.heard.get() {
            Some((heard, from, when)) if heard == at => on(from, when),
            last => {
                let from = last.map_or(at, |(_, from, when)| at.max(on(from, when)));
                self.heard.set(Some((at, from, now)));
                from
            }
        }
    }

    /// How long from `now` until the count next changes.
    pub fn next(&self, now: Instant) -> Duration {
        let since = self.heard.get().map_or(Duration::ZERO, |(_, _, when)| now.saturating_duration_since(when));
        Duration::from_secs(1) - Duration::from_nanos(since.subsec_nanos().into())
    }
}

/// Whether the status line counts, and so ticks: while the run executes and the feed is up. It stops at a terminal
/// state and while the feed is interrupted or reconnecting.
pub fn ticks(slice: &Slice) -> bool {
    matches!(slice.run_state(), "executing" | "streaming" | "gap")
}

/// Fleet's duration of a run, as "4.2s" or "1m 05s".
pub fn duration(ms: u64) -> String {
    match ms {
        0..60_000 => format!("{:.1}s", ms as f64 / 1000.),
        _ => format!("{}m {:02}s", ms / 60_000, ms / 1000 % 60),
    }
}

/// The live output's status line: its glyph, its words, the elapsed count drawn after them, and their ink role. The
/// count is kept apart so the status's name doesn't change each second. Elapsed counts from Fleet's `started_at` to
/// `ticked`, a [`Ticker`]'s reading, and never to less than the latest time Fleet sent; it stops while the feed is
/// down, which says when Fleet last spoke. `None` before any run, and once the run ends, where the receipt says how it
/// ended.
pub fn run_status(slice: &Slice, ticked: Option<i64>) -> Option<(Glyph, String, Option<String>, &'static str)> {
    let latest = slice.at.as_deref().and_then(seconds);
    let counted = match (&slice.run.status, latest.max(ticked)) {
        (Some(Run::Executing { started_at }), Some(to)) => seconds(started_at).map(|from| count(to - from)),
        _ => None,
    };
    let last = slice.at.as_deref().map(clock_seconds).unwrap_or_default();
    Some(match slice.run_state() {
        "queued" => (Glyph::Ready, "Queued".into(), None, "ink-secondary"),
        "executing" => (Glyph::Running, "Running".into(), counted, "execution"),
        "streaming" | "gap" => (Glyph::Running, "Streaming".into(), counted, "execution"),
        "interrupted" => (Glyph::Waiting, format!("Interrupted · last update {last}"), None, "attention"),
        "reconnecting" => (Glyph::Waiting, format!("Reconnecting… · last update {last}"), None, "attention"),
        "unresolved" => (Glyph::Waiting, "Outcome not known yet. Fleet is checking.".into(), None, "attention"),
        _ => return None,
    })
}

/// A line's glyph and its ink on the code surface. Each result has its own shape, so none is told by hue alone.
fn line_look(result: LineResult) -> (Glyph, &'static str) {
    match result {
        LineResult::Running => (Glyph::Running, "code-running"),
        LineResult::Ok => (Glyph::Done, "code-success"),
        LineResult::Failed => (Glyph::Failed, "code-failure"),
    }
}

/// One output line: its result glyph and its text in `mono-sm`, wrapping at the column's width.
fn line_row(id: &str, line: &Line, theme: &ThemeSnapshot) -> Labelled {
    let (shape, ink) = line_look(line.result);
    // The glyph sits on the text's first line: a 16pt line under `mono-sm`, the glyph's 12pt box centred in it.
    let row = div().id(SharedString::from(format!("{id}.line.{}", line.check))).flex().items_start().gap(theme.space("2"))
        .child(div().flex_none().pt(theme.space("0.5")).child(glyph(shape, theme.color(ink))))
        .child(theme.text("mono-sm").apply(div()).min_w_0().text_color(theme.color("on-code-surface")).child(line.text.clone()));
    labelled(row, Role::ListItem, line.text.clone())
}

/// The code surface the lines sit on.
fn code_surface(id: &'static str, theme: &ThemeSnapshot) -> gpui::Stateful<Div> {
    div().id(id).flex().flex_col().gap(theme.space("1")).p(theme.space("3")).rounded(theme.length("radius-md"))
        .bg(theme.color("code-surface"))
}

/// A status glyph beside its words, in a text role and the status's ink: `mono-sm` where it reports a run, as study 3
/// does, and `body-sm` in a card's prose.
fn status_line(shape: Glyph, words: impl Into<SharedString>, tone: &str, role: &str, theme: &ThemeSnapshot) -> Div {
    let text = theme.text(role);
    // The glyph is centred on the words' first line, whatever its height.
    div().flex().items_start().gap(theme.space("2")).min_w_0()
        .child(div().flex_none().h(text.line_height).flex().items_center().child(glyph(shape, theme.color(tone))))
        .child(text.apply(div()).min_w_0().text_color(theme.color(tone)).child(words.into()))
}

/// The check run's live output, study 3 in 10B's block: its status line, then its lines on the code surface in `seq`
/// order, with the gap's divider where Fleet's output wasn't kept. It fills the height it is given and scrolls, and
/// `follow` keeps the reading position while lines arrive. Its count reads `ticker` at `now`. Before any run it says so.
pub fn live_output(slice: &Slice, follow: &Follow, ticker: &Ticker, now: Instant, window: &Window, theme: &ThemeSnapshot) -> Labelled {
    let root = div().id("live-output").flex().flex_col().gap(theme.space("2")).h_full().min_h_0();
    let ticked = slice.at.as_deref().and_then(seconds).filter(|_| ticks(slice)).map(|at| ticker.read(at, now));
    let Some((shape, words, counted, tone)) = run_status(slice, ticked) else {
        let empty = "No check run yet";
        let root = root.child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(empty));
        return labelled(root, Role::Status, empty);
    };
    let lines = &slice.run.lines;
    let new = follow.read(lines.len());
    let paused = new.map(|new| {
        let words = paused_words(new);
        let resume = follow.clone();
        let pressable = button("live-output.follow", words.clone(), &follow.focus, Look::Quiet, window, theme)
            .on_click(move |_, window, _| {
                resume.resume();
                window.refresh();
            });
        labelled(pressable, Role::Button, words)
    });
    // The count ticks beside the status, as a timer, so the status's name, which is read out when it changes, doesn't
    // change each second. A leading no-break space keeps " · " whole after the words.
    let counted = counted.map(|counted| {
        let shown = theme.text("mono-sm").apply(div().id("live-output.count")).flex_none().text_color(theme.color(tone))
            .child(format!("\u{a0}· {counted}"));
        labelled(shown, Role::Timer, counted)
    });
    let said = div().flex().items_start().min_w_0()
        .child(labelled(div().id("live-output.status").min_w_0().child(status_line(shape, words.clone(), tone, "mono-sm", theme)), Role::Status, words))
        .children(counted);
    let status = div().flex().flex_wrap().items_center().justify_between().gap(theme.space("2"))
        .child(said)
        .children(paused);
    let gap = slice.run.gap_at.map(|at| (at, gap_divider(theme)));
    let mut rows: Vec<gpui::AnyElement> = lines.iter().map(|line| line_row("live-output", line, theme).into_any_element()).collect();
    if let Some((at, divider)) = gap {
        rows.insert(at.min(rows.len()), divider.into_any_element());
    }
    let line = theme.text("mono-sm").line_height;
    let keys = follow.clone();
    let output = code_surface("live-output.lines", theme).flex_1().min_h_0().overflow_y_scroll().track_scroll(follow.scroll())
        .track_focus(&follow.log).tab_stop(true)
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            if keys.key(&event.keystroke.key, line) {
                window.refresh();
                cx.stop_propagation();
            }
        })
        .children(rows);
    let name = match &slice.run.run {
        Some(run) => format!("Live output, {}", run.label()),
        None => "Live output".to_owned(),
    };
    // The ring sits outside the scrolling surface, so it doesn't scroll with the lines.
    let log = div().relative().flex_1().min_h_0().flex().flex_col()
        .child(labelled(output, Role::Log, name))
        .children(follow.log.is_focused(window).then(|| ring_around(theme.length("radius-md"), theme)));
    labelled(root.child(status).child(log), Role::Region, "Live verification")
}

/// The gap's divider: where Fleet's output wasn't kept, read as a rule with its words between.
fn gap_divider(theme: &ThemeSnapshot) -> Labelled {
    let words = "Some output wasn't kept. Showing the current state.";
    let rule = || div().flex_1().min_w(theme.space("4")).h(theme.layout("hairline")).bg(theme.color("divider"));
    let divider = div().id("live-output.gap").flex().items_center().gap(theme.space("2")).py(theme.space("1"))
        .child(rule())
        .child(theme.text("caption-md").apply(div()).flex_shrink_1().min_w_0().text_color(theme.color("code-attention")).child(words))
        .child(rule());
    labelled(divider, Role::Splitter, words)
}

/// How many passed, failed and were skipped, failures first, leaving out a count of none.
fn counts_words(counts: &Counts) -> String {
    [(counts.failed, "failed"), (counts.passed, "passed"), (counts.skipped, "skipped")].into_iter()
        .filter(|(count, _)| *count > 0)
        .map(|(count, word)| format!("{count} {word}"))
        .collect::<Vec<_>>().join(" · ")
}

/// The receipt's summary: its glyph, its words, what is said for it, and its ink. A finished run's words are its
/// counts and duration, with the outcome in its glyph and in what is said; a cancelled run has no glyph. `None` while
/// the run hasn't ended.
pub fn receipt_summary(slice: &Slice) -> Option<(Option<Glyph>, String, String, &'static str)> {
    let ended = |shape, outcome: &str, counts: &Counts, ms: &u64, tone| {
        let words = format!("{} · {}", counts_words(counts), duration(*ms));
        (Some(shape), words.clone(), format!("{outcome}, {words}"), tone)
    };
    Some(match slice.run.status.as_ref()? {
        Run::Finished { outcome: Outcome::Passed, duration_ms, counts } => ended(Glyph::Done, "Passed", counts, duration_ms, "success"),
        Run::Finished { outcome: Outcome::Failed, duration_ms, counts } => ended(Glyph::Failed, "Failed", counts, duration_ms, "failure"),
        Run::Cancelled { by } => {
            let words = format!("Cancelled by {}", by.label());
            (None, words.clone(), words, "ink-secondary")
        }
        _ => return None,
    })
}

/// The run's durable receipt once it ends, study 3's and receipts sheet 06's: the run's title, how it ended with
/// Fleet's counts and duration, its lines with failed checks first, and where its evidence is. A cancelled run keeps
/// the output it had. `None` while the run hasn't ended.
pub fn run_receipt(slice: &Slice, theme: &ThemeSnapshot) -> Option<Labelled> {
    let (shape, words, spoken, tone) = receipt_summary(slice)?;
    let title = slice.run.run.as_ref().map(|run| run.label()).unwrap_or_default();
    let mut lines: Vec<&Line> = slice.run.lines.iter().collect();
    lines.sort_by_key(|line| line.result != LineResult::Failed);
    let finished = matches!(slice.run.status, Some(Run::Finished { .. }));
    let evidence = finished.then(|| match &slice.run.evidence {
        Some(evidence) => {
            let words = format!("Saved to Evidence · {}", evidence.label());
            labelled(div().id("run-receipt.evidence").child(status_line(Glyph::Done, words.clone(), "ink-secondary", "caption-md", theme)), Role::Status, words)
        }
        None => {
            let words = "Saving evidence…";
            let saving = theme.text("caption-md").apply(div().id("run-receipt.evidence")).text_color(theme.color("ink-secondary")).child(words);
            labelled(saving, Role::Status, words)
        }
    });
    let kept = (!finished && !lines.is_empty()).then(|| {
        theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary")).child("Partial output kept.")
    });
    let output = (!lines.is_empty()).then(|| {
        let rows = lines.iter().map(|line| line_row("run-receipt", line, theme));
        labelled(code_surface("run-receipt.lines", theme).children(rows), Role::List, "Check output")
    });
    let receipt = div().id("run-receipt").flex().flex_col().gap(theme.space("2"))
        .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(title.clone()))
        .child(match shape {
            Some(shape) => status_line(shape, words, tone, "mono-sm", theme),
            None => theme.text("mono-sm").apply(div()).text_color(theme.color(tone)).child(words),
        })
        .children(output)
        .children(kept)
        .children(evidence);
    Some(labelled(receipt, Role::Region, format!("{title}, {spoken}")))
}

/// The action card's Open Sitting: the slice has no Sittings.
const NO_SITTINGS: &str = "Sittings aren't in this build.";

/// Why Approve is disabled while the feed is down.
const OFFLINE_WHY: &str = "Offline. Approve once the feed reconnects.";

/// Approve's words from the press until Fleet records it.
const APPROVING: &str = "Approving…";

/// `text` with each number held to the word before it, as "rev 4", "PR 7" or "Step 2", by a no-break space, so a
/// wrapping line never parts them.
fn bound(text: &str) -> String {
    let mut held = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    let mut after_letter = false;
    while let Some(c) = chars.next() {
        let number_next = chars.peek().is_some_and(|next| next.is_ascii_digit() || *next == '#');
        held.push(if c == ' ' && after_letter && number_next { '\u{a0}' } else { c });
        after_letter = c.is_alphabetic();
    }
    held
}

/// Whether the approval's state leaves the card with nothing to press: Approve gone (approved) or disabled (stale,
/// offline). The card itself then holds focus and is the tab stop in Approve's place.
fn settled(state: &str) -> bool {
    matches!(state, "approved" | "stale" | "offline")
}

/// Moves focus from Approve to the card when Approve goes or is disabled, so the card's new state is what is read
/// next and focus is never left on nothing. The block that draws the card calls it before each draw.
pub fn hold_card_focus(slice: &Slice, approve: &FocusHandle, card: &FocusHandle, window: &mut Window, cx: &mut App) {
    if settled(slice.approval_state()) && approve.is_focused(window) {
        window.focus(card, cx);
    }
}

/// The First mate's note asking for an approval, 10B's note card and the native compact action card's keys: the
/// avatar, the note and its time, then what the approval's state allows. Approve is pressed or ⌘↵ is typed while
/// focus is in the card; the press reads "Approving…" at once and locks the card until Fleet answers, so it is never
/// sent twice, and Approve holds its width through both words. With `keys`, false below `keycaps_hidden_below`, Approve
/// and Retry show ⌘↵ as a keycap. Open Sitting is disabled with its reason. Once Approve goes or is disabled, the card
/// is a focusable group named by its new state, with `card_focus`. A number keeps to the word before it on the card.
#[allow(clippy::too_many_arguments)]
pub fn action_card(
    slice: &Slice,
    note: &str,
    approve: &FocusHandle,
    card_focus: &FocusHandle,
    press: Option<Press>,
    keys: bool,
    window: &Window,
    theme: &Arc<ThemeSnapshot>,
    reduce_motion: bool,
) -> Labelled {
    let role = "first-mate";
    let name = &registry().crew.roles[role].name;
    let view = slice.approval.as_ref();
    let state = slice.approval_state();
    let time = view.map(|view| clock(&view.requested_at).to_owned());
    let words = view.and_then(|view| view.approval.title.clone()).unwrap_or_else(|| "Approve".into());
    let step = view.and_then(|view| view.step.title.clone()).unwrap_or_default();
    let approve_words = [SharedString::from(bound(&words)), SharedString::from(APPROVING)];
    // A pressable's words, then ⌘↵ where `shown`; a locked button keeps the keycap's room, so its width holds.
    let with_keys = |label: Div, shown: bool| div().flex().items_center().gap(theme.space("2")).child(label)
        .children(keys.then(|| keycap("⌘↵", "on-primary", "on-primary", theme).debug_selector(|| "action-card.keys".into()).when(!shown, |cap| cap.invisible())));
    let pressable = |id: &'static str, words: String, look: Look| {
        let label = widest_of(bound(&words), if id == "action-card.approve" { &approve_words[..] } else { &[] });
        let pressed = button(id, with_keys(label, true), approve, look, window, theme);
        let pressed = match press.clone() {
            Some(press) => pressed.on_click(move |_, window, cx| press(window, cx)),
            None => pressed,
        };
        labelled(pressed.aria_description("⌘↵"), Role::Button, words)
    };
    // A locked button keeps its look and its focus, so a keyboard press doesn't drop focus, but takes no press.
    let locked = |why: &str| {
        let label = with_keys(widest_of(APPROVING, &approve_words), false);
        inert(button("action-card.approve", label, approve, Look::Filled, window, theme).tab_stop(false), Role::Button, APPROVING, why.to_owned(), theme)
    };
    // The card's name and description once Approve goes or is disabled: its new state, then what it says.
    let mut settled_as: Option<(String, String)> = None;
    let text = |words: String, ink: &str| theme.text("body-sm").apply(div()).min_w_0().text_color(theme.color(ink)).child(words);
    let (said, approve_button): (Option<Div>, Option<Labelled>) = match (state, view.map(|view| &view.state)) {
        ("requested", _) => (None, Some(pressable("action-card.approve", words, Look::Filled))),
        ("pressed", _) => (None, Some(locked("Sending your approval."))),
        ("sending", _) => (None, Some(locked("Waiting for Fleet to record it."))),
        ("approved", Some(ApprovalState::Approved { by, at, revision })) => {
            let line = format!("Approved by {} · {} · rev {revision}", by.label(), clock(at));
            settled_as = Some((format!("Approved · {step} · rev {revision}"), line.clone()));
            (Some(status_line(Glyph::Done, bound(&line), "success", "body-sm", theme)), None)
        }
        ("stale", Some(ApprovalState::Stale { current_revision, prior })) => {
            let why = format!("The plan changed to rev {current_revision}. Approve returns when Fleet sends the new request.");
            settled_as = Some((format!("Plan changed · {step} · rev {current_revision}"), why.clone()));
            let prior = prior.as_ref().map(|prior| {
                let decision = match prior.decision {
                    Decision::Approved => "approved",
                    Decision::Declined => "declined",
                };
                text(bound(&format!("Earlier: {decision} by {} · {} · rev {}", prior.by.label(), clock(&prior.at), prior.revision)), "ink-secondary")
            });
            let said = div().flex().flex_col().gap(theme.space("1"))
                .child(status_line(Glyph::Decision, bound(&why), "attention", "body-sm", theme)).children(prior);
            (Some(said), Some(disabled_button("action-card.approve", words, why, theme)))
        }
        ("refused", Some(ApprovalState::Refused { reason })) => {
            let error = State::Error(reason.clone());
            // Retry takes Approve's place as the card's one action, so it is Filled as Approve was.
            let retry = error.recover().map_or("Retry", |(words, _)| words);
            let said = div().flex().flex_wrap().items_center().gap(theme.space("2")).child(state_chip(&error, theme)).child(text(reason.clone(), "ink-primary"));
            (Some(said), Some(pressable("action-card.retry", retry.into(), Look::Filled)))
        }
        ("offline", _) => {
            let revision = view.map_or(0, |view| view.revision);
            settled_as = Some((format!("Offline · {step} · rev {revision}"), OFFLINE_WHY.into()));
            let said = div().flex().flex_wrap().items_center().gap(theme.space("2")).child(state_chip(&State::Offline, theme))
                .child(text("Nothing is queued while offline.".into(), "ink-secondary"));
            (Some(said), Some(disabled_button("action-card.approve", words, OFFLINE_WHY, theme)))
        }
        _ => (None, None),
    };
    let sitting = disabled_button("action-card.sitting", "Open Sitting", NO_SITTINGS, theme);
    let head = div().flex().items_start().gap(theme.space("2"))
        .child(theme.text("body-md").apply(div()).flex_1().min_w_0().text_color(theme.color("ink-primary")).child(bound(note)))
        .children(time.clone().map(|time| theme.text("mono-sm").apply(div()).flex_none().text_color(theme.color("ink-muted")).child(time)));
    let buttons = div().flex().flex_wrap().gap(theme.space("2")).pt(theme.space("1")).children(approve_button).child(sitting);
    let body = div().flex_1().min_w_0().flex().flex_col().gap(theme.space("2")).child(head).children(said).child(buttons);
    let shortcut = press.filter(|_| matches!(state, "requested" | "refused"));
    let radius = theme.length("radius-md");
    let card = div().id("action-card").relative().track_focus(card_focus).when(settled(state), |card| card.tab_stop(true)).flex().items_start().gap(theme.space("3")).p(theme.space("3"))
        .rounded(radius).bg(theme.color("card")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .on_key_down(move |event: &KeyDownEvent, window, cx| {
            let keystroke = &event.keystroke;
            if keystroke.key == "enter" && keystroke.modifiers.platform && !keystroke.modifiers.shift {
                if let Some(press) = &shortcut {
                    press(window, cx);
                }
                cx.stop_propagation();
            }
        })
        .child(avatar_at(role, "neutral", AVATAR, theme, reduce_motion))
        .child(body)
        .children(card_focus.is_focused(window).then(|| ring_around(radius, theme).debug_selector(|| "action-card.ring".into())));
    if let Some((spoken, said)) = settled_as.filter(|_| settled(state)) {
        return labelled(card.aria_description(said), Role::Group, spoken);
    }
    let spoken = [Some(format!("{name}'s note")), time].into_iter().flatten().collect::<Vec<_>>().join(", ");
    labelled(card, Role::Group, spoken)
}

#[cfg(test)]
#[path = "live_tests.rs"]
mod tests;
