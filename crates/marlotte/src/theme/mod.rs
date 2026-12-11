//! The runtime theme: one immutable, numbered snapshot resolved from the selected appearance, crew and illustration
//! packs. Views read [`current`] once per frame. [`select`] builds and checks a whole candidate before publishing it,
//! so a refused selection leaves the previous snapshot drawn and the saved preference untouched. A view drawn under a
//! [`Scope`] of its own, as the Design Lab's specimens are, reads the scope's snapshot instead, which [`preview`]
//! resolves without saving or publishing anything.

pub mod pack;
pub mod registry;

use std::borrow::Cow;
use std::collections::{BTreeMap, HashSet};
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use gpui::{px, App, BorrowAppContext, Context, Entity, FontWeight, Global, Hsla, Pixels, SharedString, Styled, TextSystem, Window};
use serde::{Deserialize, Serialize};

use pack::{Art, Decoded, Kind, Pack, Refusal, Store, Token};
use registry::registry;

/// Packs that ship with Marlotte. They install through the same importer as any other.
pub const BUILT_IN: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/design/packs");
pub const MIDNIGHT: &str = "midnight";
pub const FIELDNOTES: &str = "fieldnotes";
/// The version both built-in appearance packs ship at. Bump it whenever their bindings change: the store keeps each
/// version it has installed, and the same version with new content is refused as a Conflict.
pub const BUILT_IN_VERSION: &str = "1.3.0";
/// Illustration packs that ship with Marlotte, and the version they ship at.
pub const BUILT_IN_ILLUSTRATIONS: &[&str] = &["voyage-midnight", "voyage-fieldnotes"];
pub const BUILT_IN_ILLUSTRATION_VERSION: &str = "1.0.0";
/// Crew packs that ship with Marlotte, and the version they ship at. The person picks one; none is the default.
pub const BUILT_IN_CREWS: &[&str] = &["expedition-crew"];
pub const BUILT_IN_CREW_VERSION: &str = "1.0.0";
const PREFERENCE: &str = "appearance.json";
/// The face drawn when none of a pack's families is available.
const SYSTEM_UI: &str = ".SystemUIFont";
/// Faces macOS ships but hides from lookup by name: the name packs use, the file to register, the family it adds.
const SYSTEM_FACES: &[(&str, Option<&str>, &str)] = &[
    ("SF Pro", None, SYSTEM_UI),
    ("sans-serif", None, SYSTEM_UI),
    ("New York", Some("/System/Library/Fonts/NewYork.ttf"), ".New York"),
    ("SF Mono", Some("/System/Library/Fonts/SFNSMono.ttf"), ".SF NS Mono"),
    ("serif", None, "Times New Roman"),
    ("monospace", None, "Menlo"),
];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PackRef {
    pub id: String,
    pub version: String,
}

impl PackRef {
    pub fn new(id: &str, version: &str) -> Self {
        Self { id: id.into(), version: version.into() }
    }
}

impl fmt::Display for PackRef {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}@{}", self.id, self.version)
    }
}

/// One pack per family, any of which may be left to the next source.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Picks {
    pub appearance: Option<PackRef>,
    pub crew: Option<PackRef>,
    #[serde(default)]
    pub illustration: IllustrationPick,
}

impl Picks {
    fn get(&self, kind: Kind) -> Option<&PackRef> {
        match kind {
            Kind::Appearance => self.appearance.as_ref(),
            Kind::Crew => self.crew.as_ref(),
            Kind::Illustration => match &self.illustration {
                IllustrationPick::Pack(pack) => Some(pack),
                IllustrationPick::Follow | IllustrationPick::Off => None,
            },
        }
    }
}

/// What fills the illustration slots: the pack the appearance names, a pack of its own whatever the appearance, or
/// nothing. Saved as `null`, `{ "id", "version" }` or `"none"`, so a selection saved as an optional pack still reads,
/// its `null` as following.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(from = "SavedPick", into = "SavedPick")]
pub enum IllustrationPick {
    /// The appearance's `default_illustration`; switching appearance swaps the art.
    #[default]
    Follow,
    Pack(PackRef),
    /// Every illustration slot collapses.
    Off,
}

