//! The slice's components as the Design Lab mounts them: each state drawn from the workspace fixture and the event
//! script's marks, redrawn from the current theme on every render.

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::sync::Arc;

use gpui::{canvas, div, prelude::*, px, AnyElement, AnyView, App, Context, Entity, FocusHandle, Pixels, Role, Task, Window};

use super::live::{action_card, hold_card_focus, live_output, run_receipt, ticks, Follow, Ticker};
use super::rows::{nav_row, plan_step_row, resource_row, Pointer};
use super::shell::{presence_card, search_field, top_bar, voyage_header, Sidebar, SidebarShell, TopBarFocus, TopBarState};
use super::workspace::workspace;
use super::{at_mark, Slice, StepView};
use crate::design_lab::catalogue::scoped_page;
use crate::design_lab::{measured, Content, LabScope};
use crate::fleet::Feed;
use crate::glyphs::{glyph, Glyph};
use crate::labels::labelled;
use crate::plugin_host::page::{Page, Spot, PRESETS};
use crate::plugin_proof::column_specs;
use crate::shared_states::{button, closed_floating, disabled_button, focus_tip, keycap, menu, open_floating, segmented, Look, MenuItem, Run, Segment};
use crate::theme::registry::registry;
use crate::theme::{self, ThemeSnapshot};

type Draw = fn(&str, &FocusHandle, &Content, &Arc<ThemeSnapshot>, &mut Window, &mut Context<Specimen>) -> AnyElement;

/// One component in one state, with a focus handle of its own for the states that focus it, drawn with its scope's
/// snapshot. The draw reports its content where it has a size of its own.
pub struct Specimen {
    state: String,
    focus: FocusHandle,
    scope: theme::Scope,
    content: Content,
    draw: Draw,
}

impl Render for Specimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        (self.draw)(&self.state.clone(), &self.focus.clone(), &self.content.clone(), &theme, window, cx)
    }
}

/// Mounts `draw` in `state` under the Lab's scope, focused where the state's name says so.
fn specimen(state: &str, scope: &LabScope, draw: Draw, window: &mut Window, cx: &mut App) -> AnyView {
    let view = cx.new(|cx| Specimen { state: state.to_owned(), focus: cx.focus_handle(), scope: scope.theme.clone(), content: scope.content.clone(), draw });
    if state.contains("focused") {
        let focus = view.read(cx).focus.clone();
        window.focus(&focus, cx);
    }
    view.into()
}

fn pointer(state: &str) -> Pointer {
    match state {
        "hover" => Pointer::Over,
        "pressed" => Pointer::Down,
        _ => Pointer::Away,
    }
}

/// A row on the surface it sits on in the slice, padded as the document pads, in a column as narrow as the slice
/// draws one: close to the width of 10B's half column, and inside the frame at every Lab width.
fn ground(role: &str, content: &Content, theme: &ThemeSnapshot, row: impl IntoElement) -> AnyElement {
    grounded(role, theme.layout("narrow_min_width"), content, theme, row)
}

/// The live output's and the receipt's column: wider than a row's, so their check lines read at length.
const WIDE_COLUMN: f32 = 640.;

/// A wide component on its surface, padded as the document pads, at [`WIDE_COLUMN`] or the frame, whichever is less.
fn wide_ground(role: &str, content: &Content, theme: &ThemeSnapshot, row: impl IntoElement) -> AnyElement {
    grounded(role, px(WIDE_COLUMN), content, theme, row)
}

fn grounded(role: &str, most: Pixels, content: &Content, theme: &ThemeSnapshot, row: impl IntoElement) -> AnyElement {
    div().size_full().bg(theme.color(role)).p(theme.layout("document_padding"))
        .child(measured(content, div().w_full().child(row)).w_full().max_w(most)).into_any_element()
}

/// A component of its own size on `role`, padded as the document pads, reporting its content.
fn padded(role: &str, content: &Content, theme: &ThemeSnapshot, component: impl IntoElement) -> AnyElement {
    div().size_full().bg(theme.color(role)).p(theme.layout("document_padding")).child(div().flex().child(measured(content, component)))
        .into_any_element()
}

