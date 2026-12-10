//! The runtime theme's vertical slice: a crew row with status and art, a surface with type, an empty state and an
//! atmosphere band, an unsent draft, a scrolled list of blocks, a pending check and an evidence image. The content
//! is Marlotte's own redesign Voyage. Everything is styled from the current snapshot, read once per render.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use image::{imageops, ImageBuffer, Rgba};

use gpui::{
    div, img, point, prelude::*, px, size, Animation, AnimationExt, App, Bounds, ClickEvent, Context, Entity,
    FocusHandle, Global, Image, ImageFormat, ImageId, ImageSource, KeyDownEvent, ObjectFit, RenderImage, Role,
    ScrollHandle, SharedString, Size, Toggled, Window,
};

use crate::labels::{label_root, labelled, Labelled};
use crate::shared_states::{ring_around, tab_root};
use crate::theme::pack::{Art, Fit};
use crate::theme::{self, CrewStep, IllustrationPick, PackRef, Report, ThemeSnapshot, FIELDNOTES, MIDNIGHT};

pub const PATTERNS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/fixtures/test-pattern");
pub const CREW_A: &str = "test-pattern-crew-a";
pub const CREW_B: &str = "test-pattern-crew-b";
pub const ILLUSTRATION: &str = "test-pattern-illustration";
pub const EVIDENCE: &[u8] = include_bytes!("../design/fixtures/test-pattern/evidence.png");
const CHECKS: Duration = Duration::from_millis(1500);

const CREW: &[(&str, &str, &str)] = &[
    ("first-mate", "working", "Wiring the resolver into the Voyage row"),
    ("navigator", "thinking", "Ordering the migration steps"),
    ("bosun", "neutral", "Waiting on design review"),
    ("lookout", "working", "Watching the contrast checks"),
];

const BLOCKS: &[(&str, &str)] = &[
    ("Agree the semantic registry", "Colour roles come from the accepted Midnight and Fieldnotes tokens; the type scale, spacing and motion stay with the host."),
    ("Resolver publishes numbered snapshots", "Every window reads one generation per frame, and a refused pack leaves the last one drawn."),
    ("Pack import refuses bad manifests", "Staging, digests, decoded sizes and limits are checked before a pack is installed."),
    ("Crew fallback ends at the role monogram", "Requested pose, the pack's neutral pose, built-in art, then the role initials in a token-coloured square."),
    ("Illustration slots collapse when empty", "voyage.atmosphere and workspace.empty draw nothing until a pack fills them."),
    ("Live switch in two windows", "Focus, the unsent draft, scroll position and pending checks survive an appearance change."),
    ("Voyage row exports unchanged", "The interchange spec exported after a switch matches the one exported before it."),
    ("Fieldnotes headings in New York", "Display text changes face on the switch, and open views reflow."),
    ("Character art preference", "With character art off, every crew member shows the role monogram."),
    ("Reduce Motion shows posters", "Animated poses hold their poster while Reduce Motion is on, and the state stays in words."),
    ("Record timings on the target Mac", "CPU, memory and frame time come before any numeric budget."),
    ("Design and engineering review", "Both sign off this proof before shared components are finalised."),
];

/// Installs the test-pattern crew and illustration packs the proof switches between.
pub fn install_test_patterns(cx: &mut App) -> Result<(), Report> {
    for id in [CREW_A, CREW_B, ILLUSTRATION] {
        theme::import(&Path::new(PATTERNS).join(id), cx)?;
    }
    Ok(())
}

/// A block of the Voyage plan. Its own entity, so a switch can be shown to keep it.
pub struct Block {
    pub title: SharedString,
    pub body: SharedString,
}

