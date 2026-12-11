//! The Design Lab: pick a component from the catalogue, a state, a theme, a width and Reduce Motion, and see the
//! production component beside its reference crop from the design system. Compare captures the native component
//! and scores it against the reference. Everything is drawn from the Lab's own snapshot, its [`LabScope`]: a theme,
//! crew, character art, illustration or Reduce Motion picked here previews in the Lab and never changes the app's.

pub mod catalogue;
pub mod chrome;
pub mod compare;
pub mod illustrations;
pub mod launch;
pub mod portraits;
pub mod references;
pub mod review;

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use gpui::{
    canvas, div, img, linear_color_stop, linear_gradient, prelude::*, px, AnyView, App, Bounds, ClickEvent, Context, Entity, FocusHandle, Image, ImageFormat, ImageSource,
    Pixels, Role, ScrollHandle, SharedString, Toggled, Window,
};

use crate::fleet::wire::Call;
use crate::fleet::{Delivery, Feed};
use crate::labels::{label_root, labelled, Labelled};
use crate::shared_states::{ring_around, tab_root};
use crate::theme::{self, registry::registry, IllustrationPick, PackRef, ThemeSnapshot, FIELDNOTES, MIDNIGHT};
use crate::theme_proof::{illustration_cycle, illustration_label, next_in, CREW_A, CREW_B, ILLUSTRATION};
use catalogue::{find, Entry, CATALOGUE};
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

/// What a specimen is mounted under: the Lab's own theme scope, the feed that stands in for Fleet's, and where the
/// specimen reports its content.
#[derive(Clone)]
pub struct LabScope {
    pub theme: theme::Scope,
    pub feed: Rc<RefCell<dyn Feed>>,
    pub content: Content,
}

/// Where a specimen's own content lay in the last frame drawn, inside the padding and surface its mount gives it.
/// `None` for one that fills its frame, such as a page or a shell.
pub type Content = Rc<Cell<Option<Bounds<Pixels>>>>;

/// `element`, reporting where it lies to `content`. A change redraws the window, so the review fits its frame to it.
/// Give each drawn specimen a cell of its own, kept across renders: a cell two specimens share, or one made afresh on
/// each render, changes every frame and redraws the window without end.
pub fn measured(content: &Content, element: impl IntoElement) -> gpui::Div {
    let content = content.clone();
    let measure = canvas(move |now, window, cx| {
        if content.get() != Some(now) {
            content.set(Some(now));
            window.defer(cx, |window, _| window.refresh());
        }
    }, |_, _, _, _| {}).absolute().size_full();
    div().relative().flex().child(element).child(measure)
}

/// The Lab's feed. The Lab never reaches Fleet: nothing arrives, and a call goes nowhere.
pub struct Simulated;

impl Feed for Simulated {
    fn poll(&mut self) -> Option<Delivery> {
        None
    }

    fn call(&mut self, _: Call) {}
}

#[cfg(test)]
impl LabScope {
    /// The app's theme and the simulated feed, for a specimen mounted outside the Lab.
    pub fn app() -> Self {
        LabScope { theme: theme::Scope::App, feed: Rc::new(RefCell::new(Simulated)), content: Rc::default() }
    }
}

pub struct DesignLab {
    pub pick: Pick,
    /// The pick's entry, built in or registered.
    listed: &'static Entry,
    /// The Lab's own snapshot, which its specimens draw under, and its next generation's number.
    preview: Entity<Arc<ThemeSnapshot>>,
    generation: u64,
    pub scope: LabScope,
    /// The component as mounted for the pick. A theme switch redraws it in place and never mounts it again.
    pub native: AnyView,
    pub comparing: Option<Comparing>,
    /// The native frame's bounds in the last frame drawn, which Compare crops the window's render to.
    frame: Rc<Cell<Bounds<Pixels>>>,
    /// The native frame's area, which scrolls sideways where the frame is wider than the stage.
    native_scroll: ScrollHandle,
    /// Reference crops read so far, by id.
    images: HashMap<&'static str, Arc<Image>>,
    report: Option<SharedString>,
    /// Each toolbar and catalogue control's tab stop, by the control's id.
    pub controls: HashMap<SharedString, FocusHandle>,
}