pub fn nav_row_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, focus, content, theme, window, _| {
        let id = if state == "disabled" { "skiffs" } else { "voyages" };
        let place = workspace().places.iter().find(|place| place.id == id).expect("the workspace has the place");
        let row = nav_row(place, state.starts_with("selected"), focus, pointer(state), None, window, theme);
        // The sidebar's own width and inset, so the row reads at the size the slice draws it.
        div().size_full().child(div().h_full().w(theme.layout("sidebar_width")).bg(theme.color("sidebar")).p(theme.space("3"))
            .child(measured(content, div().w_full().child(row)))).into_any_element()
    }, window, cx)
}

/// The script's steps at its streaming mark, and its failed one.
fn step(state: &str) -> StepView {
    let (mark, id) = match state {
        "running" | "running-selected" => ("rest", "st_2"),
        "done" => ("rest", "st_1"),
        "failed" => ("failed", "st_2"),
        _ => ("rest", "st_3"),
    };
    at_mark(mark).steps.into_iter().find(|view| view.step.step.id == id).expect("the script names the step")
}

pub fn plan_step_row_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, focus, content, theme, window, _| {
        let is_selected = matches!(state, "selected" | "running-selected");
        ground("surface", content, theme, plan_step_row(&step(state), is_selected, focus, Pointer::Away, None, window, theme))
    }, window, cx)
}

pub fn resource_row_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, focus, content, theme, window, cx| {
        let resource = workspace().blocks.iter().flat_map(|block| &block.resources).next().expect("the workspace has a resource");
        ground("surface", content, theme, resource_row(resource, focus, pointer(state), window, theme, theme.reduce_motion(cx)))
    }, window, cx)
}

/// More's menu, as `open_floating` knows it.
pub const MORE_MENU: &str = "top-bar.menu";

/// The navigation shell at the frame's width: the top bar over the sidebar and the Voyage header, or the top bar
/// alone. The sidebar lies inline or over the content as the width sets, and ☰, More and Customize blocks work.
pub struct ShellSpecimen {
    pub shell: Entity<SidebarShell>,
    focus: TopBarFocus,
    customising: bool,
    more_open: bool,
    /// The frame's width as last laid out.
    width: Rc<Cell<f32>>,
    /// The overlay state's sidebar lies over the content at any width.
    forced: bool,
    /// Whether the sidebar and content are drawn under the bar.
    body: bool,
    /// A block page drawn as the content in place of the Voyage header.
    pub page: Option<Entity<Page>>,
    scope: theme::Scope,
}

impl ShellSpecimen {
    fn mount(state: &str, scope: &LabScope, body: bool, page: Option<Entity<Page>>, window: &mut Window, cx: &mut App) -> AnyView {
        let focus = TopBarFocus::new(cx);
        let forced = state == "overlay";
        let shell = cx.new(|cx| {
            let mut shell = SidebarShell::new(workspace(), "voyages", at_mark("rest"), None, cx);
            shell.return_focus_to(focus.toggle.clone());
            shell.scope = scope.theme.clone();
            match state {
                "min" => shell.set_width(0., cx),
                "max" => shell.set_width(f32::MAX, cx),
                "resizing" => shell.hold_drag(280., cx),
                "overlay" => shell.mode = Sidebar::Overlay,
                _ => {}
            }
            shell
        });
        let focused = match state {
            "edge-focused" => Some(shell.read(cx).edge().clone()),
            "overlay" => shell.read(cx).selected_row().cloned(),
            "toggle-focused" => Some(focus.toggle.clone()),
            "more-open" => Some(focus.menu_customise.clone()),
            _ => None,
        };
        if let Some(focused) = focused {
            window.focus(&focused, cx);
        }
        let more_open = state == "more-open";
        let customising = state == "customising";
        let width = Rc::new(Cell::new(1440.));
        cx.new(|_| ShellSpecimen { shell, focus, customising, more_open, width, forced, body, page, scope: scope.theme.clone() }).into()
    }
}

