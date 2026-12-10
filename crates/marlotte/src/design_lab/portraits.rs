//! The crew pack's portraits for review: every role at each avatar size on the window, sidebar and card, each role's
//! states as the crew chain resolves them, and each portrait with its frame, opaque box and centroid drawn over it.
//! What is drawn is the current crew pick; the toolbar's crew control switches it.

use std::fs;
use std::path::Path;

use gpui::{canvas, div, outline, point, prelude::*, px, size, AnyElement, App, BorderStyle, Bounds, Hsla, Point, Size};

use crate::theme::registry::registry;
use crate::theme::{self, pack::Art, CrewStep, Report, ThemeSnapshot, BUILT_IN, BUILT_IN_CREWS, BUILT_IN_CREW_VERSION};
use crate::theme_proof::avatar_at;

pub const STATES: &[&str] = &["window", "sidebar", "card", "fallbacks", "alignment"];

/// The avatar sizes a portrait must read at, in points.
pub const SIDES: [f32; 4] = [24., 32., 48., 64.];

/// The side each portrait is drawn at under its alignment overlay.
const ALIGNMENT_SIDE: f32 = 112.;

/// A copy of the shipped crew pack with one role's portrait taken out, so the Lab can show that role alone falling
/// through to its monogram.
pub const GAP: &str = "expedition-crew-gap";
pub const GAP_ROLE: &str = "bosun";

/// Writes the gap pack under `dir` and installs it.
pub fn install_gap(dir: &Path, cx: &mut App) -> Result<(), Report> {
    let source = Path::new(BUILT_IN).join(BUILT_IN_CREWS[0]);
    let copy = dir.join(GAP);
    let unreadable = |why: std::io::Error| Report { pack: GAP.into(), refusal: theme::pack::Refusal::Unreadable(why.to_string()) };
    fs::create_dir_all(&copy).map_err(unreadable)?;
    for entry in fs::read_dir(&source).map_err(unreadable)? {
        let entry = entry.map_err(unreadable)?;
        fs::copy(entry.path(), copy.join(entry.file_name())).map_err(unreadable)?;
    }
    let mut manifest: serde_json::Value = serde_json::from_slice(&fs::read(copy.join("pack.json")).map_err(unreadable)?)
        .expect("the shipped crew pack's manifest is JSON");
    manifest["id"] = GAP.into();
    manifest["label"] = format!("{} · {GAP_ROLE} missing", manifest["label"].as_str().unwrap_or_default()).into();
    let gone = manifest["assets"].as_object_mut().and_then(|assets| assets.remove(&format!("{GAP_ROLE}.neutral")));
    if let Some(path) = gone.as_ref().and_then(|asset| asset["path"].as_str()) {
        fs::remove_file(copy.join(path)).map_err(unreadable)?;
    }
    fs::write(copy.join("pack.json"), serde_json::to_vec(&manifest).expect("a manifest serializes")).map_err(unreadable)?;
    theme::import(&copy, cx).map(drop)
}

/// The shipped crew pack, at the version it ships.
pub fn shipped() -> theme::PackRef {
    theme::PackRef::new(BUILT_IN_CREWS[0], BUILT_IN_CREW_VERSION)
}

/// Where a portrait's coverage sits in its own pixels: the box holding every pixel at least half covered, and the
/// centroid of the alpha.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Alignment {
    pub opaque: Bounds<f32>,
    pub centroid: Point<f32>,
}

/// The alignment of a `width` by `height` picture whose alpha at a pixel `alpha` reads. `None` for one with nothing
/// half covered.
pub fn alignment(width: u32, height: u32, alpha: impl Fn(u32, u32) -> u8) -> Option<Alignment> {
    let (mut min, mut max) = ((u32::MAX, u32::MAX), (0, 0));
    let (mut total, mut x_sum, mut y_sum) = (0f64, 0f64, 0f64);
    for y in 0..height {
        for x in 0..width {
            let a = alpha(x, y);
            total += f64::from(a);
            x_sum += f64::from(a) * (f64::from(x) + 0.5);
            y_sum += f64::from(a) * (f64::from(y) + 0.5);
            if a >= 128 {
                min = (min.0.min(x), min.1.min(y));
                max = (max.0.max(x), max.1.max(y));
            }
        }
    }
    (min.0 <= max.0).then(|| Alignment {
        opaque: Bounds::from_corners(point(min.0 as f32, min.1 as f32), point(max.0 as f32 + 1., max.1 as f32 + 1.)),
        centroid: point((x_sum / total) as f32, (y_sum / total) as f32),
    })
}

