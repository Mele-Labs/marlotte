//! The slice's components as the Design Lab mounts them: each state drawn from the workspace fixture and the event
//! script's marks, redrawn from the current theme on every render.

use gpui::{div, prelude::*, AnyElement, AnyView, App, Context, Entity, FocusHandle, Window};

use super::rows::{nav_row, plan_step_row, resource_row, Pointer};
use super::shell::{presence_card, search_field, top_bar, voyage_header, Sidebar, SidebarShell, TopBarFocus, TopBarState};
use super::workspace::workspace;
use super::{at_mark, StepView};
use crate::theme::{self, ThemeSnapshot};

type Draw = fn(&str, &FocusHandle, &mut Window, &mut Context<Specimen>) -> AnyElement;

/// One component in one state, with a focus handle of its own for the states that focus it.
pub struct Specimen {
    state: String,
    focus: FocusHandle,
    draw: Draw,
}

impl Render for Specimen {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        (self.draw)(&self.state.clone(), &self.focus.clone(), window, cx)
    }
}

/// Mounts `draw` in `state`, focused where the state's name says so.
fn specimen(state: &str, draw: Draw, window: &mut Window, cx: &mut App) -> AnyView {
    let view = cx.new(|cx| Specimen { state: state.to_owned(), focus: cx.focus_handle(), draw });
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
fn ground(role: &str, theme: &ThemeSnapshot, row: impl IntoElement) -> AnyElement {
    div().size_full().bg(theme.color(role)).p(theme.layout("document_padding"))
        .child(div().w(theme.layout("narrow_min_width")).child(row)).into_any_element()
}

pub fn nav_row_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |state, focus, window, cx| {
        let theme = theme::current(cx);
        let id = if state == "disabled" { "skiffs" } else { "voyages" };
        let place = workspace().places.iter().find(|place| place.id == id).expect("the workspace has the place");
        let row = nav_row(place, state.starts_with("selected"), focus, pointer(state), None, window, &theme);
        // The sidebar's own width and inset, so the row reads at the size the slice draws it.
        div().size_full().child(div().h_full().w(theme.layout("sidebar_width")).bg(theme.color("sidebar")).p(theme.space("3")).child(row))
            .into_any_element()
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

pub fn plan_step_row_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |state, focus, window, cx| {
        let theme = theme::current(cx);
        let is_selected = matches!(state, "selected" | "running-selected");
        ground("surface", &theme, plan_step_row(&step(state), is_selected, focus, Pointer::Away, None, window, &theme))
    }, window, cx)
}

pub fn resource_row_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |state, focus, window, cx| {
        let theme = theme::current(cx);
        let resource = workspace().blocks.iter().flat_map(|block| &block.resources).next().expect("the workspace has a resource");
        ground("surface", &theme, resource_row(resource, focus, pointer(state), window, &theme))
    }, window, cx)
}

/// The sidebar on the content's surface: inline at its edge, or as the overlay over the Voyage header.
pub struct ShellSpecimen {
    shell: Entity<SidebarShell>,
}

impl Render for ShellSpecimen {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let overlay = self.shell.read(cx).mode == Sidebar::Overlay;
        let content = div().flex_1().min_w_0().p(theme.layout("document_padding")).child(voyage_header(workspace(), &theme));
        div().size_full().relative().flex().bg(theme.color("surface"))
            .when(!overlay, |row| row.child(self.shell.clone()))
            .child(content)
            .when(overlay, |row| row.child(self.shell.clone()))
    }
}

pub fn sidebar_shell_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    let shell = cx.new(|cx| {
        let mut shell = SidebarShell::new(workspace(), "voyages", at_mark("rest"), None, cx);
        match state {
            "min" => shell.set_width(0., cx),
            "max" => shell.set_width(f32::MAX, cx),
            "resizing" => shell.hold_drag(280., cx),
            "overlay" => shell.mode = Sidebar::Overlay,
            _ => {}
        }
        shell
    });
    if state == "edge-focused" {
        let edge = shell.read(cx).edge().clone();
        window.focus(&edge, cx);
    }
    cx.new(|_| ShellSpecimen { shell }).into()
}

pub fn top_bar_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |state, focus, window, cx| {
        let theme = theme::current(cx);
        let focus = TopBarFocus { toggle: focus.clone(), customise: cx.focus_handle() };
        let state = TopBarState { sidebar_open: true, customising: state == "customising", fixture: true, toggle: None, customise: None };
        div().size_full().bg(theme.color("surface")).child(top_bar(workspace(), &focus, state, window, &theme)).into_any_element()
    }, window, cx)
}

pub fn search_field_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |_, _, _, cx| {
        let theme = theme::current(cx);
        div().size_full().bg(theme.color("window")).p(theme.layout("document_padding")).child(div().flex().child(search_field(&theme)))
            .into_any_element()
    }, window, cx)
}

pub fn voyage_header_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |_, _, _, cx| {
        let theme = theme::current(cx);
        div().size_full().bg(theme.color("surface")).p(theme.layout("document_padding")).child(voyage_header(workspace(), &theme))
            .into_any_element()
    }, window, cx)
}

/// The card at the sidebar's foot, at each presence mark of the event script.
pub fn presence_card_specimen(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    specimen(state, |state, _, _, cx| {
        let theme = theme::current(cx);
        let mark = match state {
            "working" => "rest",
            "waiting" => "presence-waiting",
            other => &format!("presence-{other}"),
        };
        let card = presence_card(&at_mark(mark), &theme, cx.reduce_motion());
        div().size_full().child(div().h_full().w(theme.layout("sidebar_width")).bg(theme.color("sidebar")).p(theme.space("3")).child(card))
            .into_any_element()
    }, window, cx)
}