impl Render for Block {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        div().flex().flex_col().gap(theme.space("1")).p(theme.space("3"))
            .rounded(theme.length("radius-md")).border_1().border_color(theme.color("divider"))
            .bg(theme.color("surface")).text_color(theme.color("on-surface"))
            .child(theme.text("title-md").apply(div()).child(self.title.clone()))
            .child(theme.text("body-md").apply(div()).text_color(theme.color("ink-secondary")).child(self.body.clone()))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Checks {
    Idle,
    Running,
    Passed,
}

pub struct ThemeProof {
    pub draft: String,
    pub draft_focus: FocusHandle,
    /// The toolbar's tab stops, in the order it draws them: appearance, crew, illustration, character art, Reduce
    /// Motion, Run checks.
    pub buttons: [FocusHandle; 6],
    pub scroll: ScrollHandle,
    pub blocks: Vec<Entity<Block>>,
    pub evidence: Arc<Image>,
    pub checks: Checks,
    /// The generation this view last drew with.
    pub drawn: u64,
    /// The top block and its offset, taken from the layout before a switch and restored from the one after.
    anchor: Option<(usize, gpui::Pixels)>,
    report: Option<SharedString>,
}

impl ThemeProof {
    pub fn new(evidence: Arc<Image>, cx: &mut Context<Self>) -> Self {
        Self {
            draft: String::new(),
            draft_focus: cx.focus_handle().tab_stop(true),
            buttons: std::array::from_fn(|_| cx.focus_handle().tab_stop(true)),
            scroll: ScrollHandle::new(),
            blocks: BLOCKS.iter()
                .map(|(title, body)| cx.new(|_| Block { title: (*title).into(), body: (*body).into() }))
                .collect(),
            evidence,
            checks: Checks::Idle,
            drawn: 0,
            anchor: None,
            report: None,
        }
    }

    pub fn evidence() -> Arc<Image> {
        Arc::new(Image::from_bytes(ImageFormat::Png, EVIDENCE.to_vec()))
    }

    /// Runs the Voyage's checks in the background; the result lands in this view whatever the theme does meanwhile.
    pub fn start_checks(&mut self, cx: &mut Context<Self>) {
        self.checks = Checks::Running;
        cx.spawn(async move |this, cx| {
            cx.background_executor().timer(CHECKS).await;
            this.update(cx, |proof, cx| {
                proof.checks = Checks::Passed;
                cx.notify();
            }).ok();
        }).detach();
        cx.notify();
    }

    fn switch(&mut self, change: impl FnOnce(&mut theme::Selection), cx: &mut Context<Self>) {
        let mut selection = theme::current(cx).selection.clone();
        change(&mut selection);
        self.report = theme::select(selection, cx).err().map(|report| report.to_string().into());
    }

    fn on_draft_key(&mut self, event: &KeyDownEvent, _: &mut Window, cx: &mut Context<Self>) {
        let keystroke = &event.keystroke;
        if keystroke.modifiers.platform || keystroke.modifiers.control || keystroke.key == "tab" {
            return;
        }
        match keystroke.key.as_str() {
            "backspace" => {
                self.draft.pop();
            }
            "space" => self.draft.push(' '),
            key => match keystroke.key_char.as_deref() {
                Some(typed) => self.draft.push_str(typed),
                None if key.chars().count() == 1 => self.draft.push_str(key),
                None => return,
            },
        }
        cx.notify();
    }
}

fn pick(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, "1.0.0"))
}

/// The crew control's next pick: none, the shipped crew, then the test patterns, then none again.
fn next_crew(crew: &Option<PackRef>) -> Option<PackRef> {
    let cycle = [None, Some(PackRef::new(theme::BUILT_IN_CREWS[0], theme::BUILT_IN_CREW_VERSION)), pick(CREW_A), pick(CREW_B), None];
    cycle.iter().position(|pick| pick == crew).and_then(|at| cycle[at + 1].clone())
}

/// What a crew row's caption adds about where its art came from: only the test patterns' art is marked. Nothing
/// ships as the built-in role art, so that step is always a test pattern's.
fn source_words(step: CrewStep, theme: &ThemeSnapshot) -> &'static str {
    let picked = theme.crew.as_ref().map(|pack| pack.manifest.id.as_str());
    match step {
        CrewStep::Requested | CrewStep::Neutral if matches!(picked, Some(CREW_A | CREW_B)) => " · test pattern",
        CrewStep::BuiltIn if picked.is_some() => " · test pattern",
        _ => "",
    }
}

/// A built-in appearance pack, at the version it ships.
fn built_in(id: &str) -> Option<PackRef> {
    Some(PackRef::new(id, theme::BUILT_IN_VERSION))
}