/// The alignment of decoded art, read from its still.
pub fn art_alignment(art: &Art) -> Option<Alignment> {
    let bytes = art.still.as_bytes(0)?;
    let width = art.still.size(0).width.0 as u32;
    alignment(art.width, art.height, |x, y| bytes[((y * width + x) * 4 + 3) as usize])
}

/// The view in `state`, from the current crew pick.
pub fn draw(state: &str, theme: &ThemeSnapshot, reduce_motion: bool) -> AnyElement {
    match state {
        "fallbacks" => fallbacks(theme, reduce_motion),
        "alignment" => alignments(theme, reduce_motion),
        surface => sizes(surface, theme, reduce_motion),
    }
}

fn roles() -> impl Iterator<Item = &'static str> {
    registry().crew.roles.keys().map(String::as_str)
}

fn caption(words: impl Into<gpui::SharedString>, colour: &str, theme: &ThemeSnapshot) -> gpui::Div {
    theme.text("caption-md").apply(div()).text_color(theme.color(colour)).child(words.into())
}

/// A column of captions, one per `rows` entry, then a column per role, its name at the head and a cell per row. Each
/// row is `height` tall in every column, so the rows line up. On a narrow frame the columns wrap and the grid scrolls
/// down to them, and the caption column's head counts the roles, so none goes unnoticed.
fn grid(surface: &str, rows: Vec<(String, f32, Vec<AnyElement>)>, theme: &ThemeSnapshot) -> AnyElement {
    let gap = theme.space("3");
    let column = |head: AnyElement, cells: Vec<(f32, AnyElement)>, width: f32| {
        div().flex().flex_col().gap(gap).w(px(width)).flex_none().child(head)
            .children(cells.into_iter().map(|(height, cell)| div().flex().items_center().h(px(height)).child(cell)))
    };
    let head = |words: String| caption(words, "ink-secondary", theme).into_any_element();
    let mut by_role: Vec<Vec<(f32, AnyElement)>> = roles().map(|_| Vec::new()).collect();
    let mut labels = Vec::new();
    for (name, height, cells) in rows {
        labels.push((height, head(name)));
        for (role, cell) in by_role.iter_mut().zip(cells) {
            role.push((height, cell));
        }
    }
    let panel = div().flex().flex_wrap().gap(gap).p(theme.space("4")).max_w_full()
        .child(column(head(format!("{} roles", roles().count())), labels, 64.))
        .children(roles().zip(by_role).map(|(role, cells)| column(head(registry().crew.roles[role].name.clone()), cells, 96.)));
    let panel = match surface {
        "card" => panel.bg(theme.color("card")).border(theme.layout("hairline")).border_color(theme.color("card-border"))
            .rounded(theme.length("radius-md")),
        "sidebar" => panel.bg(theme.color("sidebar")),
        _ => panel.bg(theme.color("window")),
    };
    div().id("crew-portraits-grid").size_full().flex().items_start().overflow_y_scroll().child(panel).into_any_element()
}

/// Every role's neutral portrait at each avatar size, on `surface`.
fn sizes(surface: &str, theme: &ThemeSnapshot, reduce_motion: bool) -> AnyElement {
    let rows = SIDES.iter().map(|&side| {
        (format!("{side} pt"), side, roles().map(|role| avatar_at(role, "neutral", side, theme, reduce_motion)).collect())
    }).collect();
    grid(surface, rows, theme)
}

fn step_words(step: CrewStep) -> &'static str {
    match step {
        CrewStep::Requested => "Its own",
        CrewStep::Neutral => "Neutral pose",
        CrewStep::BuiltIn => "Built-in",
        CrewStep::Monogram => "Monogram",
    }
}

