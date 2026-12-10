//! Voyage atmosphere art framed as design's specimens frame it: the 10A Project home banner and the validation_08
//! pack-slot thumbnail, each with or without an outline of the safe area design keeps the subject in.

use gpui::{canvas, div, outline, point, prelude::*, px, relative, size, AnyElement, BorderStyle, Bounds, Size};

use crate::theme::registry::registry;
use crate::theme::ThemeSnapshot;
use crate::theme_proof::{cover_crop, illustration};

pub const STATES: &[&str] = &["banner", "banner-safe-area", "thumbnail", "thumbnail-safe-area"];

const SLOT: &str = "voyage.atmosphere";

/// The centred share of the art design keeps the boat and moon inside: 1600 by 680 of the approved 2400 by 800.
const SAFE_AREA: Size<f32> = Size { width: 1600. / 2400., height: 680. / 800. };

/// 10A's art column is 144 points tall.
const BANNER_HEIGHT: f32 = 144.;

/// validation_08's thumbnail is 112 by 56 points, its hairline border inside that.
const THUMBNAIL: Size<f32> = Size { width: 112., height: 56. };

/// The safe area of `source`-sized art, in its pixels.
pub fn safe_area(source: Size<f32>) -> Bounds<f32> {
    let safe = size(source.width * SAFE_AREA.width, source.height * SAFE_AREA.height);
    Bounds::new(point((source.width - safe.width) / 2., (source.height - safe.height) / 2.), safe)
}

/// Whether a centred cover of `source`-sized art in a `frame`-sized box shows all of its safe area.
pub fn holds_safe_area(source: Size<f32>, frame: Size<f32>) -> bool {
    let (shown, safe) = (cover_crop(source, frame), safe_area(source));
    shown.left() <= safe.left() && safe.right() <= shown.right() && shown.top() <= safe.top() && safe.bottom() <= shown.bottom()
}

/// The 10A banner's art box in a window `width` points wide: the right 5 of 12 columns of the page's section, which
/// is the window less the sidebar, its hairline and the page's padding either side, inside the section's border and
/// right of the column's own hairline.
pub fn banner_art(width: f32) -> Size<f32> {
    let layout = |name: &str| registry().host.layout[name];
    let hairline = layout("hairline");
    let section = width - page_reserve() - 2. * hairline;
    size(section * 5. / 12. - hairline, BANNER_HEIGHT)
}

/// The thumbnail's art inside its border.
pub fn thumbnail_art() -> Size<f32> {
    let hairline = registry().host.layout["hairline"];
    size(THUMBNAIL.width - 2. * hairline, THUMBNAIL.height - 2. * hairline)
}

/// What a page beside the sidebar gives up of the window's width.
fn page_reserve() -> f32 {
    let layout = |name: &str| registry().host.layout[name];
    layout("sidebar_width") + layout("hairline") + 2. * layout("document_padding")
}

/// The component in `state`, its art from the current illustration pick; with none, the slot collapses.
pub fn draw(state: &str, theme: &ThemeSnapshot) -> AnyElement {
    let overlay = state.ends_with("-safe-area");
    if state.starts_with("banner") { banner(overlay, theme) } else { thumbnail(overlay, theme) }
}

/// The art covering its box, centred, with the safe area outlined over it when asked. Its corners round inside a
/// `radius-md` border: all four, or the right two where it ends a section.
fn art(overlay: bool, all_corners: bool, theme: &ThemeSnapshot) -> Option<impl IntoElement> {
    let source = theme.illustration(SLOT).map(|art| size(art.width as f32, art.height as f32))?;
    let inner = theme.length("radius-md") - theme.layout("hairline");
    let image = illustration(SLOT, theme)?.size_full();
    let image = if all_corners { image.rounded(inner) } else { image.rounded_r(inner) };
    let focus = theme.color("focus");
    Some(div().relative().size_full().overflow_hidden().child(image).children(overlay.then(|| {
        canvas(|_, _, _| {}, move |bounds, _, window, _| {
            let frame = size(f32::from(bounds.size.width), f32::from(bounds.size.height));
            let (shown, safe) = (cover_crop(source, frame), safe_area(source));
            let scale = frame.width / shown.size.width;
            let at = |x: f32, y: f32| point(bounds.origin.x + px((x - shown.origin.x) * scale), bounds.origin.y + px((y - shown.origin.y) * scale));
            window.paint_quad(outline(Bounds::from_corners(at(safe.left(), safe.top()), at(safe.right(), safe.bottom())), focus, BorderStyle::Dashed));
        }).absolute().top_0().left_0().size_full()
    })))
}

