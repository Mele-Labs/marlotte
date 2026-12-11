//! The app's window: one shell for Above Deck, the Engine Room and the Design Lab. Above Deck draws as the workspace
//! always has. The other two draw their own bar, the same sidebar with their own list in it, and their page. Each keeps
//! where it was left, which the router holds, and going to one moves focus into it.

use std::cell::Cell;
use std::rc::Rc;

use gpui::{div, prelude::*, App, Context, Entity, FocusHandle, FontWeight, Role, Window};

use super::engine_room::{landing, EngineRoomNav};
use super::lab_nav::{Key, LabNav};
use super::router::{Context as Where, Router};
use super::{FindInLab, GoAboveDeck, GoEngineRoom, ToggleFullCanvas};
use crate::design_lab::catalogue::{find, CONTROLS};
use crate::design_lab::review::Review;
use crate::design_lab::DesignLab;
use crate::glyphs::{glyph, Glyph};
use crate::labels::{label_root, labelled, Labelled};
use crate::shared_states::{icon_button, keycap, ring, tab_root, with_tip, Look, Run};
use crate::theme::{self, registry::registry, ThemeSnapshot};
use crate::voyage_slice::composition::Workspace10b;
use crate::voyage_slice::lab::measure;
use crate::voyage_slice::shell::{search_button, search_field, Sidebar, ToggleSidebar};
use crate::voyage_slice::at_mark;

/// The entry the Design Lab first opens on.
const FIRST: &str = "segmented-control";

/// The Lab's sidebar and its review, made when the Lab is exposed.
pub struct Lab {
    pub nav: Entity<LabNav>,
    pub review: Entity<Review>,
    pub design_lab: Entity<DesignLab>,
}

pub struct AppWindow {
    pub router: Entity<Router>,
    pub above: Entity<Workspace10b>,
    pub engine: Entity<EngineRoomNav>,
    pub lab: Option<Lab>,
    foot: Entity<ContextLink>,
    /// The context last drawn, so going to another moves focus into it.
    shown: Where,
    width: Rc<Cell<f32>>,
    open_lab: FocusHandle,
    /// The window's own focus, where it starts, so the keyboard map answers before anything else has focus.
    root: FocusHandle,
}

impl AppWindow {
    /// The window on Above Deck. With `exposed`, the Engine Room and the Design Lab are reachable from the sidebar's foot.
    pub fn new(exposed: bool, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let router = cx.new(|_| Router::new(FIRST, CONTROLS));
        let width = window.viewport_size().width.into();
        let above = cx.new(|cx| Workspace10b::new(at_mark("rest"), width, cx));
        let engine = cx.new(EngineRoomNav::new);
        let go_lab = {
            let router = router.clone();
            Rc::new(move |_: &mut Window, cx: &mut App| router.update(cx, |router, cx| {
                router.go(Where::DesignLab);
                cx.notify();
            })) as Run
        };
        engine.update(cx, |engine, _| engine.open_lab = Some(go_lab));
        let lab = exposed.then(|| {
            let nav = cx.new(|cx| LabNav::new(router.clone(), cx));
            let back = router.clone();
            nav.update(cx, |nav, _| nav.on_back = Some(Rc::new(move |_, cx| back.update(cx, |router, cx| {
                router.back();
                cx.notify();
            }))));
            let design_lab = cx.new(|cx| {
                let mut lab = DesignLab::new(window, cx);
                if lab.pick.component != FIRST {
                    let state = find(FIRST, cx).expect("the first entry is listed").states[0];
                    lab.show(FIRST, state, window, cx);
                }
                lab
            });
            let review = cx.new(|cx| Review::new(design_lab.clone(), window, cx));
            cx.observe(&review, |_, _, cx| cx.notify()).detach();
            Lab { nav, review, design_lab }
        });
        let foot = cx.new(|cx| ContextLink::new(router.clone(), cx));
        cx.observe_in(&router, window, |this, _, window, cx| this.follow(window, cx)).detach();
        cx.observe(&above, |_, _, cx| cx.notify()).detach();
        let root = cx.focus_handle();
        window.focus(&root, cx);
        AppWindow {
            router,
            above,
            engine,
            lab,
            foot,
            shown: Where::AboveDeck,
            width: Rc::new(Cell::new(width)),
            open_lab: cx.focus_handle().tab_stop(true),
            root,
        }
    }