/// The illustration control's steps: follow the appearance, each built-in illustration pack, then none.
pub fn illustration_cycle() -> Vec<IllustrationPick> {
    let built_in = theme::BUILT_IN_ILLUSTRATIONS.iter()
        .map(|id| IllustrationPick::Pack(PackRef::new(id, theme::BUILT_IN_ILLUSTRATION_VERSION)));
    std::iter::once(IllustrationPick::Follow).chain(built_in).chain([IllustrationPick::Off]).collect()
}

/// The step after `pick` in `cycle`, round again at the end; the first step for a pick the cycle does not hold.
pub fn next_in(cycle: &[IllustrationPick], pick: &IllustrationPick) -> IllustrationPick {
    let next = cycle.iter().position(|step| step == pick).map_or(0, |at| (at + 1) % cycle.len());
    cycle[next].clone()
}

/// What the illustration control says: following and what that draws, the pack picked, or none.
pub fn illustration_label(theme: &ThemeSnapshot) -> String {
    let drawn = theme.illustration.as_ref().map_or("none".into(), |pack| pack.manifest.label.clone());
    match theme.selection.explicit.illustration {
        IllustrationPick::Follow => format!("Follow appearance ({drawn})"),
        IllustrationPick::Pack(_) => drawn,
        IllustrationPick::Off => "None".into(),
    }
}

/// A toolbar button and tab stop, with its focus ring when focused. `toggled` is a switch's state, said in its label
/// too.
fn button(
    id: &'static str,
    label: String,
    toggled: Option<bool>,
    run: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    focus: &FocusHandle,
    window: &Window,
    theme: &ThemeSnapshot,
) -> Labelled {
    let button = theme.text("label-md").apply(div().id(id)).track_focus(focus).debug_selector(move || id.into())
        .relative().flex().items_center().h(px(registry_layout("control_height_compact"))).px(theme.space("3"))
        .rounded(theme.length("radius-md")).border_1().border_color(theme.color("divider"))
        .bg(theme.color("elevated")).text_color(theme.color("on-elevated"))
        .hover(|style| style.bg(theme.color("selection")))
        .child(label.clone())
        .children(focus.is_focused(window).then(|| ring_around(theme.length("radius-md"), theme).debug_selector(move || format!("{id}-ring"))))
        .on_click(run);
    let button = match toggled {
        Some(on) => button.aria_toggled(Toggled::from(on)),
        None => button,
    };
    labelled(button, Role::Button, label)
}

fn registry_layout(name: &str) -> f32 {
    theme::registry::registry().host.layout[name]
}

/// `image` at `height`, at the art's own aspect.
fn art_image(art: &Art, image: Arc<RenderImage>, height: f32) -> gpui::Img {
    img(ImageSource::Render(image)).h(px(height)).w(px(height * aspect(art))).object_fit(object_fit(art.fit))
}

fn object_fit(fit: Fit) -> ObjectFit {
    match fit {
        Fit::Contain => ObjectFit::Contain,
        Fit::Cover => ObjectFit::Cover,
    }
}

fn aspect(art: &Art) -> f32 {
    art.width as f32 / art.height as f32
}

/// The part of a `source`-sized image that `ObjectFit::Cover` shows in a `frame`-sized box, in the source's pixels:
/// the image scaled at its own aspect until it fills the box, its overflow cut evenly from either side.
pub fn cover_crop(source: Size<f32>, frame: Size<f32>) -> Bounds<f32> {
    let scale = (frame.width / source.width).max(frame.height / source.height);
    let shown = size(frame.width / scale, frame.height / scale);
    Bounds::new(point((source.width - shown.width) / 2., (source.height - shown.height) / 2.), shown)
}

/// The art filling an illustration slot at the height it is drawn at, or nothing: an empty slot collapses.
pub fn illustration(slot: &str, theme: &ThemeSnapshot) -> Option<gpui::Img> {
    let height = if slot == "voyage.atmosphere" { 56. } else { 64. };
    theme.illustration(slot).map(|art| art_image(art, art.still.clone(), height))
}