/// 10A's Project home section: its words on the left 7 of 12 columns and the art on the right 5, 144 points tall.
/// The page's sidebar and padding are kept clear on the right, so a 1440 point window's banner fits the stage.
fn banner(overlay: bool, theme: &ThemeSnapshot) -> AnyElement {
    let words = div().flex().flex_col().gap(theme.space("2")).p(theme.space("6"))
        .child(theme.text("mono-sm").apply(div()).text_color(theme.color("primary")).child("PROJECT HOME · QUIET WORKSPACE"))
        .child(theme.text("headline-lg").apply(div()).text_color(theme.color("ink-primary"))
            .child("Marlotte Design System & GPUI Consolidation"))
        .child(theme.text("body-sm").apply(div()).text_color(theme.color("ink-secondary"))
            .child("Organize human-owned tasks, review design specifications, and stage Voyages at your own pace. No agents are currently running."));
    let art = art(overlay, false, theme).map(|art| {
        div().debug_selector(|| "banner-art".into()).w(relative(5. / 12.)).h(px(BANNER_HEIGHT)).flex_none()
            .border_l(theme.layout("hairline")).border_color(theme.color("divider")).child(art)
    });
    let words = match art {
        Some(_) => words.w(relative(7. / 12.)).flex_none(),
        None => words.flex_1(),
    };
    div().w_full().pr(px(page_reserve())).child(div().flex().items_center().overflow_hidden()
        .rounded(theme.length("radius-md")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .bg(theme.color("sidebar")).child(words).children(art))
        .into_any_element()
}

/// validation_08's pack slot card: its header, then the art as a 112 by 56 thumbnail beside the pack's name and what
/// the slot promises.
fn thumbnail(overlay: bool, theme: &ThemeSnapshot) -> AnyElement {
    let mono = |colour: &str, words: &'static str| theme.text("mono-sm").apply(div()).text_color(theme.color(colour)).child(words);
    let label = theme.illustration.as_ref().map_or_else(|| "No illustration".into(), |pack| pack.manifest.label.clone());
    let art = art(overlay, true, theme).map(|art| {
        div().debug_selector(|| "thumbnail-art".into()).flex_none().w(px(THUMBNAIL.width)).h(px(THUMBNAIL.height))
            .rounded(theme.length("radius-md")).overflow_hidden()
            .border(theme.layout("hairline")).border_color(theme.color("divider")).child(art)
    });
    let row = div().flex().items_center().gap(theme.space("3")).p(theme.space("2"))
        .rounded(theme.length("radius-md")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .bg(theme.color("elevated"))
        .children(art)
        .child(div().flex().flex_col()
            .child(theme.text("label-md").apply(div()).text_color(theme.color("ink-primary")).child(label))
            .child(theme.text("caption-md").apply(div()).text_color(theme.color("ink-secondary"))
                .child("Optional atmospheric horizon; never required for functional chrome.")));
    div().flex().child(div().flex().flex_col().gap(theme.space("3")).p(theme.space("4"))
        .rounded(theme.length("radius-md")).border(theme.layout("hairline")).border_color(theme.color("divider"))
        .bg(theme.color("sidebar"))
        .child(div().flex().justify_between().gap(theme.space("4"))
            .child(mono("ink-secondary", "PACK SLOT · VOYAGE ATMOSPHERE ILLUSTRATION"))
            .child(mono("primary", "Swappable Slot")))
        .child(row))
        .into_any_element()
}
