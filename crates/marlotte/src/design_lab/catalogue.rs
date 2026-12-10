//! What the Design Lab can draw. A component joins with one entry: its states, the specimens its references are cut
//! from, and how production code mounts it in a state. The shell reads nothing else.

use gpui::{div, prelude::*, AnyView, App, Context, Window};

use crate::plugin_host::page::Page;
use crate::plugin_proof::{page_specs, AUDIT};
use crate::shared_states::Outcome;
use crate::theme::{self, registry::registry};
use crate::theme_proof::{avatar, illustration, state_words};
use crate::voyage_row_fixture::{VoyageRow, EDITED};

pub struct Entry {
    pub id: &'static str,
    pub name: &'static str,
    pub states: &'static [&'static str],
    /// The design-system specimens this component's references come from.
    pub specimens: &'static [&'static str],
    /// The host layout length between the frame's edge and the component, for one drawn inside a host page.
    pub inset: Option<&'static str>,
    /// The component in `state`, as production code draws it.
    pub mount: fn(state: &str, window: &mut Window, cx: &mut App) -> AnyView,
}

pub const CATALOGUE: &[Entry] = &[
    Entry {
        id: "voyage-row",
        name: "Voyage row",
        states: &["rest", "focused"],
        specimens: &["accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: voyage_row,
    },
    Entry {
        id: "block-wrapper",
        name: "Block wrapper",
        states: &["rest", "selected", "content-focused", "inspecting"],
        specimens: &["accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1"],
        inset: Some("document_padding"),
        mount: block_wrapper,
    },
    Entry {
        id: "shared-states",
        name: "Shared states",
        states: &["unavailable", "offline", "repair", "loading", "error"],
        specimens: &[
            "accepted_03_extensible_plugin_provider_states_study_a2",
            // Its loading block: study C names the loading state but draws only a caption card for it.
            "accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1",
        ],
        inset: Some("document_padding"),
        mount: shared_states,
    },
    Entry {
        id: "drag-resize",
        name: "Drag and resize",
        states: &["handle-focused", "grabbed", "aimed", "resizing"],
        specimens: &[
            "accepted_05_spatial_drag_handles_previews_insertion_indicators",
            "accepted_05_keyboard_reordering_resize_handle_specs",
        ],
        inset: Some("document_padding"),
        mount: drag_resize,
    },
    Entry {
        id: "crew-avatar",
        name: "Crew avatar",
        states: &["neutral", "thinking", "working"],
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: crew_avatar,
    },
    Entry {
        id: "illustration-slot",
        name: "Illustration slot",
        states: &["voyage.atmosphere", "workspace.empty"],
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: illustration_slot,
    },
];

pub fn entry(id: &str) -> Option<&'static Entry> {
    CATALOGUE.iter().find(|entry| entry.id == id)
}

fn voyage_row(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    let row = cx.new(|cx| VoyageRow::new(serde_json::from_str(EDITED).expect("the edited Voyage row is JSON"), cx));
    if state == "focused" {
        let focus = row.read(cx).focus.clone();
        window.focus(&focus, cx);
    }
    row.into()
}

fn block_wrapper(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    let page = cx.new(|cx| Page::new(vec![page_specs().remove(AUDIT)], cx));
    page.update(cx, |page, cx| {
        let block = page.blocks[0].clone();
        match state {
            "selected" => page.selected = Some(block.entity_id()),
            "content-focused" => window.focus(&block.read(cx).frame.clone(), cx),
            "inspecting" => page.inspect(block, window, cx),
            _ => {}
        }
    });
    page.into()
}

fn shared_states(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    let outcome = serde_json::from_value::<Outcome>(state.into()).ok();
    let page = cx.new(|cx| Page::new(vec![page_specs().remove(AUDIT)], cx));
    page.update(cx, |page, cx| page.set_outcome(0, outcome, cx));
    page.into()
}

fn drag_resize(state: &str, window: &mut Window, cx: &mut App) -> AnyView {
    // The audit alone, so it is the block at the frame's top-left where the reference crop starts; aimed keeps the
    // block above it, for the landing line.
    let (specs, audit_place) = match state {
        "aimed" => (page_specs(), AUDIT),
        _ => (vec![page_specs().remove(AUDIT)], 0),
    };
    let page = cx.new(|cx| Page::new(specs, cx));
    page.update(cx, |page, cx| {
        let audit = page.blocks[audit_place].clone();
        let id = audit.entity_id();
        match state {
            "grabbed" => {
                window.focus(&audit.read(cx).handle.clone(), cx);
                page.grab(id, false, cx);
            }
            "aimed" => {
                window.focus(&audit.read(cx).handle.clone(), cx);
                page.grab(id, false, cx);
                // One place up, so the landing place shows near the top of the frame.
                page.aim(audit_place - 1, cx);
            }
            "resizing" => {
                window.focus(&audit.read(cx).resize.clone(), cx);
                let height = audit.read(cx).height;
                page.start_resize(id, gpui::px(height), cx);
            }
            _ => window.focus(&audit.read(cx).handle.clone(), cx),
        }
    });
    page.into()
}

/// Draws a production element from the current theme on every render, so a theme switch redraws it in place.
struct Drawn {
    state: String,
    draw: fn(&str, &mut Window, &mut Context<Drawn>) -> gpui::AnyElement,
}

impl Render for Drawn {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        (self.draw)(&self.state.clone(), window, cx)
    }
}

fn drawn(state: &str, draw: fn(&str, &mut Window, &mut Context<Drawn>) -> gpui::AnyElement, cx: &mut App) -> AnyView {
    cx.new(|_| Drawn { state: state.to_owned(), draw }).into()
}

/// Every crew role in the state: its avatar, name and what it is doing in words.
fn crew_avatar(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |state, _, cx| {
        let theme = theme::current(cx);
        let reduce_motion = cx.reduce_motion();
        div().flex().flex_col().gap(theme.space("3")).children(registry().crew.roles.keys().map(|role| {
            let look = theme.crew(role, state);
            div().flex().items_center().gap(theme.space("3"))
                .child(avatar(role, state, &theme, reduce_motion))
                .child(div().flex().flex_col()
                    .child(theme.text("body-md").apply(div()).text_color(theme.color("ink-primary")).child(look.name))
                    .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(state_words(state))))
        })).into_any_element()
    }, cx)
}

/// The slot's art, or nothing at all: an empty slot collapses.
fn illustration_slot(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |slot, _, cx| div().children(illustration(slot, &theme::current(cx))).into_any_element(), cx)
}
