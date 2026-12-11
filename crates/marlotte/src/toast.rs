//! The toast: one short line about what an edit just did, with an optional Undo, at the bottom centre of the surface
//! that holds it. One at a time: showing another replaces it. It hides after [`HIDE_AFTER`], and stays while the
//! pointer is over it or its Undo has focus (ledger `voyage-slice-rulings-2026-12-10`, D1). It floats over content,
//! so it is flat, with the `elevated` fill and a 1pt `divider` edge (`popover-divider-edge`).
//!
//! The toast is not a live region: the surface that made the edit announces it, and announces its undoing, once.

use std::time::{Duration, Instant};

use gpui::{div, ease_in_out, prelude::*, Animation, AnimationExt, Context, FocusHandle, Role, SharedString, Subscription, Task, Window};

use crate::labels::labelled;
use crate::shared_states::{button, Look, Run};
use crate::theme::{self, registry::registry};

/// How long a toast shows while nothing holds it.
pub const HIDE_AFTER: Duration = Duration::from_secs(5);

pub struct Toast {
    words: Option<SharedString>,
    /// What Undo does; a toast without one draws no Undo.
    undo_run: Option<Run>,
    pub undo: FocusHandle,
    /// Counts each toast shown, so a new one enters afresh.
    shown: usize,
    hovered: bool,
    focused: bool,
    /// The hide timer's time left, which runs from `since` and stops while the toast is held.
    left: Duration,
    since: Option<Instant>,
    timer: Option<Task<()>>,
    watching: Vec<Subscription>,
    /// What it draws under: the app's appearance, or its page's scope.
    pub scope: theme::Scope,
}

impl Toast {
    pub fn new(cx: &mut Context<Self>) -> Self {
        Self {
            words: None,
            undo_run: None,
            undo: cx.focus_handle().tab_stop(true),
            shown: 0,
            hovered: false,
            focused: false,
            left: HIDE_AFTER,
            since: None,
            timer: None,
            watching: Vec::new(),
            scope: theme::Scope::App,
        }
    }

    /// The toast's line, while it shows.
    pub fn words(&self) -> Option<&SharedString> {
        self.words.as_ref()
    }

    pub fn offers_undo(&self) -> bool {
        self.words.is_some() && self.undo_run.is_some()
    }

    /// Shows `words` in place of any toast showing, with its hide timer from the start.
    pub fn show(&mut self, words: impl Into<SharedString>, undo: Option<Run>, cx: &mut Context<Self>) {
        self.words = Some(words.into());
        // A new toast is not under the pointer until a move says so, and one with no Undo has nothing to focus.
        self.hovered = false;
        self.focused &= undo.is_some();
        self.undo_run = undo;
        self.shown += 1;
        self.left = HIDE_AFTER;
        self.since = None;
        self.timer = None;
        self.resume(cx);
        cx.notify();
    }

    pub fn dismiss(&mut self, cx: &mut Context<Self>) {
        self.words = None;
        self.undo_run = None;
        (self.hovered, self.focused) = (false, false);
        self.since = None;
        self.timer = None;
        cx.notify();
    }

    fn held(&self) -> bool {
        self.hovered || self.focused
    }

    /// Stops the hide timer, keeping the time it had left.
    fn pause(&mut self, cx: &Context<Self>) {
        if let Some(since) = self.since.take() {
            self.left = self.left.saturating_sub(cx.background_executor().now() - since);
            self.timer = None;
        }
    }

    /// Runs the hide timer on from where it stopped, unless the toast is held or gone.
    fn resume(&mut self, cx: &mut Context<Self>) {
        if self.words.is_none() || self.held() || self.since.is_some() {
            return;
        }
        self.since = Some(cx.background_executor().now());
        let left = self.left;
        self.timer = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(left).await;
            this.update(cx, |toast, cx| toast.dismiss(cx)).ok();
        }));
    }

    fn set_held(&mut self, hovered: Option<bool>, focused: Option<bool>, cx: &mut Context<Self>) {
        self.hovered = hovered.unwrap_or(self.hovered);
        self.focused = focused.unwrap_or(self.focused);
        match self.held() {
            true => self.pause(cx),
            false => self.resume(cx),
        }
    }

    fn watch(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.watching.is_empty() {
            let undo = self.undo.clone();
            self.watching.push(cx.on_focus(&undo, window, |toast, _, cx| toast.set_held(None, Some(true), cx)));
            self.watching.push(cx.on_blur(&undo, window, |toast, _, cx| toast.set_held(None, Some(false), cx)));
        }
    }
}

impl Render for Toast {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.watch(window, cx);
        let Some(words) = self.words.clone() else { return div().into_any_element() };
        let theme = self.scope.theme(cx);
        let undo = self.undo_run.clone().map(|run| {
            let pressed = button("toast-undo", "Undo ⌘Z", &self.undo, Look::Open, window, &theme)
                .debug_selector(|| "toast-undo".into())
                .aria_keyshortcuts("Meta+Z")
                .on_click(move |_, window, cx| run(window, cx));
            div().flex_none().child(labelled(pressed, Role::Button, "Undo"))
        });
        // Kept to the width it is given, its words wrapping before Undo is pushed out.
        let toast = div().id("toast").debug_selector(|| "toast".into()).max_w_full()
            .flex().items_center().gap(theme.space("4")).px(theme.space("4")).py(theme.space("3"))
            .rounded(theme.length("radius-md")).bg(theme.color("elevated"))
            .border(theme.layout("hairline")).border_color(theme.color("divider"))
            .on_hover(cx.listener(|toast, hovered: &bool, _, cx| toast.set_held(Some(*hovered), None, cx)))
            .child(theme.text("body-sm").apply(div()).min_w_0().debug_selector(|| "toast-words".into())
                .text_color(theme.color("ink-primary")).child(words.clone()))
            .children(undo);
        let toast = labelled(toast, Role::Group, words);
        // It comes in at the popover's pace, and under Reduce Motion it is simply there.
        if theme.reduce_motion(cx) {
            return toast.into_any_element();
        }
        let motion = &registry().host.motion;
        let ms = motion.transitions.get("popover").and_then(|step| motion.durations_ms.get(step)).copied().unwrap_or(0);
        div().max_w_full().child(toast).with_animation(("toast-enter", self.shown), Animation::new(Duration::from_millis(ms)).with_easing(ease_in_out),
            |toast, delta| toast.opacity(delta)).into_any_element()
    }
}
