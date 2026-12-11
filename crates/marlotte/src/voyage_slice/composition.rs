//! 10B, the slice's workspace whole: the top bar over the sidebar and the Voyage's block page, the Voyage header
//! above two columns of blocks. The left column holds the plan and the linked resources, the right the live check run
//! and the First mate's note. The page's blocks are the workspace fixture's, each drawn by the host from the slice's
//! state. No `voyage.atmosphere` slot is placed (the scope's decision 1).
//!
//! A theme switch keeps what the person made of it: a [`ViewState`] is taken from the layout before the switch and
//! given back to the one after.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

use gpui::{div, prelude::*, AnyElement, App, Context, Entity, FocusHandle, Role, Task, Window};
use serde_json::{json, Value};

use super::lab::measure;
use super::live::{action_card, hold_card_focus, live_output, run_receipt, ticks, Follow, Ticker};
use super::rows::{plan_step_row, resource_row, Pointer};
use super::shell::{layout_at, top_bar, voyage_header, Columns, SidebarShell, TopBarFocus, TopBarState};
use super::workspace::{workspace, Column, WORKSPACE};
use super::Slice;
use crate::labels::labelled;
use crate::plugin_host::page::Page;
use crate::plugin_host::{manifest, register, Plugin, Refusal, HOST_NS};
use crate::plugin_proof::FLEET_MANIFEST;
use crate::shared_states::Run;
use crate::theme::registry::registry;
use crate::theme;
use crate::view_state::{AcrossSwitch, ViewState};

/// The kinds the host draws itself in the slice: every block but the check run, which Fleet checks registers.
pub const HOST_MANIFEST: &str = r#"{
  "id": "marlotte.voyage",
  "name": "Marlotte",
  "version": "1.0.0",
  "host": true,
  "kinds": [
    { "id": "voyage-plan", "label": "Voyage plan", "size": { "min": 180, "default": 180, "max": 640 }, "draw": [] },
    { "id": "linked-resources", "label": "Linked resources", "size": { "min": 180, "default": 180, "max": 640 }, "draw": [] },
    { "id": "crew-note", "label": "Crew note", "size": { "min": 180, "default": 180, "max": 640 }, "draw": [] }
  ]
}"#;

/// Registers the slice's kinds: Fleet checks' check run and the host's own. Either may be registered already.
pub fn install(cx: &mut App) -> Result<(), Refusal> {
    for json in [FLEET_MANIFEST, HOST_MANIFEST] {
        match register(Plugin { manifest: manifest(json)?, view: None }, cx) {
            Ok(()) | Err(Refusal::DuplicatePlugin(_)) => {}
            Err(refusal) => return Err(refusal),
        }
    }
    Ok(())
}

/// The workspace fixture's blocks as interchange instances, each placed in its column in fixture order.
pub fn block_specs() -> Vec<Value> {
    let raw: Value = serde_json::from_str(WORKSPACE).expect("the workspace fixture is JSON");
    let mut placed = [0, 0];
    workspace().blocks.iter().zip(raw["blocks"].as_array().expect("the workspace has blocks")).map(|(block, raw)| {
        let (column, at) = match block.column {
            Column::Left => ("left", &mut placed[0]),
            Column::Right => ("right", &mut placed[1]),
        };
        let index = *at;
        *at += 1;
        json!({
            "spec_version": 1,
            "kind": block.kind,
            "instance_id": block.id,
            "label": block.title,
            "source": raw["source"],
            "fields": {},
            "extensions": { HOST_NS: { "placement": { "column": column, "index": index } } },
        })
    }).collect()
}

/// The slice's state as the blocks draw it, and the tab stops and choices inside them.
pub struct Live {
    pub slice: Slice,
    pub follow: Follow,
    pub ticker: Ticker,
    /// The plan step chosen, by ID.
    pub step: Option<String>,
    steps: RefCell<HashMap<String, FocusHandle>>,
    pub resource: FocusHandle,
    pub approve: FocusHandle,
    pub card: FocusHandle,
}