    /// Whether the Engine Room and the Design Lab are reachable.
    pub fn exposed(&self) -> bool {
        self.lab.is_some()
    }

    /// Brings the Lab's review to the entry the router holds, and moves focus into a context the window has just gone to.
    fn follow(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let (now, selected) = {
            let router = self.router.read(cx);
            (router.context(), router.nav(Where::DesignLab).selected.clone())
        };
        if let (Some(lab), Some(id)) = (&self.lab, selected) {
            let shows = lab.design_lab.read(cx).pick.component;
            if let Some(entry) = find(&id, cx).filter(|entry| entry.id != shows) {
                lab.design_lab.update(cx, |lab, cx| lab.show(entry.id, entry.states[0], window, cx));
            }
        }
        if now != self.shown {
            self.shown = now;
            if let Some(lab) = self.lab.as_ref().filter(|_| now != Where::DesignLab) {
                lab.review.update(cx, |review, cx| {
                    review.full_canvas = false;
                    cx.notify();
                });
            }
            self.focus_into(now, window, cx);
        }
        cx.notify();
    }

    /// Focus as a context opens: Above Deck's selected place, the Engine Room's Design Lab row, or the Lab's tree on
    /// the row it was left on.
    fn focus_into(&mut self, now: Where, window: &mut Window, cx: &mut Context<Self>) {
        match now {
            Where::AboveDeck => {
                let shell = self.above.read(cx).shell.clone();
                if let Some(row) = shell.read(cx).selected_row().cloned() {
                    window.focus(&row, cx);
                }
            }
            Where::EngineRoom => {
                let row = self.engine.read(cx).first_usable().clone();
                window.focus(&row, cx);
            }
            Where::DesignLab => {
                if let Some(lab) = &self.lab {
                    let selected = self.router.read(cx).nav(Where::DesignLab).selected.clone();
                    let key = selected.and_then(|id| find(&id, cx)).map(|entry| Key::Entry(entry.id));
                    let tree = lab.nav.update(cx, |nav, _| {
                        nav.cursor = key.or(nav.cursor);
                        nav.tree.clone()
                    });
                    window.focus(&tree, cx);
                }
            }
        }
    }

    fn go(&mut self, change: impl FnOnce(&mut Router), cx: &mut Context<Self>) {
        self.router.update(cx, |router, cx| {
            change(router);
            cx.notify();
        });
    }

    fn toggle_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let shell = self.above.read(cx).shell.clone();
        shell.update(cx, |shell, cx| shell.toggle(window, cx));
    }
}