#[derive(Serialize, Deserialize)]
#[serde(untagged)]
enum SavedPick {
    Pack(PackRef),
    Off(Off),
    Follow(()),
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Off {
    None,
}

impl From<SavedPick> for IllustrationPick {
    fn from(saved: SavedPick) -> Self {
        match saved {
            SavedPick::Pack(pack) => Self::Pack(pack),
            SavedPick::Off(Off::None) => Self::Off,
            SavedPick::Follow(()) => Self::Follow,
        }
    }
}

impl From<IllustrationPick> for SavedPick {
    fn from(pick: IllustrationPick) -> Self {
        match pick {
            IllustrationPick::Pack(pack) => Self::Pack(pack),
            IllustrationPick::Off => Self::Off(Off::None),
            IllustrationPick::Follow => Self::Follow(()),
        }
    }
}

/// The saved appearance preference: pack IDs and versions, never pack content or workspace data.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Selection {
    /// A preset pins one version of each family it names.
    #[serde(default)]
    pub preset: Picks,
    /// The person's own choices, which win over the preset per family.
    #[serde(default)]
    pub explicit: Picks,
    /// Off draws every crew member as the role monogram without consulting any art.
    pub character_art: bool,
}

impl Default for Selection {
    fn default() -> Self {
        Self { preset: Picks::default(), explicit: Picks::default(), character_art: true }
    }
}

/// Why a selection was not published.
#[derive(Debug, Clone, PartialEq)]
pub struct Report {
    pub pack: String,
    pub refusal: Refusal,
}

impl fmt::Display for Report {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}; the previous appearance stays", self.pack, self.refusal)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextStyle {
    pub family: SharedString,
    pub size: Pixels,
    pub weight: FontWeight,
    pub line_height: Pixels,
}

impl TextStyle {
    pub fn apply<E: Styled>(&self, element: E) -> E {
        element.font_family(self.family.clone()).text_size(self.size).font_weight(self.weight).line_height(self.line_height)
    }
}

/// Which step of the crew chain supplied the art.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CrewStep {
    Requested,
    Neutral,
    BuiltIn,
    Monogram,
}

pub struct CrewLook<'a> {
    /// `None` at the monogram step.
    pub art: Option<&'a Art>,
    pub step: CrewStep,
    pub name: &'static str,
    pub monogram: &'static str,
}

#[derive(Clone)]
pub struct ThemeSnapshot {
    pub generation: u64,
    pub selection: Selection,
    pub appearance: Arc<Pack>,
    pub crew: Option<Arc<Pack>>,
    builtin_crew: Option<Arc<Pack>>,
    pub illustration: Option<Arc<Pack>>,
    families: BTreeMap<String, SharedString>,
    /// Reduce Motion as a scope sets it; `None` follows the app's.
    reduce_motion: Option<bool>,
}

impl ThemeSnapshot {
    /// Whether to draw stills in place of motion: the scope's setting, or else the app's.
    pub fn reduce_motion(&self, cx: &App) -> bool {
        self.reduce_motion.unwrap_or_else(|| cx.reduce_motion())
    }

    /// This snapshot with Reduce Motion set for its scope, whatever the app's.
    pub fn with_reduce_motion(self, on: bool) -> Self {
        ThemeSnapshot { reduce_motion: Some(on), ..self }
    }

    pub fn color(&self, role: &str) -> Hsla {
        match self.appearance.tokens.get(role) {
            Some(Token::Color(color)) => *color,
            _ => panic!("{role} is not a registered colour role"),
        }
    }

    /// A registered colour role, or `None` for a name a component spec got wrong.
    pub fn try_color(&self, role: &str) -> Option<Hsla> {
        match self.appearance.tokens.get(role) {
            Some(Token::Color(color)) => Some(*color),
            _ => None,
        }
    }

    pub fn length(&self, role: &str) -> Pixels {
        match self.appearance.tokens.get(role) {
            Some(Token::Length(length)) => *length,
            _ => panic!("{role} is not a registered length role"),
        }
    }