impl Live {
    pub fn new(slice: Slice, cx: &mut App) -> Self {
        Live {
            slice,
            follow: Follow::new(cx),
            ticker: Ticker::default(),
            step: None,
            steps: RefCell::default(),
            resource: cx.focus_handle().tab_stop(true),
            approve: cx.focus_handle(),
            card: cx.focus_handle(),
        }
    }

    /// A plan step's row's tab stop, made the first time the step is drawn.
    pub fn step_focus(&self, id: &str, cx: &App) -> FocusHandle {
        self.steps.borrow_mut().entry(id.to_owned()).or_insert_with(|| cx.focus_handle().tab_stop(true)).clone()
    }

    /// What block `instance` holds, drawn from the slice now.
    fn content(this: &Entity<Self>, instance: &str, window: &Window, cx: &mut App) -> Option<AnyElement> {
        let theme = theme::current(cx);
        let (reduce_motion, now) = (cx.reduce_motion(), cx.background_executor().now());
        let keys = f32::from(window.viewport_size().width) >= registry().host.layout["keycaps_hidden_below"];
        let live = this.read(cx);
        let list = |id: &'static str| div().id(id).flex().flex_col().gap(theme.space("2"));
        Some(match instance {
            "b_plan" => {
                let rows = live.slice.steps.iter().map(|view| {
                    let id = view.step.step.id.clone();
                    let chosen = this.downgrade();
                    let press: Run = Rc::new(move |_, cx| {
                        chosen.update(cx, |live, cx| {
                            live.step = Some(id.clone());
                            cx.notify();
                        }).ok();
                    });
                    let focus = live.step_focus(&view.step.step.id, cx);
                    let selected = live.step.as_deref() == Some(view.step.step.id.as_str());
                    plan_step_row(view, selected, &focus, Pointer::Away, Some(press), window, &theme)
                });
                labelled(list("plan-steps").children(rows), Role::List, "Plan steps").into_any_element()
            }
            "b_resources" => {
                let block = workspace().blocks.iter().find(|block| block.id == instance)?;
                let rows = block.resources.iter().map(|resource| resource_row(resource, &live.resource, Pointer::Away, window, &theme, reduce_motion));
                labelled(list("linked-resources").children(rows), Role::List, "Linked resources").into_any_element()
            }
            "b_checks" => match run_receipt(&live.slice, &theme) {
                Some(receipt) => receipt.into_any_element(),
                None => live_output(&live.slice, &live.follow, &live.ticker, now, window, &theme).into_any_element(),
            },
            "b_note" => {
                let note = workspace().blocks.iter().find(|block| block.id == instance)?.note.clone()?;
                let pressed = this.downgrade();
                let press: Run = Rc::new(move |_, cx| {
                    pressed.update(cx, |live, cx| {
                        if live.slice.press_approve() {
                            cx.notify();
                        }
                    }).ok();
                });
                action_card(&live.slice, &note, &live.approve, &live.card, Some(press), keys, window, &theme, reduce_motion).into_any_element()
            }
            _ => return None,
        })
    }
}

/// The workspace window's whole content, 10B.
pub struct Workspace10b {
    pub shell: Entity<SidebarShell>,
    pub page: Entity<Page>,
    pub live: Entity<Live>,
    pub focus: TopBarFocus,
    pub customising: bool,
    /// The window's width as last laid out.
    width: Rc<Cell<f32>>,
    /// The wait for the run's count's next second, while it counts.
    tick: Option<Task<()>>,
    kept: AcrossSwitch<ViewState>,
}

