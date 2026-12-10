//! What the Design Lab can draw. A component joins with one entry: its states, the specimens its references are cut
//! from, and how production code mounts it in a state. The shell reads nothing else.

use gpui::{div, prelude::*, AnyView, App, Context, MouseMoveEvent, PlatformInput, Window};

use super::{illustrations, portraits};
use crate::plugin_host::page::Page;
use crate::plugin_proof::{page_specs, AUDIT};
use crate::shared_states::Outcome;
use crate::theme;
use crate::theme_proof::{avatar, illustration};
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
        states: &["unavailable", "disabled", "offline", "repair", "loading", "error"],
        specimens: &[
            "accepted_03_extensible_plugin_provider_states_study_a2",
            // Its loading block: study C names the loading state but draws only a caption card for it.
            "accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1",
            // Its Fieldnotes offline block, the host wrapper in the theme comparison.
            "validation_02_theme_comparison_rich_plugins_spatial",
        ],
        inset: Some("document_padding"),
        mount: shared_states,
    },
    Entry {
        id: "drag-resize",
        name: "Drag and resize",
        states: &["handle-focused", "hover", "grabbed", "pointer-held", "aimed", "resizing"],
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
        id: "crew-portraits",
        name: "Crew portraits",
        states: portraits::STATES,
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: crew_portraits,
    },
    Entry {
        id: "illustration-slot",
        name: "Illustration slot",
        states: &["voyage.atmosphere", "workspace.empty"],
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: illustration_slot,
    },
    Entry {
        id: "voyage-atmosphere",
        name: "Voyage atmosphere",
        states: illustrations::STATES,
        specimens: &["final_10a_project_home_organization_midnight", "validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: voyage_atmosphere,
    },
    Entry {
        id: "nav-row",
        name: "Nav row",
        states: &["rest", "hover", "pressed", "selected", "focused", "selected-focused", "disabled"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet", "accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: crate::voyage_slice::lab::nav_row_specimen,
    },
    Entry {
        id: "plan-step-row",
        name: "Plan-step row",
        states: &["rest", "running", "selected", "running-selected", "focused", "done", "failed"],
        specimens: &["accepted_03_collection_compact_list_rows", "accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::plan_step_row_specimen,
    },
    Entry {
        id: "resource-row",
        name: "Resource row",
        states: &["rest", "hover", "focused"],
        specimens: &["accepted_03_durable_resource_references_study_1", "accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: crate::voyage_slice::lab::resource_row_specimen,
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
            "content-focused" => window.focus(&block.read(cx).content.clone(), cx),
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
            // Hover is drawn by where the pointer is, so a real move puts it over the block once a frame has laid it
            // out. The person's next move takes it away again.
            "hover" => {
                let page = cx.entity();
                window.on_next_frame(move |window, cx| {
                    if let Some(block) = page.read(cx).laid_out(0) {
                        let over = MouseMoveEvent { position: block.center(), ..Default::default() };
                        window.dispatch_event(PlatformInput::MouseMove(over), cx);
                    }
                });
            }
            "grabbed" => {
                window.focus(&audit.read(cx).handle.clone(), cx);
                page.grab(id, false, cx);
            }
            // As a press on the handle leaves it. No button is down, so the person's next move drops it where it is.
            "pointer-held" => {
                window.focus(&audit.read(cx).handle.clone(), cx);
                page.grab(id, true, cx);
            }
            "aimed" => {
                window.focus(&audit.read(cx).handle.clone(), cx);
                page.grab(id, false, cx);
                // One place up, so the landing place shows near the top of the frame.
                page.aim(audit_place - 1, cx);
            }
            // Drawn as a resize shows, with its strip focused and the block selected, but nothing in progress: no
            // pointer is down, so a live gesture would wait on a release that never comes.
            "resizing" => {
                window.focus(&audit.read(cx).resize.clone(), cx);
                page.selected = Some(id);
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

/// The first mate in the state, the role the artwork-pack specimen draws, as its avatar alone.
fn crew_avatar(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |state, _, cx| avatar("first-mate", state, &theme::current(cx), cx.reduce_motion()), cx)
}

/// Every role's portrait from the current crew pick, at each avatar size on a surface, through the crew chain, or
/// under its alignment overlay.
fn crew_portraits(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |state, _, cx| portraits::draw(state, &theme::current(cx), cx.reduce_motion()), cx)
}

/// The slot's art, or nothing at all: an empty slot collapses.
fn illustration_slot(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |slot, _, cx| div().children(illustration(slot, &theme::current(cx))).into_any_element(), cx)
}

/// The voyage atmosphere art in 10A's banner or validation_08's thumbnail, from the current illustration pick.
fn voyage_atmosphere(state: &str, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, |state, _, cx| illustrations::draw(state, &theme::current(cx)), cx)
}