/// The crew member in a square framed as the artwork-pack specimen frames it: its art at its own aspect on the window,
/// animated only while drawn and not under Reduce Motion, or the role monogram on the selection. Named for its role,
/// whatever the art shows.
pub fn avatar(role: &str, state: &str, theme: &ThemeSnapshot, reduce_motion: bool) -> gpui::AnyElement {
    avatar_at(role, state, 48., theme, reduce_motion)
}

/// Art resampled to the pixels it is drawn at, by the decoded image, its output width and height. Output size is
/// side times scale, so a change of either is its own entry.
#[derive(Default)]
pub struct Renditions(HashMap<(ImageId, u32, u32), Arc<RenderImage>>);

impl Global for Renditions {}

/// Past this many renditions the cache starts again, so a run of pack switches can't grow it without bound.
const MOST_RENDITIONS: usize = 256;

impl Renditions {
    pub fn get(&self, image: &RenderImage, width: u32, height: u32) -> Option<&Arc<RenderImage>> {
        self.0.get(&(image.id, width, height))
    }
}

/// The device-pixel size `fit` draws a `width` by `height` picture at in a `box_side`-point square at `scale`.
pub fn drawn_pixels(width: u32, height: u32, fit: Fit, box_side: f32, scale: f32) -> (u32, u32) {
    let (across, down) = (box_side / width as f32, box_side / height as f32);
    let points = match fit {
        Fit::Contain => across.min(down),
        Fit::Cover => across.max(down),
    };
    let pixels = |side: u32| ((side as f32 * points * scale).round() as u32).max(1);
    (pixels(width), pixels(height))
}

/// `image` at `width` by `height` device pixels, area-averaged in premultiplied colour so no colour from under
/// transparent pixels darkens an edge. The image itself where that would not shrink it.
fn rendition(image: &Arc<RenderImage>, width: u32, height: u32, window: &mut Window, cx: &mut App) -> Arc<RenderImage> {
    let source = image.size(0);
    let (source_width, source_height) = (source.width.0 as u32, source.height.0 as u32);
    if width >= source_width || height >= source_height {
        return image.clone();
    }
    if let Some(found) = cx.default_global::<Renditions>().get(image, width, height) {
        return found.clone();
    }
    let Some(bytes) = image.as_bytes(0) else { return image.clone() };
    // BGRA stays BGRA: only the alpha's place matters here.
    let premultiplied = ImageBuffer::<Rgba<u16>, Vec<u16>>::from_fn(source_width, source_height, |x, y| {
        let at = ((y * source_width + x) * 4) as usize;
        let alpha = u32::from(bytes[at + 3]);
        let colour = |channel: u8| (u32::from(channel) * alpha * 65535 / (255 * 255)) as u16;
        Rgba([colour(bytes[at]), colour(bytes[at + 1]), colour(bytes[at + 2]), (alpha * 257) as u16])
    });
    let shrunk = imageops::thumbnail(&premultiplied, width, height);
    let straight = ImageBuffer::<Rgba<u8>, Vec<u8>>::from_fn(width, height, |x, y| {
        let [b, g, r, alpha] = shrunk.get_pixel(x, y).0.map(u32::from);
        if alpha == 0 {
            return Rgba([0; 4]);
        }
        let colour = |channel: u32| ((channel * 255 + alpha / 2) / alpha).min(255) as u8;
        Rgba([colour(b), colour(g), colour(r), ((alpha + 128) / 257) as u8])
    });
    let made = Arc::new(RenderImage::new(vec![image::Frame::new(straight)]));
    let renditions = cx.default_global::<Renditions>();
    let evicted = if renditions.0.len() >= MOST_RENDITIONS { std::mem::take(&mut renditions.0) } else { HashMap::new() };
    renditions.0.insert((image.id, width, height), made.clone());
    for (_, old) in evicted {
        cx.drop_image(old, Some(window));
    }
    made
}