impl Render for ShellSpecimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        let width = self.width.get();
        let forced = self.forced;
        self.shell.update(cx, |shell, _| if !forced { shell.fit(width) });
        let (open, overlay) = {
            let shell = self.shell.read(cx);
            (shell.open, shell.mode == Sidebar::Overlay)
        };
        let shell = self.shell.clone();
        let toggle: Run = Rc::new(move |window, cx| shell.update(cx, |shell, cx| shell.toggle(window, cx)));
        let this = cx.entity().downgrade();
        let customise: Run = Rc::new({
            let this = this.clone();
            move |_, cx| {
                this.update(cx, |specimen, cx| {
                    specimen.customising = !specimen.customising;
                    cx.notify();
                }).ok();
            }
        });
        let more: Run = Rc::new(move |window, cx| {
            let Some(open) = this.read_with(cx, |specimen, _| !specimen.more_open).ok() else { return };
            if open {
                let shut = this.clone();
                let close: Run = Rc::new(move |_, cx| {
                    shut.update(cx, |specimen, cx| {
                        specimen.more_open = false;
                        cx.notify();
                    }).ok();
                });
                open_floating(MORE_MENU, close, window, cx);
            } else {
                closed_floating(MORE_MENU, cx);
            }
            this.update(cx, |specimen, cx| {
                specimen.more_open = open;
                if open {
                    window.focus(&specimen.focus.menu_customise, cx);
                }
                cx.notify();
            }).ok();
        });
        let state = TopBarState {
            width,
            sidebar_open: open,
            customising: self.customising,
            fixture: true,
            more_open: self.more_open,
            toggle: Some(toggle),
            customise: Some(customise),
            more: Some(more),
        };
        let bar = top_bar(workspace(), &self.focus, state, window, &theme);
        // The content's tab stops follow the overlay's, which follow the bar's.
        let content = div().id("shell.content").tab_group().tab_index(1).tab_stop(false).flex_1().min_w_0()
            .map(|content| match &self.page {
                // The page pads itself.
                Some(page) => content.flex().child(page.clone()),
                None => content.p(theme.layout("document_padding")).child(voyage_header(workspace(), &theme)),
            });
        let body = div().relative().flex().flex_1().min_h_0()
            .when(!overlay, |body| body.child(self.shell.clone()))
            .child(content)
            .when(overlay, |body| body.child(self.shell.clone()));
        div().size_full().relative().flex().flex_col().bg(theme.color("surface"))
            .child(measure(&self.width, cx))
            .child(bar)
            .when(self.body, |shell| shell.child(body))
    }
}

/// Keeps `width` at the parent's laid-out width, and redraws the specimen when it changes. The parent is `relative`.
pub(crate) fn measure<T: 'static>(width: &Rc<Cell<f32>>, cx: &Context<T>) -> impl IntoElement {
    let (width, this) = (width.clone(), cx.entity().downgrade());
    canvas(move |bounds, _, cx| {
        let now = f32::from(bounds.size.width);
        if (now - width.get()).abs() > 0.5 {
            width.set(now);
            cx.defer(move |cx| {
                this.update(cx, |_, cx| cx.notify()).ok();
            });
        }
    }, |_, _, _, _| {}).absolute().size_full()
}

pub fn sidebar_shell_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    ShellSpecimen::mount(state, scope, true, None, window, cx)
}

pub fn top_bar_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    ShellSpecimen::mount(state, scope, false, None, window, cx)
}

/// The inspector in the shell, over the two-column page: beside the blocks where the frame holds the sidebar, the
/// content's least width and the inspector, and a sheet in their place below that. `open` inspects the upper check
/// run set to Standard, whose kind can't take Compact or Tall; `custom-height` the audit at its own 340, which is no
/// preset; `segment-focused` the audit with Tall focused; `shared-source` a second view of the upper check run in the
/// right column.
pub fn inspector_panel_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let page = scoped_page(column_specs(), scope, cx);
    page.update(cx, |page, cx| {
        // Left: the two check runs; right: the audit.
        let (pack, audit) = (page.blocks[0].clone(), page.blocks[2].clone());
        let inspected = match state {
            "open" => {
                page.set_preset(pack.entity_id(), "Standard", cx).expect("a check run takes Standard");
                pack
            }
            "shared-source" => {
                page.pick_up(pack.entity_id(), false, true, cx);
                page.aim_at(Spot::new(1, 1), cx);
                page.drop_block(cx);
                page.toast.update(cx, |toast, cx| toast.dismiss(cx));
                page.blocks[3].clone()
            }
            _ => audit,
        };
        page.inspect(inspected, None, window, cx);
        if state == "segment-focused" {
            window.focus(&page.presets[2].clone(), cx);
        }
    });
    ShellSpecimen::mount("rest", scope, true, Some(page), window, cx)
}

