//! The Design Lab: pick a component from the catalogue, a state, a theme, a width and Reduce Motion, and see the
//! production component beside its reference crop from the design system. Compare captures the native component
//! and scores it against the reference. Everything is drawn from the current snapshot's roles.

pub mod catalogue;
pub mod compare;
pub mod references;

use std::cell::Cell;
use std::collections::HashMap;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use gpui::{
    canvas, div, img, prelude::*, px, AnyView, App, Bounds, Context, Image, ImageFormat, ImageSource, Pixels, SharedString,
    Window,
};

use crate::labels::label_root;
use crate::shared_states::tab_root;
use crate::theme::{self, registry::registry, PackRef, ThemeSnapshot, FIELDNOTES, MIDNIGHT};
use crate::theme_proof::{CREW_A, CREW_B, ILLUSTRATION};
use catalogue::{entry, Entry, CATALOGUE};
use compare::Score;
use references::{Crop, Reference};

/// The native frame's height at a fixed width, which a host page fills. Provisional.
const FRAME_HEIGHT: f32 = 480.;
/// How long Compare lets the frame lay out at the reference's width before capturing it.
const SETTLE: Duration = Duration::from_millis(250);
/// How many difference regions the result lists before summing up the rest.
const REGIONS_LISTED: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Width {
    Fixed(f32),
    /// The reference crop's width plus the component's inset either side, so the two line up to compare.
    Reference,
}

/// The widths a component is checked at: desktop, laptop, tablet, and the narrowest any component must lay out at.
pub fn widths() -> [f32; 4] {
    [1440., 1024., 768., registry().host.layout["narrow_min_width"]]
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pick {
    pub component: &'static str,
    pub state: &'static str,
    pub width: Width,
}

pub enum Comparing {
    Running,
    Failed(SharedString),
    Scored { what: SharedString, crop: Crop, score: Score, diff: Arc<Image> },
}

pub struct DesignLab {
    pub pick: Pick,
    /// The component as mounted for the pick. A theme switch redraws it in place and never mounts it again.
    pub native: AnyView,
    pub comparing: Option<Comparing>,
    /// The native frame's bounds in the last frame drawn, which Compare crops the window's render to.
    frame: Rc<Cell<Bounds<Pixels>>>,
    /// Reference crops read so far, by id.
    images: HashMap<&'static str, Arc<Image>>,
    report: Option<SharedString>,
}

impl DesignLab {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let first = &CATALOGUE[0];
        let pick = Pick { component: first.id, state: first.states[0], width: Width::Fixed(widths()[0]) };
        Self {
            native: (first.mount)(pick.state, window, cx),
            pick,
            comparing: None,
            frame: Rc::default(),
            images: HashMap::new(),
            report: None,
        }
    }

    pub fn entry(&self) -> &'static Entry {
        entry(self.pick.component).expect("the pick is in the catalogue")
    }

    /// Shows `component` in `state`, mounting it afresh.
    pub fn show(&mut self, component: &str, state: &str, window: &mut Window, cx: &mut Context<Self>) {
        let entry = entry(component).unwrap_or_else(|| panic!("{component} is not in the catalogue"));
        let state = *entry.states.iter().find(|known| **known == state).unwrap_or_else(|| panic!("{component} has no state {state}"));
        self.pick.component = entry.id;
        self.pick.state = state;
        self.native = (entry.mount)(state, window, cx);
        cx.notify();
    }

    pub fn set_width(&mut self, width: Width, cx: &mut Context<Self>) {
        self.pick.width = width;
        cx.notify();
    }

    /// Changes the theme selection; the pick and the mounted component stay as they are.
    pub fn switch(&mut self, change: impl FnOnce(&mut theme::Selection), cx: &mut Context<Self>) {
        let mut selection = theme::current(cx).selection.clone();
        change(&mut selection);
        self.report = theme::select(selection, cx).err().map(|report| report.to_string().into());
        cx.notify();
    }

    pub fn reference(&self, theme: &ThemeSnapshot) -> Option<&'static Reference> {
        references::find(self.pick.component, self.pick.state, &theme.appearance.manifest.id, theme.selection.character_art)
    }

    fn image(&mut self, reference: &'static Reference) -> Arc<Image> {
        self.images.entry(&reference.id).or_insert_with(|| {
            let bytes = std::fs::read(reference.path()).unwrap_or_else(|why| panic!("{}: {why}", reference.path().display()));
            Arc::new(Image::from_bytes(ImageFormat::Png, bytes))
        }).clone()
    }

    fn inset(&self) -> f32 {
        self.entry().inset.map_or(0., |name| registry().host.layout[name])
    }

    /// The native frame's width and height in points.
    pub fn frame_size(&self, theme: &ThemeSnapshot) -> (f32, f32) {
        match (self.pick.width, self.reference(theme)) {
            (Width::Reference, Some(reference)) => {
                let inset = 2. * (self.inset() - reference.outset);
                (reference.crop.width + inset, reference.crop.height + inset)
            }
            (Width::Fixed(width), _) => (width, FRAME_HEIGHT),
            (Width::Reference, None) => (widths()[0], FRAME_HEIGHT),
        }
    }

    /// Sizes the frame to the reference, lets it lay out, captures the component and runs the comparator on it.
    pub fn compare(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let theme = theme::current(cx);
        let Some(reference) = self.reference(&theme).cloned() else {
            self.comparing = Some(Comparing::Failed("No reference to compare with".into()));
            cx.notify();
            return;
        };
        let what = SharedString::from(format!("{} · {} · {}", self.entry().name, self.pick.state, theme.appearance.manifest.label));
        self.pick.width = Width::Reference;
        self.comparing = Some(Comparing::Running);
        cx.notify();
        let inset = self.inset();
        cx.spawn_in(window, async move |this, cx| {
            cx.background_executor().timer(SETTLE).await;
            let Ok(frame) = this.read_with(cx, |lab, _| lab.frame.get()) else { return };
            let Ok(captured) = cx.update(|window, cx| capture(&reference, frame, inset, window, cx)) else { return };
            let scored = match captured {
                Ok((native, scale)) => cx.background_executor().spawn(async move {
                    let diff = PathBuf::from(compare::OUT).join(format!("diff-{}.png", reference.id));
                    let score = compare::run(&reference.path(), reference.device_scale, &native, scale, &reference.text_boxes, &diff)?;
                    let bytes = std::fs::read(&diff).map_err(|why| format!("{}: {why}", diff.display()))?;
                    Ok((reference.crop, score, Arc::new(Image::from_bytes(ImageFormat::Png, bytes))))
                }).await,
                Err(why) => Err(why),
            };
            this.update(cx, |lab, cx| {
                lab.comparing = Some(match scored {
                    Ok((crop, score, diff)) => Comparing::Scored { what, crop, score, diff },
                    Err(why) => Comparing::Failed(why.into()),
                });
                cx.notify();
            }).ok();
        }).detach();
    }
}