    pub fn weight(&self, role: &str) -> FontWeight {
        match self.appearance.tokens.get(role) {
            Some(Token::Weight(weight)) => *weight,
            _ => panic!("{role} is not a registered weight role"),
        }
    }

    /// The face the pack's `family.<slot>` resolved to on this Mac.
    pub fn family(&self, slot: &str) -> SharedString {
        self.families[slot].clone()
    }

    /// A step of the host's type scale in this pack's face.
    pub fn text(&self, step: &str) -> TextStyle {
        let step = &registry().text[step];
        TextStyle {
            family: self.family(&step.family),
            size: px(step.size),
            weight: FontWeight(step.weight),
            line_height: px(step.line_height),
        }
    }

    pub fn space(&self, step: &str) -> Pixels {
        px(registry().host.spacing[step])
    }

    pub fn focus_width(&self) -> Pixels {
        px(registry().host.accessibility.focus_ring_width)
    }

    pub fn focus_offset(&self) -> Pixels {
        px(registry().host.accessibility.focus_ring_offset)
    }

    /// A host layout constant: `hairline`, `drag_gutter`, `inspector_width` and the like.
    pub fn layout(&self, name: &str) -> Pixels {
        px(registry().host.layout[name])
    }

    /// Crew art for `role` in `state`: the selected pack's art for that state, its neutral pose, the built-in role
    /// art, then the role monogram. With character art off, the monogram straight away.
    pub fn crew(&self, role: &str, state: &str) -> CrewLook<'_> {
        let known = &registry().crew.roles[role];
        let look = |art, step| CrewLook { art, step, name: &known.name, monogram: &known.monogram };
        if !self.selection.character_art {
            return look(None, CrewStep::Monogram);
        }
        if let Some(art) = find(&self.crew, role, state) {
            return look(Some(art), CrewStep::Requested);
        }
        if let Some(art) = find(&self.crew, role, "neutral") {
            return look(Some(art), CrewStep::Neutral);
        }
        match find(&self.builtin_crew, role, "neutral") {
            Some(art) => look(Some(art), CrewStep::BuiltIn),
            None => look(None, CrewStep::Monogram),
        }
    }

    /// Art for an illustration slot; `None` collapses the slot.
    pub fn illustration(&self, slot: &str) -> Option<&Art> {
        self.illustration.as_ref()?.art.get(slot)
    }
}

fn find<'a>(pack: &'a Option<Arc<Pack>>, role: &str, state: &str) -> Option<&'a Art> {
    pack.as_ref()?.art.get(&format!("{role}.{state}"))
}

/// The app's theme state: the published snapshot, where the preference is saved, and the resolver.
pub struct Theme {
    current: Arc<ThemeSnapshot>,
    preference: PathBuf,
    resolver: Resolver,
}

struct Resolver {
    store: Store,
    decoded: Decoded,
    /// The built-in pack for each family, the last source tried. No crew art is built in: a shipped crew pack is only
    /// drawn once picked.
    builtin: Picks,
    fonts: HashSet<&'static str>,
}

impl Global for Theme {}