/// The bar the Engine Room and the Lab draw: ☰, where the window is as crumbs, and search.
fn context_bar(crumbs: &[String], toggle: (&FocusHandle, bool, Run), width: f32, window: &Window, theme: &std::sync::Arc<ThemeSnapshot>) -> Labelled {
    let (focus, open, run) = toggle;
    let sidebar = icon_button("context-bar.sidebar", Glyph::Sidebar, focus, Look::Quiet, window, theme)
        .aria_expanded(open).aria_keyshortcuts("Command+Backslash")
        .on_click(move |_, window, cx| run(window, cx));
    let last = crumbs.len() - 1;
    let words = |at: usize, words: &str| {
        let ink = if at == 0 || at == last { "ink-primary" } else { "ink-secondary" };
        theme.text("body-md").apply(div()).min_w_0().truncate().text_color(theme.color(ink))
            .when(at == 0, |crumb| crumb.flex_none().font_weight(FontWeight::SEMIBOLD)).child(words.to_owned())
    };
    let slash = || theme.text("body-md").apply(div()).flex_none().text_color(theme.color("ink-muted")).child("/");
    let row = crumbs.iter().enumerate().fold(div().flex().items_center().gap(theme.space("2")).min_w_0(), |row, (at, crumb)| {
        row.when(at > 0, |row| row.child(slash())).child(words(at, crumb))
    });
    let path = crumbs.join(" / ");
    let group = with_tip(div().id("context-bar.crumbs").flex().min_w_0().overflow_hidden(), path.clone(), theme).child(row);
    let left = div().flex().items_center().gap(theme.space("4")).min_w_0().h(theme.layout("control_height_standard"))
        .child(labelled(sidebar, Role::Button, "Sidebar"))
        .child(labelled(group, Role::Group, path));
    let search = if width < registry().host.layout["sidebar_overlay_below"] { search_button(theme) } else { search_field(theme) };
    let bar = div().id("context-bar").debug_selector(|| "context-bar".into()).flex().flex_none().items_center().justify_between()
        .gap(theme.space("4")).w_full().px(theme.space("4")).py(theme.space("2")).bg(theme.color("window"))
        .border_b(theme.layout("hairline")).border_color(theme.color("divider"))
        .child(left).child(div().flex().flex_none().items_center().child(search));
    labelled(bar, Role::Banner, "Top bar")
}

impl Render for AppWindow {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let context = self.router.read(cx).context();
        let shell = self.above.read(cx).shell.clone();
        let width = self.width.get();
        let content = match (context, &self.lab) {
            (Where::EngineRoom, _) => Some(self.engine.clone().into()),
            (Where::DesignLab, Some(lab)) => Some(lab.nav.clone().into()),
            _ => None,
        };
        let foot = self.exposed().then(|| self.foot.clone().into());
        shell.update(cx, |shell, _| {
            shell.content = content;
            shell.foot = foot;
            shell.fit(width);
        });

        let root = tab_root(div().id("app-window")).track_focus(&self.root).size_full().relative().flex().flex_col().bg(theme.color("surface"))
            .font_family(theme.family("body"))
            .on_action(cx.listener(|this, _: &GoAboveDeck, _, cx| this.go(Router::up, cx)))
            .on_action(cx.listener(|this, _: &GoEngineRoom, _, cx| {
                if this.exposed() {
                    this.go(Router::down, cx);
                }
            }))
            .on_action(cx.listener(|this, _: &ToggleSidebar, window, cx| this.toggle_sidebar(window, cx)))
            .on_action(cx.listener(|this, _: &FindInLab, window, cx| {
                if let (Where::DesignLab, Some(lab)) = (this.router.read(cx).context(), &this.lab) {
                    let search = lab.nav.read(cx).search.clone();
                    lab.review.update(cx, |review, cx| {
                        review.full_canvas = false;
                        cx.notify();
                    });
                    window.focus(&search, cx);
                    cx.notify();
                }
            }))
            .on_action(cx.listener(|this, _: &ToggleFullCanvas, window, cx| {
                if let (Where::DesignLab, Some(lab)) = (this.router.read(cx).context(), &this.lab) {
                    lab.review.update(cx, |review, cx| review.toggle_full_canvas(window, cx));
                }
            }));

        if context == Where::AboveDeck {
            return label_root(root.child(self.above.clone()));
        }

        let page = match (context, &self.lab) {
            (Where::DesignLab, Some(lab)) => lab.review.clone().into_any_element(),
            _ => {
                let router = self.router.clone();
                let open: Run = Rc::new(move |_, cx| router.update(cx, |router, cx| {
                    router.go(Where::DesignLab);
                    cx.notify();
                }));
                landing(open, &self.open_lab, window, &theme).into_any_element()
            }
        };
        let full_canvas = context == Where::DesignLab && self.lab.as_ref().is_some_and(|lab| lab.review.read(cx).full_canvas);
        if full_canvas {
            return label_root(root.child(measure(&self.width, cx)).child(page));
        }

