//! The Design Lab's review surface, in the app's window beside the Lab's sidebar: the entry's header, and the
//! specimen on its canvas, simulated, at actual size.

use gpui::{canvas, div, prelude::*, px, Context, Entity, Role, Window};

use super::catalogue::FAMILIES;
use super::DesignLab;
use crate::labels::labelled;
use crate::theme;

pub struct Review {
    pub lab: Entity<DesignLab>,
}

impl Review {
    pub fn new(lab: Entity<DesignLab>, cx: &mut Context<Self>) -> Self {
        cx.observe(&lab, |_, _, cx| cx.notify()).detach();
        Review { lab }
    }
}

impl Render for Review {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let lab = self.lab.read(cx);
        let entry = lab.entry();
        let family = FAMILIES.iter().find(|family| family.name == entry.family).map_or(entry.family, |family| family.name);
        let preview = lab.theme(cx);
        let (width, height) = lab.frame_size(&preview);
        let frame = lab.frame.clone();
        let header = div().flex().flex_col().gap(theme.space("1")).px(theme.space("8")).pt(theme.space("6")).pb(theme.space("4"))
            .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
            .child(theme.text("mono-sm").apply(div()).text_color(theme.color("primary")).child(format!("COMPONENT · {}", family.to_uppercase())))
            .child(labelled(div().id("review.title").child(theme.text("headline-lg").apply(div()).text_color(theme.color("ink-primary")).child(entry.name)),
                Role::Heading, entry.name));
        let simulated = theme.text("mono-sm").apply(div()).flex().items_center().gap(theme.space("1")).text_color(theme.color("coordination"))
            .child(div().size(theme.space("1")).rounded_full().bg(theme.color("coordination"))).child("SIMULATED");
        let specimen = div().flex().flex_col().gap(theme.space("2"))
            .child(simulated)
            .child(div().flex_none().w(px(width + 2.)).border(theme.layout("hairline")).border_color(theme.color("divider"))
                .child(div().debug_selector(|| "review.frame".into()).relative().w(px(width)).h(px(height)).overflow_hidden()
                    .bg(preview.color("window"))
                    .child(canvas(move |bounds, _, _| frame.set(bounds), |_, _, _, _| {}).absolute().size_full())
                    .child(div().size_full().child(lab.native.clone()))));
        let stage = div().id("review.canvas").flex_1().min_h_0().overflow_scroll().p(theme.space("8")).child(specimen);
        labelled(div().id("review").size_full().flex().flex_col().bg(theme.color("window")).child(header).child(stage), Role::Main, "Design Lab")
    }
}