/// Installs the built-in packs under `app_dir`, restores the saved selection there, and publishes generation 1. A
/// saved selection that no longer resolves gives way to the built-ins, and the report says why.
pub fn init(app_dir: &Path, cx: &mut App) -> Result<Option<Report>, Report> {
    let store = Store::new(app_dir.join("packs"));
    let mut decoded = Decoded::new();
    for id in [MIDNIGHT, FIELDNOTES] {
        store.import(&Path::new(BUILT_IN).join(id), &mut decoded).map_err(|refusal| Report { pack: id.into(), refusal })?;
    }
    // Illustration and crew art are optional decoration: a built-in that will not install leaves its slots collapsed
    // and its roles on the monogram.
    for id in BUILT_IN_ILLUSTRATIONS.iter().chain(BUILT_IN_CREWS) {
        let _ = store.import(&Path::new(BUILT_IN).join(id), &mut decoded);
    }
    let preference = app_dir.join(PREFERENCE);
    let saved = fs::read(&preference).ok().and_then(|bytes| serde_json::from_slice::<Selection>(&bytes).ok());
    let mut resolver = Resolver {
        store,
        decoded,
        builtin: Picks { appearance: Some(PackRef::new(MIDNIGHT, BUILT_IN_VERSION)), crew: None, illustration: IllustrationPick::Follow },
        fonts: HashSet::new(),
    };
    let text = cx.text_system().clone();
    let (snapshot, report) = match resolver.build(saved.unwrap_or_default(), 1, &text) {
        Ok(snapshot) => (snapshot, None),
        Err(report) => (resolver.build(Selection::default(), 1, &text)?, Some(report)),
    };
    cx.set_global(Theme { current: Arc::new(snapshot), preference, resolver });
    gpui_base::apply_system_reduce_motion(cx);
    Ok(report)
}

/// Reads macOS Reduce Motion again each time `window` becomes active: macOS posts no change notification gpui-base
/// can hear, so a change made while the app runs lands when the person comes back to it. A toolbar toggle wins
/// until the app quits, since gpui-base leaves alone a flag it did not write last.
pub fn follow_reduce_motion<V: 'static>(window: &mut Window, cx: &mut Context<V>) {
    cx.observe_window_activation(window, |_, window, cx| {
        if window.is_window_active() {
            gpui_base::apply_system_reduce_motion(cx);
        }
    }).detach();
}

/// The snapshot to draw this frame with. Take it once at the top of `render`.
pub fn current(cx: &App) -> Arc<ThemeSnapshot> {
    cx.global::<Theme>().current.clone()
}

/// What a view draws under: the app's snapshot, or a local one of its own, such as the Design Lab's preview, which
/// changes without touching the app's.
#[derive(Clone, Default)]
pub enum Scope {
    #[default]
    App,
    Local(Entity<Arc<ThemeSnapshot>>),
}

impl Scope {
    /// The snapshot to draw this frame with. Take it once at the top of `render`.
    pub fn theme(&self, cx: &App) -> Arc<ThemeSnapshot> {
        match self {
            Scope::App => current(cx),
            Scope::Local(snapshot) => snapshot.read(cx).clone(),
        }
    }
}

/// Resolves `selection` in full into a snapshot numbered `generation`, for a scope of its own. Nothing is saved or
/// published: the app's snapshot and its saved preference stay as they are.
pub fn preview(selection: Selection, generation: u64, cx: &mut App) -> Result<ThemeSnapshot, Report> {
    let text = cx.text_system().clone();
    cx.update_global::<Theme, _>(|theme, _| theme.resolver.build(selection, generation, &text))
}

/// Copies a pack into the store and checks it. The selection does not change.
pub fn import(source: &Path, cx: &mut App) -> Result<PackRef, Report> {
    let resolver = &mut cx.global_mut::<Theme>().resolver;
    let pack = resolver.store.import(source, &mut resolver.decoded)
        .map_err(|refusal| Report { pack: source.display().to_string(), refusal })?;
    Ok(PackRef::new(&pack.manifest.id, &pack.manifest.version))
}

/// Resolves `selection` in full, saves it and publishes it as the next generation, redrawing every window. On any
/// refusal nothing changes.
pub fn select(selection: Selection, cx: &mut App) -> Result<u64, Report> {
    let text = cx.text_system().clone();
    let generation = cx.update_global::<Theme, _>(|theme, _| {
        let snapshot = theme.resolver.build(selection, theme.current.generation + 1, &text)?;
        let saved = serde_json::to_vec_pretty(&snapshot.selection).expect("a selection serializes");
        let staged = theme.preference.with_extension("json.new");
        fs::write(&staged, saved).and_then(|()| fs::rename(&staged, &theme.preference))
            .map_err(|why| Report { pack: PREFERENCE.into(), refusal: Refusal::Unreadable(why.to_string()) })?;
        theme.current = Arc::new(snapshot);
        // Drop decoded art nothing draws any more.
        theme.resolver.decoded.retain(|_, image| Arc::strong_count(image) > 1);
        Ok(theme.current.generation)
    })?;
    cx.refresh_windows();
    Ok(generation)
}