        let mut crumbs = vec!["Marlotte".to_owned(), "Engine Room".to_owned()];
        if let (Where::DesignLab, Some(lab)) = (context, &self.lab) {
            crumbs.push("Design Lab".into());
            crumbs.push(lab.design_lab.read(cx).entry().name.into());
        }
        let (open, overlay, toggle_focus) = {
            let shell = shell.read(cx);
            (shell.open, shell.mode == Sidebar::Overlay, self.above.read(cx).focus.toggle.clone())
        };
        let toggling = shell.clone();
        let toggle: Run = Rc::new(move |window, cx| toggling.update(cx, |shell, cx| shell.toggle(window, cx)));
        let bar = context_bar(&crumbs, (&toggle_focus, open, toggle), width, window, &theme);
        let content = div().id("app-window.content").tab_group().tab_index(1).tab_stop(false).flex_1().min_w_0().flex().child(page);
        let body = div().relative().flex().flex_1().min_h_0()
            .when(!overlay, |body| body.child(shell.clone()))
            .child(content)
            .when(overlay, |body| body.child(shell.clone()));
        label_root(root.child(measure(&self.width, cx)).child(bar).child(body))
    }
}

/// The sidebar's foot: the way to the other side of the window. Above Deck offers the Engine Room, ⌥⌘↓; the Engine
/// Room and the Lab offer Above Deck, ⌥⌘↑.
pub struct ContextLink {
    router: Entity<Router>,
    focus: FocusHandle,
}

impl ContextLink {
    fn new(router: Entity<Router>, cx: &mut Context<Self>) -> Self {
        cx.observe(&router, |_, _, cx| cx.notify()).detach();
        ContextLink { router, focus: cx.focus_handle().tab_stop(true) }
    }

    fn press(&mut self, cx: &mut Context<Self>) {
        self.router.update(cx, |router, cx| {
            match router.context() {
                Where::AboveDeck => router.down(),
                _ => router.up(),
            }
            cx.notify();
        });
    }
}

impl Render for ContextLink {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = theme::current(cx);
        let (words, shows, keys, shortcut) = match self.router.read(cx).context() {
            Where::AboveDeck => ("Engine Room", Glyph::Open, "⌥⌘↓", "Alt+Command+Down"),
            _ => ("Above Deck", Glyph::Up, "⌥⌘↑", "Alt+Command+Up"),
        };
        let keycaps = f32::from(window.viewport_size().width) >= registry().host.layout["keycaps_hidden_below"];
        let row = div().id("context-link").debug_selector(|| "context-link".into()).relative().flex().items_center()
            .gap(theme.space("2")).h(theme.layout("control_height_standard")).px(theme.space("3")).rounded(theme.length("radius-sm"))
            .track_focus(&self.focus).tab_stop(true).aria_keyshortcuts(shortcut)
            .hover(|style| style.bg(theme.color("hover"))).active(|style| style.bg(theme.color("pressed")))
            .on_click(cx.listener(|link, _, _, cx| link.press(cx)))
            .child(div().flex_none().w(theme.space("4")).flex().justify_center().child(glyph(shows, theme.color("ink-secondary"))))
            .child(theme.text("body-md").apply(div()).flex_1().min_w_0().truncate().text_color(theme.color("on-sidebar")).child(words))
            .when(keycaps, |row| row.child(keycap(keys, "ink-secondary", "divider", &theme)))
            .children(self.focus.is_focused(window).then(|| ring(&theme)));
        div().flex().flex_col().pt(theme.space("2")).border_t(theme.layout("hairline")).border_color(theme.color("divider"))
            .child(labelled(row, Role::Link, words))
    }
}
