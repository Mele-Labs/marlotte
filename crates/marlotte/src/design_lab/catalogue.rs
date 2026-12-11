//! What the Design Lab can draw. A component joins with one entry: its states, the specimens its references are cut
//! from, and how production code mounts it in a state. The shell reads nothing else.

use gpui::{div, point, prelude::*, px, AnyView, App, Context, Entity, Modifiers, MouseButton, MouseMoveEvent, PlatformInput, Window};

use super::{illustrations, measured, portraits, Content, LabScope};
use crate::plugin_host::page::{Page, Spot};
use crate::plugin_proof::{column_specs, page_specs, AUDIT};
use crate::shared_states::Outcome;
use crate::theme::{self, ThemeSnapshot};
use crate::theme_proof::{avatar, illustration};
use crate::voyage_row_fixture::{VoyageRow, EDITED};

pub struct Entry {
    pub id: &'static str,
    pub name: &'static str,
    /// The catalogue family it is listed under: one of [`FAMILIES`]' full names.
    pub family: &'static str,
    pub states: &'static [&'static str],
    /// The design-system specimens this component's references come from.
    pub specimens: &'static [&'static str],
    /// The host layout length between the frame's edge and the component, for one drawn inside a host page.
    pub inset: Option<&'static str>,
    /// The component in `state`, as production code draws it, under the Lab's scope.
    pub mount: fn(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView,
}

/// A family of the catalogue (direction §5B): its full name, which the tooltip and the review header's eyebrow
/// read, and the shorter one the sidebar lists. A family with no entries isn't listed.
pub struct Family {
    pub name: &'static str,
    pub short: &'static str,
}

pub const CONTROLS: &str = "Controls and inputs";
pub const NAVIGATION: &str = "Navigation";
pub const CONTENT: &str = "Typography and content";
pub const COLLECTIONS: &str = "Collections and resource presentations";
pub const WORKSPACE: &str = "Workspace blocks";
pub const DRAG: &str = "Drag and resize interactions";
pub const CREW: &str = "Crew identity and portraits";
pub const AGENT_ACTIVITY: &str = "Agent activity";
pub const DECISIONS: &str = "Action and decision cards";
pub const FEEDBACK: &str = "Feedback and shared states";
/// The Design Lab's own controls, drawn by the review surface.
pub const LAB_CHROME: &str = "Design Lab chrome";
pub const UPDATES: &str = "Application updates";

/// The families in the order the sidebar lists them.
pub const FAMILIES: &[Family] = &[
    Family { name: CONTROLS, short: "Controls and inputs" },
    Family { name: NAVIGATION, short: "Navigation" },
    Family { name: CONTENT, short: "Type and content" },
    Family { name: COLLECTIONS, short: "Collections" },
    Family { name: WORKSPACE, short: "Workspace blocks" },
    Family { name: DRAG, short: "Drag and resize" },
    Family { name: CREW, short: "Crew" },
    Family { name: "Living conversations", short: "Conversations" },
    Family { name: AGENT_ACTIVITY, short: "Agent activity" },
    Family { name: DECISIONS, short: "Decision cards" },
    Family { name: "Artifact presentations", short: "Artifacts" },
    Family { name: "Source references", short: "References" },
    Family { name: FEEDBACK, short: "Feedback and states" },
    Family { name: UPDATES, short: "Updates" },
    Family { name: LAB_CHROME, short: "Lab chrome" },
];

/// Entries another crate adds with [`register`], after [`CATALOGUE`]'s.
#[derive(Default)]
struct Registered(Vec<&'static Entry>);

impl gpui::Global for Registered {}

/// Adds another crate's specimens to the catalogue, as `marlotte-app` adds the update delivery's. An id already
/// listed keeps its first entry.
pub fn register(entries: &'static [Entry], cx: &mut App) {
    let fresh: Vec<&'static Entry> = entries.iter().filter(|entry| find(entry.id, cx).is_none()).collect();
    cx.default_global::<Registered>().0.extend(fresh);
}

/// Every entry: [`CATALOGUE`]'s, then the registered ones.
pub fn entries(cx: &App) -> Vec<&'static Entry> {
    let registered = cx.try_global::<Registered>().map(|registered| registered.0.as_slice()).unwrap_or_default();
    CATALOGUE.iter().chain(registered.iter().copied()).collect()
}