/// Draws the window now and renders it, whether or not the display is asking for frames. Call it with no view
/// borrowed, since it draws every view.
pub fn render_now(window: &mut Window, cx: &mut App) -> Result<image::RgbaImage, String> {
    window.draw(cx).clear(cx);
    window.render_to_image().map_err(|why| format!("the window did not render: {why}"))
}

/// Renders the window and keeps the reference-sized area at the component's top-left inside the native `frame`, grown
/// by the reference's outset.
fn capture(reference: &Reference, frame: Bounds<Pixels>, inset: f32, window: &mut Window, cx: &mut App) -> Result<(PathBuf, f32), String> {
    let scale = window.scale_factor();
    let image = render_now(window, cx)?;
    let pixels = |points: f32| (points * scale).round().max(0.) as u32;
    let inset = inset - reference.outset;
    let (x, y) = (pixels(f32::from(frame.origin.x) + inset), pixels(f32::from(frame.origin.y) + inset));
    if x >= image.width() || y >= image.height() {
        return Err("the native frame is out of view".into());
    }
    let width = pixels(reference.crop.width).min(image.width() - x);
    let height = pixels(reference.crop.height).min(image.height() - y);
    let crop = image::imageops::crop_imm(&image, x, y, width, height).to_image();
    std::fs::create_dir_all(compare::OUT).map_err(|why| format!("{}: {why}", compare::OUT))?;
    let path = PathBuf::from(compare::OUT).join(format!("native-{}.png", reference.id));
    crop.save(&path).map_err(|why| format!("{}: {why}", path.display()))?;
    Ok((path, scale))
}

fn pack(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, "1.0.0"))
}

fn control(id: impl Into<SharedString>, label: impl Into<SharedString>, on: bool, theme: &ThemeSnapshot) -> gpui::Stateful<gpui::Div> {
    let id = id.into();
    let (hover, pressed) = (theme.color("hover"), theme.color("pressed"));
    theme.text("label-md").apply(div().id(id.clone()))
        .debug_selector(move || id.to_string())
        .flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-md")).border_1().border_color(theme.color("divider"))
        .bg(theme.color(if on { "selection" } else { "elevated" }))
        .text_color(theme.color(if on { "on-selection" } else { "on-elevated" }))
        .hover(move |style| style.bg(hover))
        .active(move |style| style.bg(pressed))
        .child(label.into())
}

fn group(name: &'static str, theme: &ThemeSnapshot) -> gpui::Div {
    div().flex().items_center().gap(theme.space("1"))
        .child(theme.text("caption-md").apply(div()).mr(theme.space("1")).text_color(theme.color("ink-secondary")).child(name))
}