/// Makes `pack` the built-in crew art, the chain's third step. Nothing ships as that step; tests use a test pattern.
#[cfg(test)]
pub(crate) fn set_builtin_crew(pack: Option<PackRef>, cx: &mut App) {
    cx.global_mut::<Theme>().resolver.builtin.crew = pack;
}

impl Resolver {
    fn build(&mut self, selection: Selection, generation: u64, text: &TextSystem) -> Result<ThemeSnapshot, Report> {
        let appearance = self.pick(&selection, Kind::Appearance)?.expect("an appearance is built in");
        let crew = self.pick(&selection, Kind::Crew)?;
        let builtin_crew = self.load(self.builtin.crew.clone(), Kind::Crew)?;
        let illustration = self.illustration(&selection, &appearance)?;
        let families = ["display", "body", "mono"].into_iter().map(|slot| {
            let Some(Token::Family(names)) = appearance.tokens.get(&format!("family.{slot}")) else {
                unreachable!("family roles are required")
            };
            (slot.to_owned(), self.face(names, text))
        }).collect();
        Ok(ThemeSnapshot { generation, selection, appearance, crew, builtin_crew, illustration, families, reduce_motion: None })
    }

    /// Explicit choice, then the preset, then the built-in pack.
    fn pick(&mut self, selection: &Selection, kind: Kind) -> Result<Option<Arc<Pack>>, Report> {
        let chosen = selection.explicit.get(kind).or(selection.preset.get(kind)).or(self.builtin.get(kind)).cloned();
        self.load(chosen, kind)
    }

    /// The first pick that does not follow, explicit then preset. Following fills the slots from the appearance's own
    /// pack, and one that is missing or will not load collapses them: illustration is optional decoration.
    fn illustration(&mut self, selection: &Selection, appearance: &Pack) -> Result<Option<Arc<Pack>>, Report> {
        let chosen = [&selection.explicit.illustration, &selection.preset.illustration].into_iter()
            .find(|pick| **pick != IllustrationPick::Follow);
        match chosen {
            Some(IllustrationPick::Pack(pack)) => self.load(Some(pack.clone()), Kind::Illustration),
            Some(_) => Ok(None),
            None => Ok(self.load(appearance.manifest.default_illustration.clone(), Kind::Illustration).ok().flatten()),
        }
    }

    fn load(&mut self, pack: Option<PackRef>, kind: Kind) -> Result<Option<Arc<Pack>>, Report> {
        let Some(pack) = pack else { return Ok(None) };
        let report = |refusal| Report { pack: pack.to_string(), refusal };
        let loaded = self.store.load(&pack.id, &pack.version, &mut self.decoded).map_err(report)?;
        if loaded.manifest.kind != kind {
            return Err(report(Refusal::WrongKind { pack: pack.to_string(), expected: kind }));
        }
        Ok(Some(Arc::new(loaded)))
    }

    /// The first of a pack's families this Mac can draw. System faces register once per session.
    fn face(&mut self, names: &[SharedString], text: &TextSystem) -> SharedString {
        for name in names {
            let (file, family) = SYSTEM_FACES.iter().find(|(known, ..)| *known == name.as_ref())
                .map_or((None, name.as_ref()), |(_, file, family)| (*file, *family));
            if family == SYSTEM_UI {
                return SYSTEM_UI.into();
            }
            if let Some(file) = file.filter(|file| !self.fonts.contains(file)) {
                if fs::read(file).ok().is_some_and(|bytes| text.add_fonts(vec![Cow::Owned(bytes)]).is_ok()) {
                    self.fonts.insert(file);
                }
            }
            if text.all_font_names().iter().any(|installed| installed == family) {
                return SharedString::from(family.to_owned());
            }
        }
        SYSTEM_UI.into()
    }
}

#[cfg(test)]
pub(crate) mod tests;