/// The avatar in a `side`-point square.
pub fn avatar_at(role: &str, state: &str, side: f32, theme: &ThemeSnapshot, reduce_motion: bool) -> gpui::AnyElement {
    let look = theme.crew(role, state);
    let frame = div().id(SharedString::from(format!("avatar-{role}-{state}-{side}"))).flex().flex_none().items_center().justify_center().size(px(side)).overflow_hidden()
        .rounded(theme.length("radius-md")).border(theme.layout("hairline")).border_color(theme.color("divider"));
    // The still and each frame of the motion are laid out alike, centred in one box and clipped to the frame's inner radius.
    let inner = theme.length("radius-md") - theme.layout("hairline");
    let box_side = side - 2. * f32::from(theme.layout("hairline"));
    let drawn = match look.art {
        Some(art) => {
            let (fit, width, height) = (art.fit, art.width, art.height);
            // Each picture is resampled to the pixels the frame draws it at, at the window's scale when it is laid out.
            let picture = move |image: Arc<RenderImage>| {
                let source = ImageSource::Custom(Arc::new(move |window: &mut Window, cx: &mut App| {
                    let (width, height) = drawn_pixels(width, height, fit, box_side, window.scale_factor());
                    Some(Ok(rendition(&image, width, height, window, cx)))
                }));
                img(source).size_full().object_fit(object_fit(fit)).rounded(inner)
            };
            let frame = frame.bg(theme.color("window"));
            if art.frames.is_empty() || reduce_motion {
                frame.child(picture(art.still.clone()))
            } else {
                let frames = art.frames.clone();
                let count = frames.len();
                frame.child(div().size_full().flex().items_center().justify_center().with_animation(
                    SharedString::from(format!("{role}-{state}")),
                    Animation::new(art.frame * count as u32).repeat(),
                    move |el, delta| el.child(picture(frames[((delta * count as f32) as usize).min(count - 1)].clone())),
                ))
            }
        }
        None => theme.text("mono-md").apply(frame)
            .bg(theme.color("selection")).text_color(theme.color("primary"))
            .child(look.monogram),
    };
    labelled(drawn, Role::Image, look.name).into_any_element()
}

pub fn state_words(state: &str) -> &'static str {
    match state {
        "working" => "Working",
        "thinking" => "Thinking",
        _ => "Idle",
    }
}

impl Render for ThemeProof {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        if let Some((ix, delta)) = self.anchor.take() {
            if let Some(item) = self.scroll.bounds_for_item(ix) {
                let offset = self.scroll.offset();
                self.scroll.set_offset(point(offset.x, self.scroll.bounds().top() + delta - item.top()));
            }
        }
        if theme.generation != self.drawn {
            if self.drawn != 0 {
                // The child bounds are still the old layout's: note the anchor now, restore it once the new one is laid out.
                self.anchor = Some(self.scroll.logical_scroll_top());
                window.request_animation_frame();
            }
            self.drawn = theme.generation;
        }
        let reduce_motion = cx.reduce_motion();
        let selection = &theme.selection;
        let crew_label = theme.crew.as_ref().map_or("None (monograms)".into(), |pack| pack.manifest.label.clone());
        let illustration_label = illustration_label(&theme);

        let [appearance, crew_focus, illustration_focus, art, motion, checks] = &self.buttons;
        let toolbar = div().flex().flex_wrap().gap(theme.space("2")).p(theme.space("3"))
            .bg(theme.color("sidebar")).border_b_1().border_color(theme.color("divider"))
            .child(button("appearance", format!("Appearance: {}", theme.appearance.manifest.label), None,
                cx.listener(|proof, _, _, cx| {
                    let next = if theme::current(cx).appearance.manifest.id == MIDNIGHT { FIELDNOTES } else { MIDNIGHT };
                    proof.switch(|selection| selection.explicit.appearance = built_in(next), cx)
                }), appearance, window, &theme))
            .child(button("crew", format!("Crew: {crew_label}"), None,
                cx.listener(|proof, _, _, cx| proof.switch(|selection| {
                    selection.explicit.crew = next_crew(&selection.explicit.crew);
                }, cx)), crew_focus, window, &theme))
            .child(button("illustration", format!("Illustration: {illustration_label}"), None,
                cx.listener(|proof, _, _, cx| proof.switch(|selection| {
                    selection.explicit.illustration = next_in(&illustration_cycle(), &selection.explicit.illustration);
                }, cx)), illustration_focus, window, &theme))
            .child(button("character-art", format!("Character art: {}", if selection.character_art { "On" } else { "Off" }),
                Some(selection.character_art),
                cx.listener(|proof, _, _, cx| proof.switch(|selection| {
                    selection.character_art = !selection.character_art;
                }, cx)), art, window, &theme))
            .child(button("reduce-motion", format!("Reduce Motion: {}", if reduce_motion { "On" } else { "Off" }), Some(reduce_motion),
                cx.listener(|_, _, _, cx| {
                    let reduce = !cx.reduce_motion();
                    cx.set_reduce_motion(reduce);
                }), motion, window, &theme))
            .child(button("checks", "Run checks".into(), None,
                cx.listener(|proof, _, _, cx| proof.start_checks(cx)), checks, window, &theme));

