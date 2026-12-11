//! What a person has made of a view, kept while something redraws it under them. A theme switch is the first such
//! change: it lays everything out again with new type and spacing, and the place the person was reading, what they
//! chose and where focus sat must come through it unmoved. Place switches, the Waterline and the return from Inspect
//! execution are later ones; each takes a [`ViewState`] before and gives it back after.
//!
//! A reading position is kept by the item at the top of the view and how far that item's top lay from the view's, not
//! by the scroll offset in points, which a new layout gives a different meaning.

use gpui::{point, App, Bounds, FocusHandle, Pixels, ScrollHandle, Window};

use crate::voyage_slice::composition::Workspace10b;

/// What a person has made of the workspace window: the block chosen and the one inspected, by place, the plan step
/// chosen, where focus sits, the page's and the live output's reading positions and whether the output follows, the
/// column split, each block's height, and the sidebar's width and whether it is open. The approval's state is taken
/// to be compared but never given back, as Fleet owns it.
#[derive(Clone, Debug, PartialEq)]
pub struct ViewState {
    pub selected: Option<usize>,
    pub inspecting: Option<usize>,
    pub step: Option<String>,
    pub focused: Option<FocusHandle>,
    pub page: Option<ScrollPlace>,
    /// The line count the live output paused at, where the person scrolled it off the latest line.
    pub paused_at: Option<usize>,
    pub log: Option<ScrollPlace>,
    pub approval: &'static str,
    pub split: u8,
    /// Each block's height, in place order, and whether it takes its content's.
    pub heights: Vec<(f32, bool)>,
    pub sidebar: (f32, bool),
}

impl ViewState {
    pub fn capture(workspace: &Workspace10b, window: &Window, cx: &App) -> Self {
        let page = workspace.page.read(cx);
        let live = workspace.live.read(cx);
        let shell = workspace.shell.read(cx);
        let (paused_at, log) = live.follow.place();
        ViewState {
            selected: page.selected.and_then(|block| page.place(block)),
            inspecting: page.inspecting.as_ref().and_then(|block| page.place(block.entity_id())),
            step: live.step.clone(),
            focused: window.focused(cx),
            page: ScrollPlace::among(page.scroll(), &page.drawn()),
            paused_at,
            log,
            approval: live.slice.approval_state(),
            split: page.split,
            heights: page.blocks.iter().map(|block| {
                let block = block.read(cx);
                (block.height, block.fits)
            }).collect(),
            sidebar: (shell.width(), shell.open),
        }
    }

    /// Gives the workspace back what was taken, against its layout now.
    pub fn restore(&self, workspace: &Workspace10b, window: &mut Window, cx: &mut App) {
        workspace.page.update(cx, |page, cx| {
            let at = |place: Option<usize>| place.and_then(|place| page.blocks.get(place).cloned());
            page.selected = at(self.selected).map(|block| block.entity_id());
            page.inspecting = at(self.inspecting);
            page.split = self.split;
            for (block, &(height, fits)) in page.blocks.clone().iter().zip(&self.heights) {
                block.update(cx, |block, _| (block.height, block.fits) = (height, fits));
            }
            if let Some(place) = self.page {
                if let Some(drawn) = page.drawn().get(place.item) {
                    place.restore(page.scroll(), drawn.top());
                }
            }
            cx.notify();
        });
        workspace.live.update(cx, |live, cx| {
            live.step = self.step.clone();
            live.follow.hold(self.paused_at, self.log);
            cx.notify();
        });
        workspace.shell.update(cx, |shell, cx| {
            if shell.width() != self.sidebar.0 {
                shell.set_width(self.sidebar.0, cx);
            }
            shell.open = self.sidebar.1;
        });
        if let Some(focused) = &self.focused {
            window.focus(focused, cx);
        }
    }
}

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
pub struct AcrossSwitch<T> {
    drawn: u64,
    kept: Option<T>,
}

impl<T> Default for AcrossSwitch<T> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T> AcrossSwitch<T> {
    pub fn new() -> Self {
        AcrossSwitch { drawn: 0, kept: None }
    }

    /// Called at the top of each render with the theme's generation. Gives back what was taken at the last switch,
    /// once; on a switch, takes `capture` and asks for the frame that restores it.
    pub fn frame(&mut self, generation: u64, window: &mut Window, capture: impl FnOnce(&Window) -> T) -> Option<T> {
        let kept = self.kept.take();
        if generation != self.drawn {
            if self.drawn != 0 {
                self.kept = Some(capture(window));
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