impl DesignLab {
    /// The Lab, previewing the app's appearance and Reduce Motion as they are when it opens.
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let app = theme::current(cx);
        let reduce_motion = cx.reduce_motion();
        let preview = cx.new(|_| Arc::new(ThemeSnapshot::clone(&app).with_reduce_motion(reduce_motion)));
        let scope = LabScope { theme: theme::Scope::Local(preview.clone()), feed: Rc::new(RefCell::new(Simulated)), content: Rc::default() };
        let first = &CATALOGUE[0];
        let pick = Pick { component: first.id, state: first.states[0], width: Width::Fixed(widths()[0]) };
        Self {
            native: (first.mount)(pick.state, &scope, window, cx),
            listed: first,
            preview,
            generation: app.generation + 1,
            scope,
            pick,
            comparing: None,
            frame: Rc::default(),
            native_scroll: ScrollHandle::new(),
            images: HashMap::new(),
            report: None,
            controls: control_ids().map(|id| (id, cx.focus_handle().tab_stop(true))).collect(),
        }
    }

    pub fn entry(&self) -> &'static Entry {
        self.listed
    }

    /// Shows `component` in `state`, mounting it afresh.
    pub fn show(&mut self, component: &str, state: &str, window: &mut Window, cx: &mut Context<Self>) {
        let entry = find(component, cx).unwrap_or_else(|| panic!("{component} is not in the catalogue"));
        let state = *entry.states.iter().find(|known| **known == state).unwrap_or_else(|| panic!("{component} has no state {state}"));
        self.pick.component = entry.id;
        self.pick.state = state;
        self.listed = entry;
        self.scope.content.set(None);
        self.native = (entry.mount)(state, &self.scope, window, cx);
        cx.notify();
    }

    pub fn set_width(&mut self, width: Width, cx: &mut Context<Self>) {
        self.pick.width = width;
        cx.notify();
    }

    /// The snapshot the Lab and its specimens draw with.
    pub fn theme(&self, cx: &App) -> Arc<ThemeSnapshot> {
        self.preview.read(cx).clone()
    }

    /// Changes the preview's selection; the pick and the mounted component stay as they are. The app's appearance
    /// and its saved preference are untouched.
    pub fn switch(&mut self, change: impl FnOnce(&mut theme::Selection), cx: &mut Context<Self>) {
        let now = self.theme(cx);
        let mut selection = now.selection.clone();
        change(&mut selection);
        match theme::preview(selection, self.generation, cx) {
            Ok(next) => {
                self.generation += 1;
                let next = Arc::new(next.with_reduce_motion(now.reduce_motion(cx)));
                self.preview.update(cx, |preview, cx| {
                    *preview = next;
                    cx.notify();
                });
                self.report = None;
            }
            Err(report) => self.report = Some(report.to_string().into()),
        }
        cx.notify();
    }

    /// Turns Reduce Motion on or off in the preview alone.
    pub fn set_reduce_motion(&mut self, on: bool, cx: &mut Context<Self>) {
        self.preview.update(cx, |preview, cx| {
            *preview = Arc::new(ThemeSnapshot::clone(preview).with_reduce_motion(on));
            cx.notify();
        });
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

    /// The specimen's own width and height in points, where it reports them and has any.
    pub fn content_size(&self) -> Option<(f32, f32)> {
        let size = self.scope.content.get()?.size;
        let (width, height) = (f32::from(size.width).round(), f32::from(size.height).round());
        (width > 0. && height > 0.).then_some((width, height))
    }

    /// The frame that holds the specimen's content with its mount's padding the same on every side, where it reports
    /// its content.
    pub fn fitted(&self) -> Option<(f32, f32)> {
        let (width, height) = self.content_size()?;
        let (content, frame) = (self.scope.content.get()?.origin, self.frame.get().origin);
        let (left, top) = (f32::from(content.x - frame.x).max(0.), f32::from(content.y - frame.y).max(0.));
        Some(((width + 2. * left).round(), (height + 2. * top).round()))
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
        let theme = self.theme(cx);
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
            // Drawn first, so the frame's bounds are where it lies now: a hidden window draws nothing while it settles,
            // and the review moves the frame as it goes to Compare.
            let Ok(captured) = cx.update(|window, cx| {
                window.draw(cx).clear(cx);
                let frame = this.read_with(cx, |lab, _| lab.frame.get()).map_err(|_| "the Lab closed".to_owned())?;
                capture(&reference, frame, inset, window, cx)
            }) else { return };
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

/// A built-in appearance pack, at the version it ships.
fn built_in(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, theme::BUILT_IN_VERSION))
}