fn caption(text: impl Into<SharedString>, theme: &ThemeSnapshot) -> gpui::Div {
    theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary")).child(text.into())
}

impl Render for DesignLab {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let reduce_motion = cx.reduce_motion();
        let selection = theme.selection.clone();
        let appearance = theme.appearance.manifest.id.clone();
        let reference = self.reference(&theme);
        let (width, height) = self.frame_size(&theme);
        let entry = self.entry();

        let themes = [(MIDNIGHT, "Midnight"), (FIELDNOTES, "Fieldnotes")].into_iter().fold(group("Theme", &theme), |row, (id, name)| {
            row.child(control(format!("theme-{id}"), name, appearance == id, &theme)
                .on_click(cx.listener(move |lab, _, _, cx| lab.switch(|selection| selection.explicit.appearance = pack(id), cx))))
        });
        let sizes = widths().into_iter().map(Width::Fixed).chain(reference.map(|_| Width::Reference))
            .fold(group("Width", &theme), |row, choice| {
                let (id, label) = match choice {
                    Width::Fixed(points) => (format!("width-{points}"), format!("{points}")),
                    Width::Reference => ("width-reference".into(), "Fit reference".into()),
                };
                row.child(control(id, label, self.pick.width == choice, &theme)
                    .on_click(cx.listener(move |lab, _, _, cx| lab.set_width(choice, cx))))
            });
        let crew_label = theme.crew.as_ref().map_or("None".into(), |pack| pack.manifest.label.clone());
        let illustration_label = theme.illustration.as_ref().map_or("None".into(), |pack| pack.manifest.label.clone());
        let toolbar = div().flex().flex_wrap().items_center().gap(theme.space("4")).px(theme.space("4")).py(theme.space("3"))
            .bg(theme.color("sidebar")).border_b_1().border_color(theme.color("divider"))
            .child(theme.text("title-md").apply(div()).text_color(theme.color("ink-primary")).child("Design Lab"))
            .child(themes)
            .child(sizes)
            .child(control("reduce-motion", format!("Reduce Motion: {}", if reduce_motion { "On" } else { "Off" }), reduce_motion, &theme)
                .on_click(cx.listener(|_, _, _, cx| {
                    let reduce = !cx.reduce_motion();
                    cx.set_reduce_motion(reduce);
                    cx.notify();
                })))
            .child(control("crew", format!("Crew: {crew_label}"), theme.crew.is_some(), &theme)
                .on_click(cx.listener(|lab, _, _, cx| lab.switch(|selection| {
                    selection.explicit.crew = match selection.explicit.crew.as_ref().map(|pack| pack.id.as_str()) {
                        None => pack(CREW_A),
                        Some(CREW_A) => pack(CREW_B),
                        Some(_) => None,
                    };
                }, cx))))
            .child(control("character-art", format!("Character art: {}", if selection.character_art { "On" } else { "Off" }), selection.character_art, &theme)
                .on_click(cx.listener(|lab, _, _, cx| lab.switch(|selection| selection.character_art = !selection.character_art, cx))))
            .child(control("illustration", format!("Illustration: {illustration_label}"), theme.illustration.is_some(), &theme)
                .on_click(cx.listener(|lab, _, _, cx| lab.switch(|selection| {
                    selection.explicit.illustration = match selection.explicit.illustration {
                        None => pack(ILLUSTRATION),
                        Some(_) => None,
                    };
                }, cx))))
            .child(control("compare", "Compare", false, &theme)
                .on_click(cx.listener(|lab, _, window, cx| lab.compare(window, cx))));