/// Each role in each state at 48 points, with the step of the crew chain that drew it.
fn fallbacks(theme: &ThemeSnapshot, reduce_motion: bool) -> AnyElement {
    let rows = registry().crew.states.iter().map(|state| {
        let cells = roles().map(|role| {
            div().flex().flex_col().gap(theme.space("1"))
                .child(avatar_at(role, state, 48., theme, reduce_motion))
                .child(caption(step_words(theme.crew(role, state).step), "ink-muted", theme))
                .into_any_element()
        }).collect();
        // The avatar and its caption.
        (state.clone(), 48. + 24., cells)
    }).collect();
    grid("window", rows, theme)
}

/// Each portrait large on the window, with the art's frame, its opaque box and centroid, and the seven's median
/// centroid and top drawn over it.
fn alignments(theme: &ThemeSnapshot, reduce_motion: bool) -> AnyElement {
    let found: Vec<Option<(Alignment, Size<f32>)>> = roles().map(|role| {
        let art = theme.crew(role, "neutral").art?;
        Some((art_alignment(art)?, size(art.width as f32, art.height as f32)))
    }).collect();
    let median = |value: fn(&Alignment) -> f32| {
        let mut values: Vec<f32> = found.iter().flatten().map(|(found, _)| value(found)).collect();
        values.sort_by(f32::total_cmp);
        values.get(values.len() / 2).copied()
    };
    let (centre_y, top) = (median(|found| found.centroid.y), median(|found| found.opaque.top()));
    let (focus, primary, muted) = (theme.color("focus"), theme.color("primary"), theme.color("ink-muted"));
    let hairline = f32::from(theme.layout("hairline"));
    let cells: Vec<AnyElement> = roles().zip(found).map(|(role, found)| {
        let overlay = found.map(|(found, source)| canvas(|_, _, _| {}, move |bounds, _, window, _| {
            // Contained in the frame's inner box, as the avatar draws it.
            let inner = f32::from(bounds.size.width) - 2. * hairline;
            let scale = (inner / source.width).min(inner / source.height);
            let origin = point(
                f32::from(bounds.origin.x) + hairline + (inner - source.width * scale) / 2.,
                f32::from(bounds.origin.y) + hairline + (inner - source.height * scale) / 2.,
            );
            let at = |x: f32, y: f32| point(px(origin.x + x * scale), px(origin.y + y * scale));
            let mut line = |from: Point<gpui::Pixels>, to: Point<gpui::Pixels>, colour: Hsla, style| {
                // A line is a box a point across, so its outline draws.
                let to = point(to.x.max(from.x + px(1.)), to.y.max(from.y + px(1.)));
                window.paint_quad(outline(Bounds::from_corners(from, to), colour, style));
            };
            line(at(0., 0.), at(source.width, source.height), muted, BorderStyle::Solid);
            line(at(found.opaque.left(), found.opaque.top()), at(found.opaque.right(), found.opaque.bottom()), focus, BorderStyle::Dashed);
            for (y, colour) in [(centre_y, muted), (top, muted)].into_iter().filter_map(|(y, colour)| Some((y?, colour))) {
                line(at(0., y), at(source.width, y), colour, BorderStyle::Dashed);
            }
            let c = found.centroid;
            line(at(c.x - 16., c.y), at(c.x + 16., c.y), primary, BorderStyle::Solid);
            line(at(c.x, c.y - 16.), at(c.x, c.y + 16.), primary, BorderStyle::Solid);
        }).absolute().top_0().left_0().size_full());
        div().relative().size(px(ALIGNMENT_SIDE)).child(avatar_at(role, "neutral", ALIGNMENT_SIDE, theme, reduce_motion)).children(overlay)
            .into_any_element()
    }).collect();
    let column = px(ALIGNMENT_SIDE + 16.);
    let header = div().flex().children(roles().map(|role| caption(registry().crew.roles[role].name.clone(), "ink-secondary", theme).w(column).flex_none()));
    let row = div().flex().children(cells.into_iter().map(|cell| div().w(column).flex_none().child(cell)));
    div().flex().child(div().flex().flex_col().gap(theme.space("3")).p(theme.space("4")).bg(theme.color("window"))
        .child(header).child(row)
        .child(caption("Solid: the art's frame. Dashed box: pixels at least half covered. Cross: the alpha centroid. \
            Dashed lines: the median centroid and top of the seven.", "ink-muted", theme)))
        .into_any_element()
}