impl Workspace10b {
    /// The workspace with the slice at `slice`, at `width` points until it is first laid out.
    pub fn new(slice: Slice, width: f32, cx: &mut Context<Self>) -> Self {
        let focus = TopBarFocus::new(cx);
        let shell = cx.new(|cx| {
            let mut shell = SidebarShell::new(workspace(), "voyages", slice.clone(), None, cx);
            shell.return_focus_to(focus.toggle.clone());
            shell
        });
        let live = cx.new(|cx| Live::new(slice, cx));
        let page = cx.new(|cx| {
            let mut page = Page::new(block_specs(), cx);
            let drawn = live.clone();
            page.content = Some(Rc::new(move |instance, window, cx| Live::content(&drawn, instance, window, cx)));
            page.above = Some(Rc::new(|theme| div().pb(theme.space("4")).child(voyage_header(workspace(), theme)).into_any_element()));
            cx.observe(&live, |_, _, cx| cx.notify()).detach();
            page
        });
        cx.observe(&shell, |_, _, cx| cx.notify()).detach();
        Workspace10b { shell, page, live, focus, customising: false, width: Rc::new(Cell::new(width)), tick: None, kept: AcrossSwitch::new() }
    }

    /// The slice moves on: the blocks and the sidebar's presence draw it.
    pub fn set_slice(&mut self, slice: Slice, cx: &mut Context<Self>) {
        self.shell.update(cx, |shell, cx| {
            shell.slice = slice.clone();
            cx.notify();
        });
        self.live.update(cx, |live, cx| {
            live.slice = slice;
            cx.notify();
        });
    }

    pub fn set_customising(&mut self, customising: bool, cx: &mut Context<Self>) {
        self.customising = customising;
        self.page.update(cx, |page, cx| {
            page.customising = customising;
            cx.notify();
        });
    }
}

impl Render for Workspace10b {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let mut kept = std::mem::take(&mut self.kept);
        let back = kept.frame(theme.generation, window, |window| ViewState::capture(self, window, cx));
        self.kept = kept;
        if let Some(back) = back {
            back.restore(self, window, cx);
        }

        let width = self.width.get();
        let stacked = layout_at(width, self.shell.read(cx).width()).columns == Columns::Stacked;
        self.shell.update(cx, |shell, _| shell.fit(width));
        self.page.update(cx, |page, _| page.stacked = stacked);
        let (slice, approve, card) = {
            let live = self.live.read(cx);
            (live.slice.clone(), live.approve.clone(), live.card.clone())
        };
        hold_card_focus(&slice, &approve, &card, window, cx);
        // Changing words aren't motion, so the count ticks under Reduce Motion too.
        self.tick = ticks(&slice).then(|| {
            let wait = self.live.read(cx).ticker.next(cx.background_executor().now());
            cx.spawn(async move |this, cx| {
                cx.background_executor().timer(wait).await;
                this.update(cx, |this, cx| this.page.update(cx, |_, cx| cx.notify())).ok();
            })
        });

        let (open, overlay) = {
            let shell = self.shell.read(cx);
            (shell.open, shell.mode == super::shell::Sidebar::Overlay)
        };
        let shell = self.shell.clone();
        let toggle: Run = Rc::new(move |window, cx| shell.update(cx, |shell, cx| shell.toggle(window, cx)));
        let this = cx.entity().downgrade();
        let customise: Run = Rc::new(move |_, cx| {
            this.update(cx, |workspace, cx| {
                workspace.set_customising(!workspace.customising, cx);
                cx.notify();
            }).ok();
        });
        let state = TopBarState {
            width,
            sidebar_open: open,
            customising: self.customising,
            fixture: true,
            more_open: false,
            toggle: Some(toggle),
            customise: Some(customise),
            more: None,
        };
        let bar = top_bar(workspace(), &self.focus, state, window, &theme);
        // The content's tab stops follow the overlay's, which follow the bar's.
        let content = div().id("workspace.content").tab_group().tab_index(1).tab_stop(false).flex_1().min_w_0().flex()
            .child(self.page.clone());
        let body = div().relative().flex().flex_1().min_h_0()
            .when(!overlay, |body| body.child(self.shell.clone()))
            .child(content)
            .when(overlay, |body| body.child(self.shell.clone()));
        div().size_full().relative().flex().flex_col().bg(theme.color("surface"))
            .child(measure(&self.width, cx))
            .child(bar)
            .child(body)
    }
}

#[cfg(test)]
#[path = "composition_tests.rs"]
mod tests;
