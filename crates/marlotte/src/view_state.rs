//! What a person has made of a view, kept while something redraws it under them. A theme switch is the first such
//! change: it lays everything out again with new type and spacing, and the place the person was reading, what they
//! chose and where focus sat must come through it unmoved. Place switches, the Waterline and the return from Inspect
//! execution are later ones; each takes a [`ViewState`] before and gives it back after.
//!
//! A reading position is kept by the item at the top of the view and how far that item's top lay from the view's, not
//! by the scroll offset in points, which a new layout gives a different meaning.

use gpui::{point, Bounds, Pixels, ScrollHandle, Window};

/// The item at the top of a scrolled view, and where its top was drawn, from the view's top: negative where it is cut.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ScrollPlace {
    pub item: usize,
    pub at: Pixels,
}

impl ScrollPlace {
    /// The scroll's children as last laid out: the topmost one in view.
    pub fn of_children(scroll: &ScrollHandle) -> Option<Self> {
        (scroll.children_count() > 0).then(|| {
            let (item, at) = scroll.logical_scroll_top();
            ScrollPlace { item, at }
        })
    }

    /// The topmost of `drawn`, items' bounds as last painted inside `scroll`, that still shows in it.
    pub fn among(scroll: &ScrollHandle, drawn: &[Bounds<Pixels>]) -> Option<Self> {
        let top = scroll.bounds().top();
        let item = drawn.iter().position(|item| item.bottom() > top).or(drawn.len().checked_sub(1))?;
        Some(ScrollPlace { item, at: drawn[item].top() - top })
    }

    /// Scrolls so the item, its top drawn at `drawn_top` in the last layout, is drawn where it was.
    pub fn restore(&self, scroll: &ScrollHandle, drawn_top: Pixels) {
        let offset = scroll.offset();
        scroll.set_offset(point(offset.x, offset.y + scroll.bounds().top() + self.at - drawn_top));
    }

    /// Restores a place taken by [`ScrollPlace::of_children`] from the children as last laid out.
    pub fn restore_children(&self, scroll: &ScrollHandle) {
        if let Some(item) = scroll.bounds_for_item(self.item) {
            self.restore(scroll, item.top() + scroll.offset().y);
        }
    }
}

/// Carries a value across a theme switch. A switch is first seen in the render that reads a new generation, while the
/// last layout is still the old theme's: the value is taken then, and given back to the render after, which has the
/// new layout.
#[derive(Default)]
pub struct AcrossSwitch<T> {
    drawn: u64,
    kept: Option<T>,
}

impl<T> AcrossSwitch<T> {
    pub fn new() -> Self {
        AcrossSwitch { drawn: 0, kept: None }
    }

    /// Called at the top of each render with the theme's generation. Gives back what was taken at the last switch,
    /// once; on a switch, takes `capture` and asks for the frame that restores it.
    pub fn frame(&mut self, generation: u64, window: &mut Window, capture: impl FnOnce() -> T) -> Option<T> {
        let kept = self.kept.take();
        if generation != self.drawn {
            if self.drawn != 0 {
                self.kept = Some(capture());
                window.request_animation_frame();
            }
            self.drawn = generation;
        }
        kept
    }

    /// The generation last drawn.
    pub fn drawn(&self) -> u64 {
        self.drawn
    }
}