/// The segmented control on the inspector's sections' `elevated` fill: `chosen` with Standard chosen, `none` where the
/// value is none of them, `focused` with Tall focused, and `disabled` with Compact and Tall out of the kind's bounds.
pub struct SegmentedSpecimen {
    state: String,
    focus: [FocusHandle; 3],
    chosen: Option<usize>,
    scope: theme::Scope,
    content: Content,
}

pub fn segmented_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let view = cx.new(|cx| SegmentedSpecimen {
        state: state.to_owned(),
        focus: std::array::from_fn(|_| cx.focus_handle().tab_stop(true)),
        chosen: (state != "none").then_some(1),
        scope: scope.theme.clone(),
        content: scope.content.clone(),
    });
    if state == "focused" {
        let focus = view.read(cx).focus[2].clone();
        window.focus(&focus, cx);
    }
    view.into()
}

impl Render for SegmentedSpecimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        let this = cx.entity().downgrade();
        let segments = PRESETS.into_iter().zip(&self.focus).enumerate().map(|(at, ((name, _), focus))| {
            let this = this.clone();
            let act = match (self.state.as_str(), at) {
                ("disabled", 0) => Err("This block's shortest is 200".into()),
                ("disabled", 2) => Err("This block's tallest is 400".into()),
                _ => Ok((focus.clone(), Rc::new(move |_: &mut Window, cx: &mut App| {
                    this.update(cx, |specimen, cx| {
                        specimen.chosen = Some(at);
                        cx.notify();
                    }).ok();
                }) as Run)),
            };
            Segment { id: format!("lab.height.{}", name.to_lowercase()).into(), words: name.into(), act }
        }).collect();
        let control = segmented("lab.height", "Height", segments, self.chosen, window, &theme);
        let section = div().p(theme.space("3")).rounded(theme.length("radius-sm")).bg(theme.color("elevated"))
            .border(theme.layout("hairline")).border_color(theme.color("divider")).child(control);
        padded("sidebar", &self.content, &theme, section)
    }
}

/// The shared tooltip as it shows under its control: a disabled control's reason, or a truncated title whole.
pub fn tooltip_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    // Reports no content: the tip lies below its control, past any frame fitted to the control.
    specimen(state, scope, |state, focus, _, theme, window, cx| {
        if state == "full-title" {
            let resource = workspace().blocks.iter().flat_map(|block| &block.resources).next().expect("the workspace has a resource");
            if !focus.is_focused(window) {
                window.focus(focus, cx);
            }
            let row = resource_row(resource, focus, Pointer::Away, window, theme, theme.reduce_motion(cx));
            return div().size_full().bg(theme.color("surface")).p(theme.layout("document_padding"))
                .child(div().w_full().max_w(theme.layout("narrow_min_width")).child(row)).into_any_element();
        }
        let why = "Delegating isn't in this build.";
        let control = div().relative().flex().child(disabled_button("lab.delegate", "Delegate Step", why, theme))
            .child(focus_tip(why, theme, theme.reduce_motion(cx)));
        div().size_full().bg(theme.color("window")).p(theme.layout("document_padding")).child(div().flex().child(control))
            .into_any_element()
    }, window, cx)
}

/// The shared menu as More opens it: a toggle item and an item with its reason.
pub fn menu_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |_, focus, content, theme, window, _| {
        let nothing: Run = Rc::new(|_, _| {});
        let items = vec![
            MenuItem { id: "lab.menu.customise".into(), words: "Customize blocks".into(), act: Ok((focus.clone(), nothing.clone())), on: Some(false) },
            MenuItem { id: "lab.menu.delegate".into(), words: "Delegate Step".into(), act: Err("Delegating isn't in this build.".into()), on: None },
        ];
        padded("window", content, theme, menu("lab.menu", "More", items, nothing, window, theme))
    }, window, cx)
}

