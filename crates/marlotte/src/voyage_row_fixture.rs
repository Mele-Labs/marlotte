//! The Voyage row renderer the interchange proof draws. Its colours, lengths and weight come from the current theme
//! snapshot; the faces stay the fixture's own, so the HTML and gpui rows set the same glyphs.

use std::borrow::Cow;

use gpui::{div, prelude::*, px, Context, FocusHandle, Hsla, Role, SharedString, Window};
use serde_json::Value;

use crate::labels::labelled;
use crate::theme::{self, registry::registry};

const ACTION: &str = "voyage-row.action";
const LABEL: &str = "voyage-row.label";
pub const REVIEW_WIDTH: f32 = 360.;
/// The registry has no hairline role yet; the row border is 1 px in every appearance.
const HAIRLINE: gpui::Pixels = px(1.);
pub const EDITED: &str = include_str!("../design/fixtures/voyage-row/edited.json");

pub fn load_fonts(cx: &mut gpui::App) -> Result<(), String> {
    const MONA: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/mona-sans.ttf"));
    const COMMISSIONER: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/commissioner.ttf"));
    cx.text_system().add_fonts(vec![Cow::Borrowed(MONA), Cow::Borrowed(COMMISSIONER)])
        .map_err(|why| why.to_string())
}

pub struct VoyageRow {
    pub spec: Value,
    pub focus: FocusHandle,
    pub invoked: Option<String>,
}

impl VoyageRow {
    pub fn new(spec: Value, cx: &mut Context<Self>) -> Self {
        Self { spec, focus: cx.focus_handle(), invoked: None }
    }
}

impl Render for VoyageRow {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let (label_style, action_style) = (theme.text("body-md"), theme.text("label-md"));
        let weight = theme.weight("row-font-weight");
        let action = &self.spec["parts"][ACTION];
        let operation = action["operation"].as_str().unwrap_or_default().to_owned();
        let key = action["keys"][0].as_str().unwrap_or_default().to_ascii_lowercase();
        let action_name = SharedString::from(action["label"].as_str().unwrap_or_default().to_owned());
        let action_text = SharedString::from(action["text"].as_str().unwrap_or_default().to_owned());
        let mut button = div().id(ACTION)
            .flex().items_center().justify_center().flex_none()
            .h(px(registry().host.layout["control_height_standard"])).px(theme.space("3"))
            .rounded(theme.length("radius-md")).border(theme.focus_width())
            .border_color(if self.focus.is_focused(window) { theme.color("on-primary") } else { Hsla::default() })
            .bg(theme.color("primary")).text_color(theme.color("on-primary"))
            .font_family("Voyage Action").font_weight(weight)
            .text_size(action_style.size).line_height(action_style.line_height)
            .child(action_text)
            .on_click(cx.listener({
                let operation = operation.clone();
                move |row, _, window, cx| {
                    row.focus.focus(window, cx);
                    row.invoked = Some(operation.clone());
                    cx.notify();
                }
            }))
            .on_key_down(cx.listener(move |row, event: &gpui::KeyDownEvent, _, cx| {
                if event.keystroke.key == key {
                    row.invoked = Some(operation.clone());
                    cx.notify();
                }
            }));
        if self.spec["focus"][0] == ACTION {
            button = button.track_focus(&self.focus).tab_stop(true);
        }
        let button = labelled(button, Role::Button, action_name);
        let text = SharedString::from(self.spec["parts"][LABEL]["text"].as_str().unwrap_or_default().to_owned());
        let label = div().id(LABEL).child(text);
        let background = self.spec["tokens"]["background"].as_str().unwrap_or_default();
        let row = div().flex().items_center().gap(theme.space("3")).p(theme.space("3"))
            .rounded(theme.length("radius-md")).border(HAIRLINE)
            .border_color(theme.color("outline-variant")).bg(theme.try_color(background).unwrap_or_default())
            .text_color(theme.color("fg"))
            .font_family("Voyage Label").font_weight(weight)
            .text_size(label_style.size).line_height(label_style.line_height);
        if self.spec["slots"]["primary"]["children"][0] == action["instance_id"] {
            row.child(button).child(label)
        } else {
            row.justify_between().child(label).child(button)
        }
    }
}