/// The entry `id`, built in or registered.
pub fn find(id: &str, cx: &App) -> Option<&'static Entry> {
    entries(cx).into_iter().find(|entry| entry.id == id)
}

pub const CATALOGUE: &[Entry] = &[
    Entry {
        id: "voyage-row",
        name: "Voyage row",
        family: COLLECTIONS,
        states: &["rest", "focused"],
        specimens: &["accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: voyage_row,
    },
    Entry {
        id: "block-wrapper",
        name: "Block wrapper",
        family: WORKSPACE,
        states: &["rest", "selected", "content-focused", "inspecting"],
        specimens: &["accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1"],
        inset: Some("document_padding"),
        mount: block_wrapper,
    },
    Entry {
        id: "shared-states",
        name: "Shared states",
        family: FEEDBACK,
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
        family: DRAG,
        states: &[
            "handle-focused", "hover", "grabbed", "pointer-held", "aimed", "resizing",
            "preview-move", "preview-copy", "placeholder", "copy-unavailable", "column-aimed",
        ],
        specimens: &[
            "accepted_05_spatial_drag_handles_previews_insertion_indicators",
            "accepted_05_keyboard_reordering_resize_handle_specs",
            "accepted_05_spatial_drop_targets_modifiers_placement_lifecycle",
        ],
        inset: Some("document_padding"),
        mount: drag_resize,
    },
    Entry {
        id: "crew-avatar",
        name: "Crew avatar",
        family: CREW,
        states: &["neutral", "thinking", "working"],
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: crew_avatar,
    },
    Entry {
        id: "crew-portraits",
        name: "Crew portraits",
        family: CREW,
        states: portraits::STATES,
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: crew_portraits,
    },
    Entry {
        id: "illustration-slot",
        name: "Illustration slot",
        family: CONTENT,
        states: &["voyage.atmosphere", "workspace.empty"],
        specimens: &["validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: illustration_slot,
    },
    Entry {
        id: "voyage-atmosphere",
        name: "Voyage atmosphere",
        family: CONTENT,
        states: illustrations::STATES,
        specimens: &["final_10a_project_home_organization_midnight", "validation_08_independent_artwork_packs_fallbacks"],
        inset: None,
        mount: voyage_atmosphere,
    },
    Entry {
        id: "nav-row",
        name: "Nav row",
        family: NAVIGATION,
        states: &["rest", "hover", "pressed", "selected", "focused", "selected-focused", "disabled"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet", "accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: crate::voyage_slice::lab::nav_row_specimen,
    },
    Entry {
        id: "plan-step-row",
        name: "Plan-step row",
        family: COLLECTIONS,
        states: &["rest", "running", "selected", "running-selected", "focused", "done", "failed"],
        specimens: &["accepted_03_collection_compact_list_rows", "accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::plan_step_row_specimen,
    },
    Entry {
        id: "resource-row",
        name: "Resource row",
        family: COLLECTIONS,
        states: &["rest", "hover", "focused"],
        specimens: &["accepted_03_durable_resource_references_study_1", "accepted_03_collection_compact_list_rows"],
        inset: None,
        mount: crate::voyage_slice::lab::resource_row_specimen,
    },
    Entry {
        id: "toast",
        name: "Toast",
        family: FEEDBACK,
        states: &["shown", "focused-undo", "undone", "dismissed"],
        specimens: &["accepted_05_spatial_drop_targets_modifiers_placement_lifecycle"],
        inset: Some("document_padding"),
        mount: toast,
    },
    Entry {
        id: "column-layout",
        name: "Column layout",
        family: WORKSPACE,
        states: &["rest", "focused", "split-4-8", "split-8-4"],
        specimens: &["accepted_07_navigation_shell_drawer_two_zone_grid", "accepted_05_keyboard_reordering_resize_handle_specs"],
        inset: Some("document_padding"),
        mount: column_layout,
    },
    Entry {
        id: "sidebar-shell",
        name: "Sidebar shell",
        family: NAVIGATION,
        states: &["rest", "edge-focused", "resizing", "min", "max", "overlay"],
        specimens: &["accepted_07_navigation_shell_drawer_two_zone_grid"],
        inset: None,
        mount: crate::voyage_slice::lab::sidebar_shell_specimen,
    },
    Entry {
        id: "top-bar",
        name: "Top bar",
        family: NAVIGATION,
        states: &["rest", "toggle-focused", "customising", "more-open"],
        specimens: &["accepted_07_navigation_shell_drawer_two_zone_grid", "accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::top_bar_specimen,
    },
    Entry {
        id: "search-field",
        name: "Search field",
        family: CONTROLS,
        states: &["disabled"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::search_field_specimen,
    },
    Entry {
        id: "keycap",
        name: "Keycap",
        family: CONTROLS,
        states: &["field", "filled"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::keycap_specimen,
    },
    Entry {
        id: "voyage-header",
        name: "Voyage header",
        family: WORKSPACE,
        states: &["rest"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::voyage_header_specimen,
    },
    Entry {
        id: "presence-card",
        name: "Presence card",
        family: CREW,
        states: &["none", "idle", "working", "waiting", "offline"],
        specimens: &[],
        inset: None,
        mount: crate::voyage_slice::lab::presence_card_specimen,
    },
    Entry {
        id: "tooltip",
        name: "Tooltip",
        family: CONTROLS,
        states: &["disabled-reason", "full-title"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::tooltip_specimen,
    },
    Entry {
        id: "menu",
        name: "Menu",
        family: CONTROLS,
        states: &["open", "item-focused"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::menu_specimen,
    },
    Entry {
        id: "glyphs",
        name: "Glyphs",
        family: CONTENT,
        states: &["places", "status", "controls", "areas"],
        specimens: &["accepted_02_foundational_ui_primitives_sheet"],
        inset: None,
        mount: crate::voyage_slice::lab::glyphs_specimen,
    },
    Entry {
        id: "live-output",
        name: "Live output",
        family: AGENT_ACTIVITY,
        states: &["none", "queued", "executing", "streaming", "paused", "focused", "interrupted", "reconnecting", "resumed", "gap", "unresolved"],
        specimens: &["accepted_04_live_streaming_results_study_3"],
        inset: None,
        mount: crate::voyage_slice::lab::live_output_specimen,
    },
    Entry {
        id: "run-receipt",
        name: "Run receipt",
        family: AGENT_ACTIVITY,
        states: &["complete", "failed", "cancelled", "evidence-saved"],
        specimens: &["accepted_04_live_streaming_results_study_3", "accepted_06_diffs_command_receipts_verification_ledger"],
        inset: None,
        mount: crate::voyage_slice::lab::run_receipt_specimen,
    },
    Entry {
        id: "action-card",
        name: "Action card",
        family: DECISIONS,
        states: &["requested", "focused", "pressed", "sending", "approved", "stale", "refused", "offline", "replayed"],
        specimens: &["accepted_04_action_card_native_macos_compact"],
        inset: None,
        mount: crate::voyage_slice::lab::action_card_specimen,
    },
    Entry {
        id: "inspector-panel",
        name: "Inspector panel",
        family: WORKSPACE,
        states: &["open", "custom-height", "segment-focused", "shared-source"],
        specimens: &["accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1"],
        inset: None,
        mount: crate::voyage_slice::lab::inspector_panel_specimen,
    },
    Entry {
        id: "segmented-control",
        name: "Segmented control",
        family: CONTROLS,
        states: &["chosen", "none", "focused", "disabled"],
        specimens: &["accepted_07_navigation_shell_drawer_two_zone_grid", "accepted_05_keyboard_reordering_resize_handle_specs"],
        inset: None,
        mount: crate::voyage_slice::lab::segmented_specimen,
    },
    Entry {
        id: "lab-toolbar",
        name: "Lab toolbar",
        family: LAB_CHROME,
        states: &["preview", "compare", "changed", "focused"],
        specimens: &[],
        inset: None,
        mount: super::chrome::toolbar_specimen,
    },
    Entry {
        id: "this-preview",
        name: "This preview",
        family: LAB_CHROME,
        states: &["follows-app", "changed", "pinned"],
        specimens: &[],
        inset: None,
        mount: super::chrome::this_preview_specimen,
    },
    Entry {
        id: "mode-switch",
        name: "Mode switch",
        family: LAB_CHROME,
        states: &["preview", "compare", "focused"],
        specimens: &[],
        inset: None,
        mount: super::chrome::mode_switch_specimen,
    },
    Entry {
        id: "tree-row",
        name: "Tree row",
        family: LAB_CHROME,
        states: &["area", "area-unavailable", "family", "family-open", "entry", "selected", "cursor"],
        specimens: &[],
        inset: None,
        mount: super::chrome::tree_row_specimen,
    },
];

pub fn entry(id: &str) -> Option<&'static Entry> {
    CATALOGUE.iter().find(|entry| entry.id == id)
}

/// A host page of `specs` drawn under the Lab's scope.
pub fn scoped_page(specs: Vec<serde_json::Value>, scope: &LabScope, cx: &mut App) -> Entity<Page> {
    cx.new(|cx| {
        let mut page = Page::new(specs, cx);
        page.set_scope(scope.theme.clone(), cx);
        page
    })
}

fn voyage_row(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let row = cx.new(|cx| VoyageRow { scope: scope.theme.clone(), ..VoyageRow::new(serde_json::from_str(EDITED).expect("the edited Voyage row is JSON"), cx) });
    if state == "focused" {
        let focus = row.read(cx).focus.clone();
        window.focus(&focus, cx);
    }
    row.into()
}

fn block_wrapper(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let page = scoped_page(vec![page_specs().remove(AUDIT)], scope, cx);
    page.update(cx, |page, cx| {
        let block = page.blocks[0].clone();
        match state {
            "selected" => page.selected = Some(block.entity_id()),
            "content-focused" => window.focus(&block.read(cx).content.clone(), cx),
            "inspecting" => page.inspect(block, None, window, cx),
            _ => {}
        }
    });
    page.into()
}

fn shared_states(state: &str, scope: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
    let outcome = serde_json::from_value::<Outcome>(state.into()).ok();
    let page = scoped_page(vec![page_specs().remove(AUDIT)], scope, cx);
    page.update(cx, |page, cx| page.set_outcome(0, outcome, cx));
    page.into()
}

fn drag_resize(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    // The audit alone, so it is the block at the frame's top-left where the reference crop starts; aimed keeps the
    // block above it, for the landing line.
    let (specs, audit_place) = match state {
        "aimed" => (page_specs(), AUDIT),
        "preview-move" | "preview-copy" | "placeholder" | "copy-unavailable" | "column-aimed" => (column_specs(), 0),
        _ => (vec![page_specs().remove(AUDIT)], 0),
    };
    let page = scoped_page(specs, scope, cx);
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
            // On the two-column page, so the preview stays in the frame. The lower check run carried up over the
            // upper one; the upper one carried down over itself as a copy, which lands below it; the audit, whose kind
            // has one view, carried as a copy; the audit carried into the left column, so its place shows empty.
            "preview-move" | "preview-copy" | "placeholder" | "copy-unavailable" => {
                let (lifted, over, up) = match state {
                    "preview-move" => (Spot::new(0, 1), Spot::new(0, 0), true),
                    "preview-copy" => (Spot::new(0, 0), Spot::new(0, 0), false),
                    "placeholder" => (Spot::new(1, 0), Spot::new(0, 0), false),
                    _ => (Spot::new(1, 0), Spot::new(1, 0), false),
                };
                let copy = matches!(state, "preview-copy" | "copy-unavailable");
                if let (Some(lifted), Some(over)) = (place_at(page, lifted), place_at(page, over)) {
                    page.pick_up(page.blocks[lifted].entity_id(), true, copy, cx);
                    carry(&cx.entity(), lifted, over, up, copy, window);
                }
            }
            // The top block on the left, held from the keyboard and aimed at the top of the right column.
            "column-aimed" => {
                if let Some(top) = place_at(page, Spot::new(0, 0)) {
                    window.focus(&page.blocks[top].read(cx).handle.clone(), cx);
                    page.grab(page.blocks[top].entity_id(), false, cx);
                    page.aim_at(Spot::new(1, 0), cx);
                }
            }
            _ => window.focus(&audit.read(cx).handle.clone(), cx),
        }
    });
    page.into()
}

/// The place in the page's blocks of the block at `spot`.
fn place_at(page: &Page, spot: Spot) -> Option<usize> {
    (0..page.blocks.len()).find(|&place| page.spot(page.blocks[place].entity_id()) == Some(spot))
}

/// Carries the pointer-held block at `place` from near its top-left to just above or below the middle of the block at
/// `over`, near its left edge, with the left button down, and Option with `alt`, once a frame has laid the page out. As
/// with pointer-held, the person's next move has no button down, so it lands where it is aimed.
fn carry(page: &Entity<Page>, place: usize, over: usize, up: bool, alt: bool, window: &mut Window) {
    let page = page.clone();
    window.on_next_frame(move |window, cx| {
        let (Some(lifted), Some(over)) = (page.read(cx).laid_out(place), page.read(cx).laid_out(over)) else { return };
        let start = lifted.origin + point(px(24.), px(24.));
        let at = point(over.left() + px(56.), over.center().y + px(if up { -8. } else { 8. }));
        let modifiers = Modifiers { alt, ..Default::default() };
        for position in [start, at] {
            let moved = MouseMoveEvent { position, pressed_button: Some(MouseButton::Left), modifiers };
            window.dispatch_event(PlatformInput::MouseMove(moved), cx);
        }
    });
}

/// A page after a block moved to the other column, with the toast that says so, its Undo focused, after its Undo, or
/// once it has gone.
fn toast(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let page = scoped_page(column_specs(), scope, cx);
    page.update(cx, |page, cx| {
        let moved = page.blocks[0].entity_id();
        page.grab(moved, false, cx);
        page.aim_at(Spot::new(1, 1), cx);
        page.drop_block(cx);
        match state {
            // After a frame, so the toast is drawn and watching its Undo's focus, which holds it.
            "focused-undo" => {
                let undo = page.toast.read(cx).undo.clone();
                window.on_next_frame(move |window, cx| window.focus(&undo, cx));
            }
            "undone" => page.undo(cx),
            "dismissed" => page.toast.update(cx, |toast, cx| toast.dismiss(cx)),
            _ => {}
        }
    });
    page.into()
}

/// Two columns of the page on its 12-column grid, at the 7/5 default, with the divider focused, or at either end of
/// the splits.
fn column_layout(state: &str, scope: &LabScope, window: &mut Window, cx: &mut App) -> AnyView {
    let page = scoped_page(column_specs(), scope, cx);
    page.update(cx, |page, cx| match state {
        "focused" => window.focus(&page.divider.clone(), cx),
        "split-4-8" => page.split = 4,
        "split-8-4" => page.split = 8,
        _ => {}
    });
    page.into()
}

/// Draws a production element from its scope's theme on every render, so a theme switch redraws it in place. The
/// draw is given the snapshot and whether Reduce Motion is on. One of a size of its own reports it to `content`; one
/// that flows to the frame's width reports nothing, so its frame fills the stage.
struct Drawn {
    state: String,
    scope: theme::Scope,
    content: Option<Content>,
    draw: fn(&str, &ThemeSnapshot, bool) -> gpui::AnyElement,
}

impl Render for Drawn {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.scope.theme(cx);
        let drawn = (self.draw)(&self.state, &theme, theme.reduce_motion(cx));
        match &self.content {
            Some(content) => div().flex().child(measured(content, drawn)).into_any_element(),
            None => drawn,
        }
    }
}

fn drawn(state: &str, scope: &LabScope, sized: bool, draw: fn(&str, &ThemeSnapshot, bool) -> gpui::AnyElement, cx: &mut App) -> AnyView {
    cx.new(|_| Drawn { state: state.to_owned(), scope: scope.theme.clone(), content: sized.then(|| scope.content.clone()), draw }).into()
}

/// The first mate in the state, the role the artwork-pack specimen draws, as its avatar alone.
fn crew_avatar(state: &str, scope: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, scope, true, |state, theme, reduce_motion| avatar("first-mate", state, theme, reduce_motion), cx)
}

/// Every role's portrait from the current crew pick, at each avatar size on a surface, through the crew chain, or
/// under its alignment overlay.
fn crew_portraits(state: &str, scope: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, scope, false, portraits::draw, cx)
}

/// The slot's art, or nothing at all: an empty slot collapses.
fn illustration_slot(state: &str, scope: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, scope, false, |slot, theme, _| div().children(illustration(slot, theme)).into_any_element(), cx)
}

/// The voyage atmosphere art in 10A's banner or validation_08's thumbnail, from the current illustration pick.
fn voyage_atmosphere(state: &str, scope: &LabScope, _: &mut Window, cx: &mut App) -> AnyView {
    drawn(state, scope, false, |state, theme, _| illustrations::draw(state, theme), cx)
}