/// The glyph sheet: each set at its drawn size beside its word, in one column so their centres line up.
pub fn glyphs_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, _, content, theme, _, _| {
        let set: &[Glyph] = match state {
            "status" => &Glyph::STATUS,
            "controls" => &Glyph::CONTROLS,
            "areas" => &Glyph::AREAS,
            _ => &Glyph::PLACES,
        };
        let ink = theme.color("ink-primary");
        let rows = set.iter().map(|shown| {
            div().flex().items_center().gap(theme.space("2")).h(theme.layout("control_height_compact"))
                .child(div().flex().flex_none().justify_center().w(theme.space("4")).child(glyph(*shown, ink)))
                .child(theme.text("body-md").apply(div()).text_color(ink).child(shown.word()))
        });
        padded("surface", content, theme, div().flex().flex_col().children(rows))
    }, window, cx)
}

pub fn search_field_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |_, _, content, theme, _, _| padded("window", content, theme, search_field(theme)), window, cx)
}

/// The shared keycap on what it sits on: the search field's ⌘K, and ⌘↵ on a Filled button as the action card draws it.
pub fn keycap_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, focus, content, theme, window, _| {
        let shown = match state {
            "filled" => {
                let words = div().flex().items_center().gap(theme.space("2"))
                    .child("Approve Step 2").child(keycap("⌘↵", "on-primary", "on-primary", theme));
                labelled(button("lab.keycap", words, focus, Look::Filled, window, theme), Role::Button, "Approve Step 2").into_any_element()
            }
            _ => search_field(theme).into_any_element(),
        };
        padded("window", content, theme, shown)
    }, window, cx)
}

pub fn voyage_header_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |_, _, content, theme, _, _| {
        div().size_full().bg(theme.color("surface")).p(theme.layout("document_padding")).child(measured(content, div().w_full().child(voyage_header(workspace(), theme))))
            .into_any_element()
    }, window, cx)
}

/// The card at the sidebar's foot, at each presence mark of the event script.
pub fn presence_card_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, _, content, theme, _, cx| {
        let mark = match state {
            "working" => "rest",
            "waiting" => "presence-waiting",
            other => &format!("presence-{other}"),
        };
        let card = presence_card(&at_mark(mark), theme, theme.reduce_motion(cx));
        div().size_full().child(div().h_full().w(theme.layout("sidebar_width")).bg(theme.color("sidebar")).p(theme.space("3"))
            .child(measured(content, div().w_full().child(card)))).into_any_element()
    }, window, cx)
}

/// The paused live output's frame: tall enough for its status and three lines, so the script's later lines lie below.
const PAUSED_FRAME: f32 = 112.;

/// The live output at a script mark, with the follow state the block would keep for it.
pub struct LiveSpecimen {
    pub slice: Slice,
    pub follow: Follow,
    /// The height the block gives the output; `None` draws every line.
    pub frame: Option<Pixels>,
    ticker: Ticker,
    /// The wait for the count's next second, while it counts. A draw replaces it, so one at most is pending.
    tick: Option<Task<()>>,
    scope: theme::Scope,
    /// The Lab's feed, whose deliveries it applies; `None` outside the Lab.
    feed: Option<Rc<RefCell<dyn Feed>>>,
    content: Content,
}

impl LiveSpecimen {
    pub fn new(slice: Slice, follow: Follow, frame: Option<Pixels>) -> Self {
        LiveSpecimen { slice, follow, frame, ticker: Ticker::default(), tick: None, scope: theme::Scope::App, feed: None, content: Content::default() }
    }

    /// Drawn under the Lab's scope, driven by its feed.
    pub fn under(self, scope: &LabScope) -> Self {
        LiveSpecimen { scope: scope.theme.clone(), feed: Some(scope.feed.clone()), content: scope.content.clone(), ..self }
    }
}

/// Applies what `feed` has delivered to `slice`, as the slice window applies its own feed's.
fn take(feed: &Rc<RefCell<dyn Feed>>, slice: &mut Slice) {
    while let Some(delivery) = feed.borrow_mut().poll() {
        slice.apply(delivery);
    }
}