        let atmosphere = illustration("voyage.atmosphere", &theme).map(|art| art.w_full().flex_none());

        let crew = div().flex().flex_wrap().gap(theme.space("4")).children(CREW.iter().map(|(role, state, doing)| {
            let look = theme.crew(role, state);
            let source = source_words(look.step, &theme);
            div().flex().items_center().gap(theme.space("2"))
                .child(avatar(role, state, &theme, reduce_motion))
                .child(div().flex().flex_col()
                    .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(look.name))
                    .child(theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary"))
                        .child(format!("{}: {doing}{source}", state_words(state)))))
        }));

        let blocks = div().id("blocks").debug_selector(|| "blocks".into()).flex().flex_col().gap(theme.space("2")).h(px(180.)).flex_none().overflow_y_scroll()
            .track_scroll(&self.scroll).children(self.blocks.iter().cloned());

        let empty = div().flex().items_center().gap(theme.space("3")).p(theme.space("3"))
            .rounded(theme.length("radius-md")).bg(theme.color("canvas")).border_1().border_color(theme.color("divider"))
            .children(illustration("workspace.empty", &theme))
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary"))
                .child("No open questions on this Voyage."));

        let focused = self.draft_focus.is_focused(window);
        let placeholder = "Write to the First mate…";
        let draft = div().id("draft").track_focus(&self.draft_focus).tab_stop(true)
            .aria_placeholder(placeholder).aria_value(self.draft.clone())
            .on_key_down(cx.listener(Self::on_draft_key))
            .p(theme.space("2")).rounded(theme.length("radius-sm"))
            .border(theme.focus_width()).border_color(if focused { theme.color("focus") } else { theme.color("divider") })
            .bg(theme.color("elevated"))
            .child(if self.draft.is_empty() {
                theme.text("body-md").apply(div()).text_color(theme.color("ink-muted")).child(placeholder)
            } else {
                theme.text("body-md").apply(div()).text_color(theme.color("on-elevated")).child(self.draft.clone())
            });

        let evidence = div().flex().items_center().gap(theme.space("3"))
            .child(img(ImageSource::Image(self.evidence.clone())).w(px(80.)).h(px(50.)).object_fit(ObjectFit::Contain))
            .child(theme.text("mono-md").apply(div()).text_color(theme.color("primary")).child("evidence/contrast-run.png"))
            .child(theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary"))
                .child(format!("Checks: {:?}", self.checks)));

        let body = div().flex().flex_col().gap(theme.space("4")).p(theme.space("6"))
            .child(div().flex().child(theme.text("display-lg").apply(div()).debug_selector(|| "heading".into())
                .text_color(theme.color("ink-primary")).child("Marlotte redesign")))
            .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary"))
                .child(format!("Voyage · Runtime theme proof · generation {}", theme.generation)))
            .children(self.report.clone().map(|report| {
                theme.text("body-sm").apply(div()).p(theme.space("2")).rounded(theme.length("radius-sm"))
                    .bg(theme.color("failure")).text_color(theme.color("on-failure")).child(report)
            }))
            .child(crew)
            .child(blocks)
            .child(empty)
            .child(labelled(draft, Role::TextInput, "Draft"))
            .child(evidence);

        label_root(tab_root(div()).size_full().flex().flex_col().bg(theme.color("window")).text_color(theme.color("on-window"))
            .font_family(theme.family("body"))
            .child(toolbar)
            .children(atmosphere)
            .child(body))
    }
}

#[cfg(test)]
mod tests;
