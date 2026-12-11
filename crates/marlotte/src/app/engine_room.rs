//! The Engine Room: its items in the sidebar, and its landing. Only the Design Lab is in this build; the other items
//! are drawn where they will go, inert, with their reason.

use std::sync::Arc;

use gpui::{div, prelude::*, Context, FocusHandle, Role, Window};

use crate::labels::{labelled, Labelled};
use crate::shared_states::{button, Look, Run};
use crate::theme::ThemeSnapshot;
use crate::voyage_slice::rows::{nav_row, Pointer};
use crate::voyage_slice::workspace::Place;

const NOT_YET: &str = "Not available yet";

/// The Engine Room's items, by id and name. The last is the Design Lab.
pub const ITEMS: [(&str, &str); 8] = [
    ("overview", "Overview"),
    ("execution-sessions", "Execution sessions"),
    ("engine-connection", "Engine connection"),
    ("tools-and-events", "Tools and events"),
    ("plugins", "Plugins"),
    ("system-health", "System health"),
    ("builds-and-diagnostics", "Builds and diagnostics"),
    ("design-lab", "Design Lab"),
];

pub const DESIGN_LAB: &str = "design-lab";

/// The Engine Room's list, for the sidebar.
pub struct EngineRoomNav {
    places: Vec<Place>,
    focus: Vec<FocusHandle>,
    /// The item chosen, by id: none on the landing.
    pub selected: Option<String>,
    /// Opens the Design Lab.
    pub open_lab: Option<Run>,
}

impl EngineRoomNav {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let places: Vec<Place> = ITEMS.iter().map(|(id, label)| Place {
            id: (*id).into(),
            label: (*label).into(),
            glyph: String::new(),
            count: None,
            enabled: *id == DESIGN_LAB,
            why: (*id != DESIGN_LAB).then(|| NOT_YET.into()),
        }).collect();
        let focus = places.iter().map(|_| cx.focus_handle().tab_stop(true)).collect();
        EngineRoomNav { places, focus, selected: None, open_lab: None }
    }

    /// The Design Lab's row, which takes focus as the Engine Room opens.
    pub fn first_usable(&self) -> &FocusHandle {
        let at = self.places.iter().position(|place| place.enabled).expect("the Design Lab is usable");
        &self.focus[at]
    }
}

impl Render for EngineRoomNav {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = crate::theme::current(cx);
        let rows = self.places.iter().zip(&self.focus).map(|(place, focus)| {
            let press = (place.id == DESIGN_LAB).then(|| self.open_lab.clone()).flatten();
            nav_row(place, self.selected.as_deref() == Some(place.id.as_str()), focus, Pointer::Away, press, window, &theme)
        });
        labelled(div().id("engine-room.items").flex().flex_col().gap(theme.space("1")).children(rows), Role::List, "Engine Room")
    }
}

/// The Engine Room's landing: its name, what it is for, and the way into the Design Lab.
pub fn landing(open_lab: Run, focus: &FocusHandle, window: &Window, theme: &Arc<ThemeSnapshot>) -> Labelled {
    let open = button("engine-room.open-lab", "Open Design Lab", focus, Look::Quiet, window, theme)
        .on_click(move |_, window, cx| open_lab(window, cx));
    let column = div().id("engine-room.landing").flex().flex_col().items_start().gap(theme.space("4"))
        .w_full().max_w(theme.layout("inspector_width") * 2.)
        .child(labelled(div().id("engine-room.title").child(theme.text("headline-lg").apply(div()).text_color(theme.color("ink-primary")).child("Engine Room")),
            Role::Heading, "Engine Room"))
        .child(theme.text("body-md").apply(div()).text_color(theme.color("ink-secondary")).child("Inspect the Engine, this build and its design."))
        .child(labelled(open, Role::Button, "Open Design Lab"));
    let page = div().id("engine-room").flex_1().min_w_0().flex().justify_center().pt(theme.space("16")).px(theme.space("8"))
        .bg(theme.color("surface")).child(column);
    labelled(page, Role::Main, "Engine Room")
}
