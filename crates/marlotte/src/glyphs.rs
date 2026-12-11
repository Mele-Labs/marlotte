//! Marlotte's glyphs: 12×12 shapes drawn at a 1.5pt stroke, as R03 sets them (custom 12×12 glyphs, no icon font).
//! The six status glyphs are foundations §7's "instrument glyphs", one shape each, read beside their word. The place
//! and control glyphs are drawn to the same box and stroke so a column of them sits at one optical weight.

use gpui::{canvas, point, px, Bounds, Hsla, IntoElement, PathBuilder, Pixels, Point, Styled, Window};

/// The glyph box's side, in points.
pub const SIDE: f32 = 12.;
const STROKE: f32 = 1.5;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Glyph {
    // Places in the sidebar.
    Home,
    Voyages,
    Skiffs,
    Documents,
    Tasks,
    // Controls.
    Sidebar,
    Search,
    More,
    // The context sidebar's: a tree's closed and open groups, the way back or up between contexts, and clearing a search.
    Back,
    Closed,
    Open,
    Up,
    Clear,
    // Foundations §7's status glyphs.
    Done,
    Ready,
    Running,
    Waiting,
    Decision,
    Failed,
    // The Design Lab's areas.
    Foundations,
    Catalogue,
    Experiences,
    Motion,
    Specs,
}

impl Glyph {
    pub const PLACES: [Glyph; 5] = [Glyph::Home, Glyph::Voyages, Glyph::Skiffs, Glyph::Documents, Glyph::Tasks];
    pub const CONTROLS: [Glyph; 3] = [Glyph::Sidebar, Glyph::Search, Glyph::More];
    pub const CONTEXT: [Glyph; 5] = [Glyph::Back, Glyph::Closed, Glyph::Open, Glyph::Up, Glyph::Clear];
    pub const STATUS: [Glyph; 6] = [Glyph::Done, Glyph::Ready, Glyph::Running, Glyph::Waiting, Glyph::Decision, Glyph::Failed];
    pub const AREAS: [Glyph; 5] = [Glyph::Foundations, Glyph::Catalogue, Glyph::Experiences, Glyph::Motion, Glyph::Specs];

    /// The glyph a fixture names, such as a place's `glyph`.
    pub fn named(name: &str) -> Option<Glyph> {
        Some(match name {
            "home" => Glyph::Home,
            "voyages" => Glyph::Voyages,
            "skiffs" => Glyph::Skiffs,
            "documents" => Glyph::Documents,
            "tasks" => Glyph::Tasks,
            "sidebar" => Glyph::Sidebar,
            "search" => Glyph::Search,
            "more" => Glyph::More,
            _ => return None,
        })
    }

    /// What it shows, for the Design Lab's sheet.
    pub fn word(self) -> &'static str {
        match self {
            Glyph::Home => "Home",
            Glyph::Voyages => "Voyages",
            Glyph::Skiffs => "Skiffs",
            Glyph::Documents => "Documents",
            Glyph::Tasks => "Tasks",
            Glyph::Sidebar => "Sidebar",
            Glyph::Search => "Search",
            Glyph::More => "More",
            Glyph::Back => "Back",
            Glyph::Closed => "Closed",
            Glyph::Open => "Open",
            Glyph::Up => "Up",
            Glyph::Clear => "Clear",
            Glyph::Done => "Done",
            Glyph::Ready => "Ready",
            Glyph::Running => "Running",
            Glyph::Waiting => "Waiting",
            Glyph::Decision => "Decision needed",
            Glyph::Failed => "Failed",
            Glyph::Foundations => "Foundations",
            Glyph::Catalogue => "Component catalogue",
            Glyph::Experiences => "Application experiences",
            Glyph::Motion => "Motion Lab",
            Glyph::Specs => "Specs and reviews",
        }
    }
}