        let catalogue = div().id("catalogue").flex().flex_col().flex_none().gap(theme.space("4")).w(theme.layout("sidebar_width"))
            .p(theme.space("4")).overflow_y_scroll().bg(theme.color("sidebar")).border_r_1().border_color(theme.color("divider"))
            .children(CATALOGUE.iter().map(|listed| {
                div().flex().flex_col().gap(theme.space("2"))
                    .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(listed.name))
                    .child(div().flex().flex_wrap().gap(theme.space("1")).children(listed.states.iter().map(|state| {
                        let on = self.pick.component == listed.id && self.pick.state == *state;
                        control(format!("state-{}-{state}", listed.id), *state, on, &theme)
                            .on_click(cx.listener(move |lab, _, window, cx| lab.show(listed.id, state, window, cx)))
                    })))
            }));

        let reference_panel = div().flex().flex_col().flex_none().gap(theme.space("2"))
            .child(caption(reference.map_or("Reference".into(), |reference| {
                format!("Reference · {}", reference.specimen.split('/').nth(1).unwrap_or(&reference.specimen))
            }), &theme))
            .child(match reference {
                Some(reference) => img(ImageSource::Image(self.image(reference))).debug_selector(|| "reference-image".into())
                    .w(px(reference.crop.width)).h(px(reference.crop.height)).into_any_element(),
                None => theme.text("body-md").apply(div()).debug_selector(|| "no-reference".into())
                    .flex().items_center().justify_center().w(theme.layout("inspector_width")).h(theme.space("16"))
                    .rounded(theme.length("radius-md")).border_1().border_color(theme.color("divider"))
                    .text_color(theme.color("ink-muted")).child("No reference")
                    .into_any_element(),
            });

        let frame = self.frame.clone();
        let native_panel = div().flex().flex_col().flex_none().gap(theme.space("2"))
            .child(caption(format!("Native · {width} × {height} pt"), &theme))
            // The border sits outside the frame, so the component lays out at the width picked.
            .child(div().flex_none().border_1().border_color(theme.color("divider"))
                .child(div().debug_selector(|| "native-frame".into()).relative().w(px(width)).h(px(height)).overflow_hidden()
                    .bg(theme.color("window"))
                    .child(canvas(move |bounds, _, _| frame.set(bounds), |_, _, _, _| {}).absolute().size_full())
                    .child(div().size_full().child(self.native.clone()))));

        let result = self.comparing.as_ref().map(|comparing| {
            let panel = div().debug_selector(|| "compare-result".into()).flex().flex_col().flex_none().p(theme.space("4"))
                .rounded(theme.length("radius-md")).border_1().border_color(theme.color("divider")).bg(theme.color("surface"))
                .text_color(theme.color("on-surface"));
            match comparing {
                Comparing::Running => panel.child(caption("Comparing…", &theme)),
                Comparing::Failed(why) => panel.child(theme.text("body-md").apply(div()).text_color(theme.color("failure")).child(why.clone())),
                Comparing::Scored { what, crop, score, diff } => {
                    let more = score.regions.len().saturating_sub(REGIONS_LISTED);
                    let words = div().flex_1().min_w_0().flex().flex_col().gap(theme.space("2"))
                        .child(theme.text("title-md").apply(div()).text_color(theme.color("ink-primary"))
                            .child(format!("{what}: layout and colour {:.1}%", score.score)))
                        .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(format!(
                            "{} of {} pixels outside text differ. Text is masked and not scored: {} boxes, {} of {} pixels differ, \
                             because the reference sets Inter's offline fallback and native sets the host face. Ink differs in {} boxes.",
                            score.layout_colour.different, score.layout_colour.compared,
                            score.text.boxes, score.text.different, score.text.pixels, score.text.ink_differs.len(),
                        )))
                        .children(score.explained.iter().map(|(role, explained)| {
                            theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(format!(
                                "Explained by {role}, whose specimen colour the registry has since changed: {} pixels, {} text boxes.",
                                explained.pixels, explained.ink.len(),
                            ))
                        }))
                        .child(theme.text("mono-sm").apply(div()).text_color(theme.color("ink-secondary")).child(format!(
                            "Regions (pt): {}{}",
                            score.regions.iter().take(REGIONS_LISTED).map(|[x, y, w, h]| format!("{x},{y} {w}×{h}")).collect::<Vec<_>>().join(" · "),
                            if more > 0 { format!(" · and {more} more") } else { String::new() },
                        )))
                        .child(caption("Difference, left: bright where layout or colour differs, tinted where text differs.", &theme));
                    panel.child(div().flex().items_start().gap(theme.space("4"))
                        .child(img(ImageSource::Image(diff.clone())).debug_selector(|| "diff-image".into()).flex_none()
                            .w(px(crop.width)).h(px(crop.height)))
                        .child(words))
                }
            }
        });

        let stage = div().id("stage").flex_1().flex().flex_col().gap(theme.space("4")).p(theme.space("6")).overflow_scroll()
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary")).child(format!(
                "{} · {} · {} · Reduce Motion {}",
                entry.name, self.pick.state, theme.appearance.manifest.label, if reduce_motion { "on" } else { "off" },
            )))
            .children(self.report.clone().map(|report| {
                theme.text("body-sm").apply(div()).p(theme.space("2")).rounded(theme.length("radius-sm"))
                    .bg(theme.color("failure")).text_color(theme.color("on-failure")).child(report)
            }))
            .child(div().flex().flex_wrap().items_start().gap(theme.space("6")).child(reference_panel).child(native_panel))
            .children(result);

        label_root(tab_root(div()).size_full().flex().flex_col().bg(theme.color("window")).text_color(theme.color("on-window")).font_family(theme.family("body"))
            .child(toolbar)
            .child(div().flex_1().min_h_0().flex().child(catalogue).child(stage)))
    }
}

#[cfg(test)]
mod tests;
