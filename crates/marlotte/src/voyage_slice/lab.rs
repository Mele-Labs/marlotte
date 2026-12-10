//! The slice's components as the Design Lab mounts them: each state drawn from the workspace fixture and the event
//! script's marks, redrawn from the current theme on every render.

use gpui::{div, prelude::*, AnyElement, AnyView, App, Context, FocusHandle, Window};

use super::rows::{nav_row, plan_step_row, resource_row, Pointer};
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