/// One stroke or fill of a glyph, in the 12×12 box's own coordinates.
enum Part {
    /// An open run of points.
    Line(&'static [(f32, f32)]),
    /// A closed run of points.
    Shape(&'static [(f32, f32)]),
    /// A circle's centre and radius, stroked; dashed where it has a dash and gap.
    Ring(f32, f32, f32, Option<(f32, f32)>),
    /// A filled dot's centre and radius.
    Dot(f32, f32, f32),
    /// An arc from one point to another round a circle of this radius, the long way.
    Arc((f32, f32), (f32, f32), f32),
    /// A cubic curve from one point to another, by its two control points.
    Curve((f32, f32), (f32, f32), (f32, f32), (f32, f32)),
}

fn parts(glyph: Glyph) -> &'static [Part] {
    use Part::*;
    match glyph {
        Glyph::Home => &[Shape(&[(2., 5.5), (6., 2.), (10., 5.5), (10., 10.), (2., 10.)]), Line(&[(5., 10.), (5., 7.), (7., 7.), (7., 10.)])],
        Glyph::Voyages => &[Shape(&[(1.75, 2.25), (10.25, 2.25), (10.25, 9.75), (1.75, 9.75)]), Line(&[(1.75, 6.), (10.25, 6.)])],
        Glyph::Skiffs => &[Shape(&[(6., 1.75), (9.5, 8.), (6., 8.)]), Line(&[(1.75, 10.), (10.25, 10.)])],
        Glyph::Documents => &[Shape(&[(2.75, 1.75), (7., 1.75), (9.25, 4.), (9.25, 10.25), (2.75, 10.25)]), Line(&[(7., 1.75), (7., 4.), (9.25, 4.)])],
        Glyph::Tasks => &[Shape(&[(1.75, 1.75), (10.25, 1.75), (10.25, 10.25), (1.75, 10.25)]), Line(&[(3.75, 6.), (5.25, 7.5), (8.25, 4.5)])],
        Glyph::Sidebar => &[Line(&[(1.75, 3.), (10.25, 3.)]), Line(&[(1.75, 6.), (10.25, 6.)]), Line(&[(1.75, 9.), (10.25, 9.)])],
        Glyph::Search => &[Ring(5.25, 5.25, 3.5, None), Line(&[(7.75, 7.75), (10.5, 10.5)])],
        Glyph::More => &[Dot(2.5, 6., 1.), Dot(6., 6., 1.), Dot(9.5, 6., 1.)],
        Glyph::Back => &[Line(&[(7.5, 2.5), (4., 6.), (7.5, 9.5)])],
        Glyph::Closed => &[Line(&[(4.5, 2.5), (8., 6.), (4.5, 9.5)])],
        Glyph::Open => &[Line(&[(2.5, 4.5), (6., 8.), (9.5, 4.5)])],
        Glyph::Up => &[Line(&[(2.5, 7.5), (6., 4.), (9.5, 7.5)])],
        Glyph::Clear => &[Line(&[(3., 3.), (9., 9.)]), Line(&[(9., 3.), (3., 9.)])],
        Glyph::Done => &[Line(&[(2.5, 6.2), (4.9, 8.6), (9.5, 3.6)])],
        Glyph::Ready => &[Ring(6., 6., 4.5, None), Dot(6., 6., 1.5)],
        Glyph::Running => &[Arc((6., 1.5), (1.5, 6.), 4.5)],
        Glyph::Waiting => &[Ring(6., 6., 4.5, Some((2.5, 2.)))],
        Glyph::Decision => &[Shape(&[(6., 1.5), (10.5, 6.), (6., 10.5), (1.5, 6.)])],
        Glyph::Failed => &[Shape(&[(6., 1.5), (10.5, 6.), (6., 10.5), (1.5, 6.)]), Line(&[(6., 4.2), (6., 6.6)])],
        Glyph::Foundations => &[
            Line(&[(1.75, 10.25), (10.25, 10.25)]),
            Line(&[(2.75, 10.25), (2.75, 6.5), (4.75, 6.5), (4.75, 10.25)]),
            Line(&[(5.75, 10.25), (5.75, 4.), (7.75, 4.), (7.75, 10.25)]),
            Line(&[(8.75, 10.25), (8.75, 1.75)]),
        ],
        Glyph::Catalogue => &[
            Shape(&[(1.75, 1.75), (5.25, 1.75), (5.25, 5.25), (1.75, 5.25)]),
            Shape(&[(6.75, 1.75), (10.25, 1.75), (10.25, 5.25), (6.75, 5.25)]),
            Shape(&[(1.75, 6.75), (5.25, 6.75), (5.25, 10.25), (1.75, 10.25)]),
            Ring(8.5, 8.5, 1.75, None),
        ],
        Glyph::Experiences => &[Shape(&[(1.75, 2.25), (10.25, 2.25), (10.25, 9.75), (1.75, 9.75)]), Line(&[(1.75, 4.5), (10.25, 4.5)]), Line(&[(4.5, 4.5), (4.5, 9.75)])],
        // The proposal's dot is a half-point circle under the stroke, so it reads at 1.25.
        Glyph::Motion => &[Curve((1.75, 10.), (4.5, 10.), (4.5, 2.), (10.25, 2.)), Dot(1.75, 10., 1.25)],
        Glyph::Specs => &[Shape(&[(2.75, 1.75), (7., 1.75), (9.25, 4.), (9.25, 10.25), (2.75, 10.25)]), Line(&[(4.5, 6.25), (5.75, 7.5), (7.75, 5.25)])],
    }
}

/// `glyph` in `color`, in its 12×12 box. Centre it in a wider column with the column's own alignment.
pub fn glyph(glyph: Glyph, color: Hsla) -> impl IntoElement + Styled {
    canvas(|_, _, _| (), move |bounds, _, window, _| paint(glyph, color, bounds, window)).flex_none().size(px(SIDE))
}

fn paint(glyph: Glyph, color: Hsla, bounds: Bounds<Pixels>, window: &mut Window) {
    let at = |(x, y): (f32, f32)| -> Point<Pixels> { bounds.origin + point(px(x), px(y)) };
    for part in parts(glyph) {
        let mut path = match part {
            Part::Dot(..) => PathBuilder::fill(),
            Part::Ring(_, _, _, Some((dash, gap))) => PathBuilder::stroke(px(STROKE)).dash_array(&[px(*dash), px(*gap)]),
            _ => PathBuilder::stroke(px(STROKE)),
        };
        match part {
            Part::Line(points) | Part::Shape(points) => {
                let Some((first, rest)) = points.split_first() else { continue };
                if rest.is_empty() {
                    continue;
                }
                path.move_to(at(*first));
                for point in rest {
                    path.line_to(at(*point));
                }
                if matches!(part, Part::Shape(_)) {
                    path.close();
                }
            }
            Part::Ring(x, y, r, _) | Part::Dot(x, y, r) => {
                let radii = point(px(*r), px(*r));
                path.move_to(at((x - r, *y)));
                path.arc_to(radii, px(0.), false, true, at((x + r, *y)));
                path.arc_to(radii, px(0.), false, true, at((x - r, *y)));
                path.close();
            }
            Part::Arc(from, to, r) => {
                path.move_to(at(*from));
                path.arc_to(point(px(*r), px(*r)), px(0.), true, true, at(*to));
            }
            Part::Curve(from, a, b, to) => {
                path.move_to(at(*from));
                path.cubic_bezier_to(at(*to), at(*a), at(*b));
            }
        }
        if let Ok(path) = path.build() {
            window.paint_path(path, color);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_place_has_a_glyph_and_each_status_its_own_shape() {
        for place in ["home", "voyages", "skiffs", "documents", "tasks"] {
            assert!(Glyph::named(place).is_some_and(|glyph| Glyph::PLACES.contains(&glyph)), "{place}");
        }
        let shapes: Vec<_> = Glyph::STATUS.iter().map(|glyph| glyph_shape(*glyph)).collect();
        for (ix, shape) in shapes.iter().enumerate() {
            assert!(!shapes[..ix].contains(shape), "{:?} has a shape of its own", Glyph::STATUS[ix]);
        }
    }

    /// A glyph's parts as numbers, to tell two shapes apart.
    fn glyph_shape(glyph: Glyph) -> Vec<String> {
        parts(glyph).iter().map(|part| match part {
            Part::Line(points) => format!("line {points:?}"),
            Part::Shape(points) => format!("shape {points:?}"),
            Part::Ring(x, y, r, dash) => format!("ring {x} {y} {r} {dash:?}"),
            Part::Dot(x, y, r) => format!("dot {x} {y} {r}"),
            Part::Arc(from, to, r) => format!("arc {from:?} {to:?} {r}"),
            Part::Curve(from, a, b, to) => format!("curve {from:?} {a:?} {b:?} {to:?}"),
        }).collect()
    }

    #[test]
    fn every_part_lies_inside_the_box() {
        let inside = |(x, y): (f32, f32)| (0. ..=SIDE).contains(&x) && (0. ..=SIDE).contains(&y);
        for glyph in Glyph::PLACES.into_iter().chain(Glyph::CONTROLS).chain(Glyph::CONTEXT).chain(Glyph::STATUS).chain(Glyph::AREAS) {
            for part in parts(glyph) {
                let points: Vec<(f32, f32)> = match part {
                    Part::Line(points) | Part::Shape(points) => points.to_vec(),
                    Part::Ring(x, y, r, _) | Part::Dot(x, y, r) => vec![(x - r, y - r), (x + r, y + r)],
                    Part::Arc(from, to, _) => vec![*from, *to],
                    Part::Curve(from, a, b, to) => vec![*from, *a, *b, *to],
                };
                assert!(points.into_iter().all(inside), "{glyph:?}");
            }
        }
    }
}