impl Render for LiveSpecimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if let Some(feed) = &self.feed {
            take(feed, &mut self.slice);
        }
        let theme = self.scope.theme(cx);
        let now = cx.background_executor().now();
        let output = live_output(&self.slice, &self.follow, &self.ticker, now, window, &theme);
        // Changing words aren't motion, so the count ticks under Reduce Motion too.
        self.tick = ticks(&self.slice).then(|| {
            let wait = self.ticker.next(now);
            cx.spawn(async move |this, cx| {
                cx.background_executor().timer(wait).await;
                this.update(cx, |_, cx| cx.notify()).ok();
            })
        });
        wide_ground("surface", &self.content, &theme, div().when_some(self.frame, |frame, height| frame.h(height)).child(output))
    }
}

/// The live output at each run mark of the event script. Paused holds the gap mark's lines in a short frame, read to
/// the third line, with the rest arrived below. Focused has the log focused, while streaming.
pub fn live_output_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let mark = match state {
        "none" => "presence-none",
        "streaming" | "focused" => "rest",
        "paused" => "gap",
        other => other,
    };
    let follow = Follow::new(cx);
    let frame = (state == "paused").then(|| {
        follow.pause(3);
        px(PAUSED_FRAME)
    });
    if state == "focused" {
        window.focus(follow.log(), cx);
    }
    cx.new(|_| LiveSpecimen::new(at_mark(mark), follow, frame).under(scope)).into()
}

/// The run's receipt at each mark where it ends.
pub fn run_receipt_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, scope, |state, _, content, theme, _, _| {
        let mark = if state == "complete" { "receipt" } else { state };
        wide_ground("surface", content, theme, run_receipt(&at_mark(mark), theme).expect("the run has ended at the mark"))
    }, window, cx)
}

/// The action card at an approval mark of the event script, live to press: a press locks it at once, as the slice
/// shows it before its call goes out.
pub struct ActionSpecimen {
    pub slice: Slice,
    pub approve: FocusHandle,
    pub card: FocusHandle,
    /// The frame's width as last laid out, which stands for the window's: below `keycaps_hidden_below`, no ⌘↵.
    width: Rc<Cell<f32>>,
    scope: theme::Scope,
    /// The Lab's feed, whose deliveries it applies. A press sends nothing through it: the card locks as the slice
    /// shows it before its call goes out.
    feed: Rc<RefCell<dyn Feed>>,
    content: Content,
}

impl Render for ActionSpecimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        take(&self.feed, &mut self.slice);
        let theme = self.scope.theme(cx);
        let this = cx.entity().downgrade();
        let press: Run = Rc::new(move |_, cx| {
            this.update(cx, |specimen, cx| {
                if specimen.slice.press_approve() {
                    cx.notify();
                }
            }).ok();
        });
        let note = workspace().blocks.iter().find_map(|block| block.note.as_deref()).expect("the workspace has a note");
        hold_card_focus(&self.slice, &self.approve, &self.card, window, cx);
        let keys = self.width.get() >= registry().host.layout["keycaps_hidden_below"];
        let card = action_card(&self.slice, note, &self.approve, &self.card, Some(press), keys, window, &theme, theme.reduce_motion(cx));
        div().size_full().relative().child(measure(&self.width, cx)).child(ground("surface", &self.content, &theme, card))
    }
}

pub fn action_card_specimen(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let mark = match state {
        "requested" | "focused" => "rest".to_owned(),
        "offline" => "interrupted".to_owned(),
        other => format!("approval-{other}"),
    };
    let view = cx.new(|cx| ActionSpecimen {
        slice: at_mark(&mark),
        approve: cx.focus_handle(),
        card: cx.focus_handle(),
        width: Rc::new(Cell::new(window.viewport_size().width.into())),
        scope: scope.theme.clone(),
        feed: scope.feed.clone(),
        content: scope.content.clone(),
    });
    if state == "focused" {
        let approve = view.read(cx).approve.clone();
        window.focus(&approve, cx);
    }
    view.into()
}

#[cfg(test)]
#[path = "lab_tests.rs"]
mod tests;
