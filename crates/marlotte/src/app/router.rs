//! Where the window is: one of three contexts, and in each the row it was left on and the groups left open, so going
//! away and coming back finds a context as it was. The sidebar's width is the window's, shared by all three.

use std::collections::BTreeSet;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Context {
    AboveDeck,
    EngineRoom,
    DesignLab,
}

impl Context {
    const ALL: [Context; 3] = [Context::AboveDeck, Context::EngineRoom, Context::DesignLab];

    fn at(self) -> usize {
        Context::ALL.iter().position(|context| *context == self).expect("every context is listed")
    }

    pub fn name(self) -> &'static str {
        match self {
            Context::AboveDeck => "Above Deck",
            Context::EngineRoom => "Engine Room",
            Context::DesignLab => "Design Lab",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Place {
    /// A place in the workspace's sidebar, by id.
    AboveDeck(String),
    /// The Engine Room's landing. Its other items aren't in this build.
    EngineRoom,
    /// A catalogue entry, by id.
    DesignLab(String),
}

impl Place {
    pub fn context(&self) -> Context {
        match self {
            Place::AboveDeck(_) => Context::AboveDeck,
            Place::EngineRoom => Context::EngineRoom,
            Place::DesignLab(_) => Context::DesignLab,
        }
    }
}

/// What a context keeps while the window is elsewhere.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct NavState {
    /// The row chosen, by id.
    pub selected: Option<String>,
    /// The groups open, by name.
    pub expanded: BTreeSet<String>,
}

pub struct Router {
    context: Context,
    nav: [NavState; 3],
}

impl Router {
    /// On Above Deck's Voyages. The Design Lab opens first on `component`, in its family `family`, open.
    pub fn new(component: &str, family: &str) -> Self {
        let mut nav: [NavState; 3] = Default::default();
        nav[Context::AboveDeck.at()].selected = Some("voyages".into());
        nav[Context::DesignLab.at()] = NavState { selected: Some(component.into()), expanded: BTreeSet::from([family.to_owned()]) };
        Router { context: Context::AboveDeck, nav }
    }

    pub fn context(&self) -> Context {
        self.context
    }

    /// Where the window is now.
    pub fn place(&self) -> Place {
        let selected = self.nav(self.context).selected.clone().unwrap_or_default();
        match self.context {
            Context::AboveDeck => Place::AboveDeck(selected),
            Context::EngineRoom => Place::EngineRoom,
            Context::DesignLab => Place::DesignLab(selected),
        }
    }

    pub fn nav(&self, context: Context) -> &NavState {
        &self.nav[context.at()]
    }

    pub fn nav_mut(&mut self, context: Context) -> &mut NavState {
        &mut self.nav[context.at()]
    }

    /// Goes to `context`, where it was left.
    pub fn go(&mut self, context: Context) {
        self.context = context;
    }

    /// Goes to `place`, which its context keeps.
    pub fn open(&mut self, place: Place) {
        self.context = place.context();
        match place {
            Place::AboveDeck(id) | Place::DesignLab(id) => self.nav_mut(self.context).selected = Some(id),
            Place::EngineRoom => {}
        }
    }

    /// ⌥⌘↑: Above Deck, from either of the others.
    pub fn up(&mut self) {
        self.go(Context::AboveDeck);
    }

    /// ⌥⌘↓: the Engine Room, from Above Deck. Elsewhere it does nothing.
    pub fn down(&mut self) {
        if self.context == Context::AboveDeck {
            self.go(Context::EngineRoom);
        }
    }

    /// The Design Lab's back control: the Engine Room.
    pub fn back(&mut self) {
        if self.context == Context::DesignLab {
            self.go(Context::EngineRoom);
        }
    }

    /// Opens `group` in `context`, or closes it.
    pub fn set_expanded(&mut self, context: Context, group: &str, open: bool) {
        let expanded = &mut self.nav_mut(context).expanded;
        if open {
            expanded.insert(group.to_owned());
        } else {
            expanded.remove(group);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_context_keeps_its_place_while_the_window_is_elsewhere() {
        let mut router = Router::new("segmented-control", "Controls and inputs");
        assert_eq!(router.place(), Place::AboveDeck("voyages".into()));
        router.down();
        assert_eq!(router.place(), Place::EngineRoom);
        router.open(Place::DesignLab("keycap".into()));
        router.set_expanded(Context::DesignLab, "Crew identity and portraits", true);
        router.set_expanded(Context::DesignLab, "Controls and inputs", false);
        router.open(Place::AboveDeck("skiffs".into()));
        assert_eq!(router.context(), Context::AboveDeck);
        router.down();
        router.go(Context::DesignLab);
        assert_eq!(router.place(), Place::DesignLab("keycap".into()), "the Lab opens on what it was left on");
        assert_eq!(router.nav(Context::DesignLab).expanded, BTreeSet::from(["Crew identity and portraits".to_owned()]));
        router.up();
        assert_eq!(router.place(), Place::AboveDeck("skiffs".into()));
    }

    #[test]
    fn the_shortcuts_go_where_the_map_says() {
        let mut router = Router::new("segmented-control", "Controls and inputs");
        router.up();
        assert_eq!(router.context(), Context::AboveDeck, "⌥⌘↑ on Above Deck stays");
        router.back();
        assert_eq!(router.context(), Context::AboveDeck, "only the Lab has a back control");
        router.down();
        router.down();
        assert_eq!(router.context(), Context::EngineRoom, "⌥⌘↓ goes no further than the Engine Room");
        router.go(Context::DesignLab);
        router.back();
        assert_eq!(router.context(), Context::EngineRoom);
        router.go(Context::DesignLab);
        router.up();
        assert_eq!(router.context(), Context::AboveDeck, "⌥⌘↑ from the Lab goes straight to Above Deck");
    }
}