/// The id of every control the Lab draws, so each has its tab stop from the start.
fn control_ids() -> impl Iterator<Item = SharedString> {
    let themes = [MIDNIGHT, FIELDNOTES].map(|id| format!("theme-{id}"));
    let sizes = widths().map(|points| format!("width-{points}")).into_iter().chain(["width-reference".into()]);
    let tools = ["reduce-motion", "crew", "character-art", "illustration", "compare"].map(String::from);
    let states = CATALOGUE.iter().flat_map(|listed| listed.states.iter().map(|state| format!("state-{}-{state}", listed.id)));
    themes.into_iter().chain(sizes).chain(tools).chain(states).map(SharedString::from)
}

/// What a control's state is, besides its colour: one pick of several, a switch, or neither.
#[derive(Clone, Copy)]
enum Press {
    Pick(bool),
    Switch(bool),
    Act(bool),
    /// Nothing it can do in this view, for the reason given: drawn recessed in its place, with no tab stop.
    Unusable(&'static str),
}

/// A Lab control: a labelled button and tab stop, with its focus ring when focused. A pick carries a check as well
/// as its colour; a switch says On or Off in its label. On, it reads in `primary` on the selection, edged in `primary`.
fn control(
    id: impl Into<SharedString>,
    label: impl Into<SharedString>,
    press: Press,
    run: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    controls: &HashMap<SharedString, FocusHandle>,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Labelled {
    let (id, label) = (id.into(), label.into());
    let focus = controls.get(&id).unwrap_or_else(|| panic!("{id} has a tab stop"));
    let (hover, pressed) = (theme.color("hover"), theme.color("pressed"));
    let button = theme.text("label-md").apply(div().id(id.clone()))
        .debug_selector({ let id = id.clone(); move || id.to_string() })
        .relative().flex().flex_none().items_center().h(theme.layout("control_height_compact")).px(theme.space("3"))
        .rounded(theme.length("radius-md")).border_1();
    let on = match press {
        Press::Pick(on) | Press::Switch(on) | Press::Act(on) => on,
        Press::Unusable(why) => {
            let button = button.border_color(theme.color("divider")).bg(theme.color("sidebar")).text_color(theme.color("ink-muted"))
                .aria_description(why).child(label.clone());
            return labelled(button, Role::Button, label);
        }
    };
    let (ring_id, check_id) = (format!("{id}-ring"), format!("{id}-check"));
    let button = button.track_focus(focus)
        .border_color(theme.color(if on { "primary" } else { "divider" }))
        .bg(theme.color(if on { "selection" } else { "elevated" }))
        .text_color(theme.color(if on { "primary" } else { "on-elevated" }))
        .hover(move |style| style.bg(hover))
        .active(move |style| style.bg(pressed))
        .children(matches!(press, Press::Pick(true)).then(|| div().debug_selector(move || check_id).mr(theme.space("1")).child("✓")))
        .child(label.clone())
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-md"), theme).debug_selector(move || ring_id)))
        .on_click(run);
    let button = match press {
        Press::Pick(on) => button.aria_selected(on),
        Press::Switch(on) => button.aria_toggled(Toggled::from(on)),
        Press::Act(_) | Press::Unusable(_) => button,
    };
    labelled(button, Role::Button, label)
}

fn group(name: &'static str, theme: &ThemeSnapshot) -> gpui::Div {
    div().flex().items_center().gap(theme.space("1"))
        .child(theme.text("caption-md").apply(div()).mr(theme.space("1")).text_color(theme.color("ink-secondary")).child(name))
}

/// The native frame's caption. A frame wider than the stage scrolls, and the caption says so.
fn native_caption(width: f32, height: f32, stage_width: f32) -> String {
    let scroll = if width > stage_width { " · scroll for the right edge" } else { "" };
    format!("Native · {width} × {height} pt{scroll}")
}

/// A fade over the edge of the native frame's area where the frame runs off it: from clear to the stage's own
/// `window` fill.
fn edge_fade(right: bool, theme: &ThemeSnapshot) -> gpui::Div {
    let window = theme.color("window");
    let (clear, solid) = (linear_color_stop(window.opacity(0.), 0.), linear_color_stop(window, 1.));
    let fade = div().absolute().top_0().bottom_0().w(theme.space("6"));
    if right {
        fade.right_0().bg(linear_gradient(90., clear, solid))
    } else {
        fade.left_0().bg(linear_gradient(270., clear, solid))
    }
}

fn caption(text: impl Into<SharedString>, theme: &ThemeSnapshot) -> gpui::Div {
    theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary")).child(text.into())
}

impl Render for DesignLab {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.theme(cx);
        let controls = &self.controls;
        let reduce_motion = theme.reduce_motion(cx);
        let selection = theme.selection.clone();
        let appearance = theme.appearance.manifest.id.clone();
        let reference = self.reference(&theme);
        let (width, height) = self.frame_size(&theme);
        let entry = self.entry();
        // The stage is what is left of the window beside the catalogue, less its padding either side.
        let stage_width = f32::from(window.viewport_size().width - theme.layout("sidebar_width") - 2. * theme.space("6"));

        let themes = [(MIDNIGHT, "Midnight"), (FIELDNOTES, "Fieldnotes")].into_iter().fold(group("Theme", &theme), |row, (id, name)| {
            row.child(control(format!("theme-{id}"), name, Press::Pick(appearance == id),
                cx.listener(move |lab, _, _, cx| lab.switch(|selection| selection.explicit.appearance = built_in(id), cx)), controls, window, &theme))
        });
        // Fit reference keeps its place when there is no reference to fit, so the toolbar never shifts.
        let sizes = widths().into_iter().map(Width::Fixed).chain([Width::Reference])
            .fold(group("Width", &theme), |row, choice| {
                let (id, label) = match choice {
                    Width::Fixed(points) => (format!("width-{points}"), format!("{points}")),
                    Width::Reference => ("width-reference".into(), "Fit reference".into()),
                };
                let press = match (choice, reference) {
                    (Width::Reference, None) => Press::Unusable("No reference for this view"),
                    _ => Press::Pick(self.pick.width == choice),
                };
                row.child(control(id, label, press,
                    cx.listener(move |lab, _, _, cx| lab.set_width(choice, cx)), controls, window, &theme))
            });
        let crew_label = theme.crew.as_ref().map_or("None".into(), |pack| pack.manifest.label.clone());
        let illustration_label = illustration_label(&theme);
        let toolbar = div().flex().flex_wrap().items_center().gap(theme.space("3")).px(theme.space("4")).py(theme.space("3"))
            .bg(theme.color("sidebar")).border_b_1().border_color(theme.color("divider"))
            .child(theme.text("title-md").apply(div()).text_color(theme.color("ink-primary")).child("Design Lab"))
            .child(themes)
            .child(sizes)
            .child(control("reduce-motion", format!("Reduce Motion: {}", if reduce_motion { "On" } else { "Off" }), Press::Switch(reduce_motion),
                cx.listener(move |lab, _, _, cx| lab.set_reduce_motion(!reduce_motion, cx)), controls, window, &theme))
            .child(control("crew", format!("Crew: {crew_label}"), Press::Act(theme.crew.is_some()),
                cx.listener(|lab, _, _, cx| lab.switch(|selection| {
                    // The shipped crew, the same with one portrait gone, then the test patterns, then none.
                    let cycle = [None, Some(portraits::shipped()), pack(portraits::GAP), pack(CREW_A), pack(CREW_B), None];
                    let at = cycle.iter().position(|pick| *pick == selection.explicit.crew);
                    selection.explicit.crew = at.and_then(|at| cycle[at + 1].clone());
                }, cx)), controls, window, &theme))
            .child(control("character-art", format!("Character art: {}", if selection.character_art { "On" } else { "Off" }),
                Press::Switch(selection.character_art),
                cx.listener(|lab, _, _, cx| lab.switch(|selection| selection.character_art = !selection.character_art, cx)), controls, window, &theme))
            .child(control("illustration", format!("Illustration: {illustration_label}"), Press::Act(theme.illustration.is_some()),
                cx.listener(|lab, _, _, cx| lab.switch(|selection| {
                    // The test pattern too, before none: it is the one pack that fills workspace.empty.
                    let mut cycle = illustration_cycle();
                    cycle.insert(cycle.len() - 1, IllustrationPick::Pack(PackRef::new(ILLUSTRATION, "1.0.0")));
                    selection.explicit.illustration = next_in(&cycle, &selection.explicit.illustration);
                }, cx)), controls, window, &theme))
            .child(control("compare", "Compare", Press::Act(false),
                cx.listener(|lab, _, window, cx| lab.compare(window, cx)), controls, window, &theme));

        let catalogue = div().id("catalogue").flex().flex_col().flex_none().gap(theme.space("4")).w(theme.layout("sidebar_width"))
            .p(theme.space("4")).overflow_y_scroll().bg(theme.color("sidebar")).border_r_1().border_color(theme.color("divider"))
            .children(CATALOGUE.iter().map(|listed| {
                div().flex().flex_col().gap(theme.space("2"))
                    .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(listed.name))
                    .child(div().flex().flex_wrap().gap(theme.space("1")).children(listed.states.iter().map(|state| {
                        let on = self.pick.component == listed.id && self.pick.state == *state;
                        control(format!("state-{}-{state}", listed.id), *state, Press::Pick(on),
                            cx.listener(move |lab, _, window, cx| lab.show(listed.id, state, window, cx)), controls, window, &theme)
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
        // A frame wider than the stage keeps its size, since the component is checked at that width, and its area
        // scrolls sideways instead, fading where the frame runs off the edge.
        // Worked out from the sizes, so the first frame fades too, before the scroll has measured anything.
        let most = (width + 2. - stage_width).max(0.);
        // A narrower frame is not left scrolled past its own end.
        let offset = f32::from(self.native_scroll.offset().x).max(-most);
        self.native_scroll.set_offset(gpui::point(px(offset), px(0.)));
        let native_area = div().relative().flex_none().max_w(px(stage_width))
            .child(div().id("native-scroll").debug_selector(|| "native-scroll".into()).overflow_x_scroll().track_scroll(&self.native_scroll)
                // The border sits outside the frame, so the component lays out at the width picked.
                .child(div().flex_none().w(px(width + 2.)).border_1().border_color(theme.color("divider"))
                    .child(div().debug_selector(|| "native-frame".into()).relative().w(px(width)).h(px(height)).overflow_hidden()
                        .bg(theme.color("window"))
                        .child(canvas(move |bounds, _, _| frame.set(bounds), |_, _, _, _| {}).absolute().size_full())
                        .child(div().size_full().child(self.native.clone())))))
            .children((offset < -0.5).then(|| edge_fade(false, &theme).debug_selector(|| "native-fade-left".into())))
            .children((offset > -most + 0.5).then(|| edge_fade(true, &theme).debug_selector(|| "native-fade-right".into())));
        let native_panel = div().flex().flex_col().flex_none().gap(theme.space("2"))
            .child(caption(native_caption(width, height, stage_width), &theme))
            .child(native_area);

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
