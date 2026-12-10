//! Theme packs: a directory holding `pack.json` and the package-relative PNGs it names.
//!
//! Importing copies a pack into app-owned staging, validates it there, then publishes it with one rename as a
//! versioned installation. Built-in packs take the same path. Nothing in a pack runs: it binds registered roles to
//! values and registered crew states and illustration slots to raster art.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;
use std::fs;
use std::io::Cursor;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use gpui::{px, FontWeight, Hsla, Pixels, RenderImage, Rgba, SharedString};
use image::codecs::png::PngDecoder;
use image::{DynamicImage, Frame, ImageDecoder};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use super::registry::{registry, TokenType, VERSION};
use super::PackRef;

pub const FORMAT_MAJOR: u32 = 1;
/// The features this host honours. A pack that requires any other is refused.
pub const FEATURES: &[&str] = &["crew.animation"];
pub const FILE_BYTES: u64 = 4 << 20;
pub const PACK_BYTES: u64 = 32 << 20;
/// Design's approved `voyage.atmosphere` spec is 2400x800 (ledger `pack-side-limit-2400`). One bound for every side
/// keeps a decoded image within 2400 x 2400 x 4 bytes, 22 MiB.
pub const MAX_SIDE: u32 = 2400;
pub const MAX_FRAMES: usize = 24;
pub const MAX_ANIMATION_MS: u32 = 4000;
const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Appearance,
    Crew,
    Illustration,
}

#[derive(Deserialize)]
pub struct Format {
    pub major: u32,
    pub minor: u32,
}

/// Strict: a field v1 does not define (a type scale, line heights or motion among them) is refused, not ignored.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    pub format: Format,
    pub id: String,
    pub version: String,
    pub kind: Kind,
    /// What the picker shows.
    pub label: String,
    pub registry: Vec<u32>,
    #[serde(default)]
    pub required_features: Vec<String>,
    /// Appearance only: role to value, or `{ "ref": role }`.
    #[serde(default)]
    pub bindings: BTreeMap<String, Value>,
    /// Crew and illustration only: `role.state` or slot to a still or an animation.
    #[serde(default)]
    pub assets: BTreeMap<String, Value>,
    /// Crew only: how the pack's art sits in the host's frame, `contain` when absent. An asset's own `fit` overrides it.
    #[serde(default)]
    pub fit: Option<Fit>,
    /// Crew only: the character the pack draws for each registry role. The role's accessible name stays its own.
    #[serde(default)]
    pub characters: BTreeMap<String, Character>,
    /// Appearance only: the illustration pack its slots follow until the person picks another or none.
    #[serde(default)]
    pub default_illustration: Option<PackRef>,
    pub author: String,
    pub attribution: String,
    pub redistribution: String,
}

#[derive(Deserialize, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Character {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
}

#[derive(Deserialize)]
struct Media {
    path: String,
    media_type: String,
    width: u32,
    height: u32,
    sha256: String,
}

#[derive(Deserialize)]
struct Still {
    #[serde(flatten)]
    media: Media,
    fit: Option<Fit>,
    poster: Option<Media>,
    description: Option<String>,
}

#[derive(Deserialize)]
struct Animation {
    frames: Vec<Media>,
    frame_ms: u32,
    poster: Media,
    fit: Option<Fit>,
    description: Option<String>,
}

/// How art sits in the frame the host gives it. Both keep the art's aspect: nothing is stretched.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Fit {
    Contain,
    Cover,
}

/// Decoded art, shared by every component that shows it.
pub struct Art {
    pub width: u32,
    pub height: u32,
    pub fit: Fit,
    /// Illustration only: the accessible description of what the art shows.
    pub description: Option<SharedString>,
    /// The still, or an animation's poster: what Reduce Motion shows.
    pub still: Arc<RenderImage>,
    /// Empty for a still.
    pub frames: Vec<Arc<RenderImage>>,
    pub frame: Duration,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Token {
    Color(Hsla),
    Length(Pixels),
    Weight(FontWeight),
    /// Family names in the pack's order of preference.
    Family(Vec<SharedString>),
}

pub struct Pack {
    pub manifest: Manifest,
    /// Every registered appearance role, resolved; empty for other kinds.
    pub tokens: BTreeMap<String, Token>,
    pub art: BTreeMap<String, Art>,
}

/// Decoded images by the SHA-256 of their bytes, so art two packs share decodes once.
pub type Decoded = HashMap<String, Arc<RenderImage>>;

/// Why a pack was refused. Each names what to fix.
#[derive(Debug, Clone, PartialEq)]
pub enum Refusal {
    Unreadable(String),
    IncompatibleMajor(u32),
    UnsupportedRegistry(Vec<u32>),
    UnknownFeature(String),
    Unknown(String),
    WrongValue(String),
    MissingBinding(String),
    AliasCycle(Vec<String>),
    WrongKind { pack: String, expected: Kind },
    AbsolutePath(String),
    Traversal(String),
    Symlink(String),
    DuplicatePath(String),
    DigestMismatch(String),
    NotPng(String),
    Dimensions(String),
    TooLarge(String),
    Conflict(String),
    NotInstalled(String),
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreadable(why) => write!(f, "unreadable: {why}"),
            Self::IncompatibleMajor(major) => {
                write!(f, "format major {major} is not {FORMAT_MAJOR}; export the pack again for this Marlotte")
            }
            Self::UnsupportedRegistry(versions) => {
                write!(f, "supports registry versions {versions:?}, and this Marlotte reads version {VERSION}")
            }
            Self::UnknownFeature(name) => write!(f, "requires the feature {name:?}, which this Marlotte does not have"),
            Self::Unknown(name) => write!(f, "{name:?} is not a registered role, crew state or illustration slot"),
            Self::WrongValue(why) => write!(f, "{why}"),
            Self::MissingBinding(name) => write!(f, "the required role {name:?} has no binding"),
            Self::AliasCycle(chain) => write!(f, "aliases loop: {}", chain.join(" -> ")),
            Self::WrongKind { pack, expected } => write!(f, "{pack} is not {} pack", match expected { Kind::Appearance => "an appearance", Kind::Crew => "a crew", Kind::Illustration => "an illustration" }),
            Self::AbsolutePath(path) => write!(f, "{path:?} is absolute; name files relative to pack.json"),
            Self::Traversal(path) => write!(f, "{path:?} leaves the pack or is not a plain relative path"),
            Self::Symlink(path) => write!(f, "{path:?} is a symbolic link; copy the file into the pack"),
            Self::DuplicatePath(path) => write!(f, "{path:?} names the same file as another path differing only in case"),
            Self::DigestMismatch(path) => write!(f, "{path:?} does not match its sha256 in pack.json"),
            Self::NotPng(path) => write!(f, "{path:?} is not a PNG; packs take image/png only"),
            Self::Dimensions(path) => write!(f, "{path:?} decodes to a size other than pack.json declares"),
            Self::TooLarge(what) => write!(f, "over a limit: {what}"),
            Self::Conflict(pack) => write!(f, "{pack} is installed with different content; give the new one a new version"),
            Self::NotInstalled(pack) => write!(f, "{pack} is not installed"),
        }
    }
}

fn unreadable(error: impl fmt::Display) -> Refusal {
    Refusal::Unreadable(error.to_string())
}

/// Where imported packs live: `staging/` while one is checked, `installed/<id>/<version>/` after.
pub struct Store {
    root: PathBuf,
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn import(&self, source: &Path, decoded: &mut Decoded) -> Result<Pack, Refusal> {
        static STAGED: AtomicU64 = AtomicU64::new(0);
        let staging = self.root.join("staging")
            .join(format!("{}-{}", std::process::id(), STAGED.fetch_add(1, Ordering::Relaxed)));
        let _ = fs::remove_dir_all(&staging);
        fs::create_dir_all(staging.parent().expect("staging has a parent")).map_err(unreadable)?;
        let staged = copy_tree(source, &staging, Path::new(""), &mut 0, &mut HashSet::new())
            .and_then(|()| load_dir(&staging, decoded))
            .and_then(|pack| self.publish(&staging, pack, decoded));
        let _ = fs::remove_dir_all(&staging);
        staged
    }

    fn publish(&self, staging: &Path, pack: Pack, decoded: &mut Decoded) -> Result<Pack, Refusal> {
        let target = self.installed(&pack.manifest.id, &pack.manifest.version);
        if target.exists() {
            let same = fs::read(target.join("pack.json")).ok() == fs::read(staging.join("pack.json")).ok();
            return if same { self.load(&pack.manifest.id, &pack.manifest.version, decoded) } else {
                Err(Refusal::Conflict(format!("{}@{}", pack.manifest.id, pack.manifest.version)))
            };
        }
        fs::create_dir_all(target.parent().expect("an installation has a parent")).map_err(unreadable)?;
        fs::rename(staging, &target).map_err(unreadable)?;
        Ok(pack)
    }

    pub fn load(&self, id: &str, version: &str, decoded: &mut Decoded) -> Result<Pack, Refusal> {
        let dir = self.installed(id, version);
        if !plain_name(id) || !plain_name(version) || !dir.is_dir() {
            return Err(Refusal::NotInstalled(format!("{id}@{version}")));
        }
        load_dir(&dir, decoded)
    }

    fn installed(&self, id: &str, version: &str) -> PathBuf {
        self.root.join("installed").join(id).join(version)
    }
}

/// Copies a pack before anything reads it, refusing links, case-folded duplicates and oversized files.
fn copy_tree(from: &Path, to: &Path, relative: &Path, total: &mut u64, seen: &mut HashSet<String>) -> Result<(), Refusal> {
    fs::create_dir(to).map_err(unreadable)?;
    let mut entries = fs::read_dir(from).map_err(unreadable)?.collect::<Result<Vec<_>, _>>().map_err(unreadable)?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let name = relative.join(entry.file_name());
        let shown = name.display().to_string();
        let meta = fs::symlink_metadata(entry.path()).map_err(unreadable)?;
        if meta.is_symlink() {
            return Err(Refusal::Symlink(shown));
        }
        if !seen.insert(shown.to_lowercase()) {
            return Err(Refusal::DuplicatePath(shown));
        }
        if meta.is_dir() {
            copy_tree(&entry.path(), &to.join(entry.file_name()), &name, total, seen)?;
        } else if meta.is_file() {
            *total += meta.len();
            if meta.len() > FILE_BYTES {
                return Err(Refusal::TooLarge(format!("{shown} is {} bytes; a file may have {FILE_BYTES}", meta.len())));
            }
            if *total > PACK_BYTES {
                return Err(Refusal::TooLarge(format!("the pack passes {PACK_BYTES} bytes at {shown}")));
            }
            fs::copy(entry.path(), to.join(entry.file_name())).map_err(unreadable)?;
        } else {
            return Err(Refusal::Unreadable(format!("{shown} is not a file or directory")));
        }
    }
    Ok(())
}

fn plain_name(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

/// Reads and checks a pack in place, decoding its art.
pub fn load_dir(dir: &Path, decoded: &mut Decoded) -> Result<Pack, Refusal> {
    let manifest_path = dir.join("pack.json");
    if fs::symlink_metadata(&manifest_path).map_err(unreadable)?.is_symlink() {
        return Err(Refusal::Symlink("pack.json".into()));
    }
    let value: Value = serde_json::from_slice(&fs::read(&manifest_path).map_err(unreadable)?).map_err(unreadable)?;
    let major = value["format"]["major"].as_u64().ok_or_else(|| Refusal::Unreadable("pack.json has no format.major".into()))?;
    if major != u64::from(FORMAT_MAJOR) {
        return Err(Refusal::IncompatibleMajor(major as u32));
    }
    let manifest: Manifest = serde_json::from_value(value).map_err(unreadable)?;
    if !plain_name(&manifest.id) || !plain_name(&manifest.version) {
        return Err(Refusal::WrongValue(format!("pack id {:?} and version {:?} must be plain names", manifest.id, manifest.version)));
    }
    if !manifest.registry.contains(&VERSION) {
        return Err(Refusal::UnsupportedRegistry(manifest.registry));
    }
    if let Some(feature) = manifest.required_features.iter().find(|feature| !FEATURES.contains(&feature.as_str())) {
        return Err(Refusal::UnknownFeature(feature.clone()));
    }
    if manifest.kind != Kind::Crew {
        let crew_only = [("fit", manifest.fit.is_some()), ("characters", !manifest.characters.is_empty())];
        if let Some((field, _)) = crew_only.into_iter().find(|(_, set)| *set) {
            return Err(Refusal::Unknown(field.into()));
        }
    }
    if manifest.kind != Kind::Appearance && manifest.default_illustration.is_some() {
        return Err(Refusal::Unknown("default_illustration".into()));
    }
    for (role, character) in &manifest.characters {
        if !registry().crew.roles.contains_key(role) {
            return Err(Refusal::Unknown(role.clone()));
        }
        if character.name.trim().is_empty() {
            return Err(Refusal::WrongValue(format!("{role}: a character needs a name")));
        }
    }
    let (tokens, art) = match manifest.kind {
        Kind::Appearance => {
            if let Some(name) = manifest.assets.keys().next() {
                return Err(Refusal::Unknown(name.clone()));
            }
            (tokens(&manifest.bindings)?, BTreeMap::new())
        }
        Kind::Crew | Kind::Illustration => {
            if let Some(name) = manifest.bindings.keys().next() {
                return Err(Refusal::Unknown(name.clone()));
            }
            (BTreeMap::new(), arts(dir, &manifest, decoded)?)
        }
    };
    Ok(Pack { manifest, tokens, art })
}

fn tokens(bindings: &BTreeMap<String, Value>) -> Result<BTreeMap<String, Token>, Refusal> {
    let roles = &registry().appearance;
    if let Some(name) = bindings.keys().find(|name| !roles.contains_key(*name)) {
        return Err(Refusal::Unknown(name.clone()));
    }
    roles.iter().map(|(name, role)| Ok((name.clone(), resolve(name, role.kind, bindings, &mut Vec::new())?))).collect()
}

/// Follows `{ "ref": role }` aliases and registry fallbacks to a typed value.
fn resolve(name: &str, kind: TokenType, bindings: &BTreeMap<String, Value>, chain: &mut Vec<String>) -> Result<Token, Refusal> {
    let seen = chain.iter().any(|link| link == name);
    chain.push(name.to_owned());
    if seen {
        return Err(Refusal::AliasCycle(chain.clone()));
    }
    let role = registry().appearance.get(name).ok_or_else(|| Refusal::Unknown(name.to_owned()))?;
    if role.kind != kind {
        return Err(Refusal::WrongValue(format!("{} refers to {name}, which is a {:?}, not a {kind:?}", chain[0], role.kind)));
    }
    let Some(value) = bindings.get(name) else {
        return match &role.fallback {
            Some(fallback) if !role.required => resolve(fallback, kind, bindings, chain),
            _ => Err(Refusal::MissingBinding(name.to_owned())),
        };
    };
    if let Some(target) = value.get("ref") {
        let target = target.as_str().ok_or_else(|| Refusal::WrongValue(format!("{name}: ref must name a role")))?;
        return resolve(target, kind, bindings, chain);
    }
    let wrong = || Refusal::WrongValue(format!("{name}: {value} is not a {kind:?} value"));
    Ok(match kind {
        TokenType::Color => Token::Color(value.as_str().and_then(|hex| Rgba::try_from(hex).ok()).ok_or_else(wrong)?.into()),
        TokenType::Length => Token::Length(px(value.as_f64().filter(|n| *n >= 0.).ok_or_else(wrong)? as f32)),
        TokenType::Weight => Token::Weight(FontWeight(
            value.as_f64().filter(|n| (100. ..=900.).contains(n)).ok_or_else(wrong)? as f32,
        )),
        TokenType::Family => Token::Family(
            value.as_array().filter(|names| !names.is_empty()).ok_or_else(wrong)?.iter()
                .map(|name| name.as_str().filter(|name| !name.is_empty()).map(|name| name.to_owned().into()))
                .collect::<Option<_>>().ok_or_else(wrong)?,
        ),
    })
}

fn arts(dir: &Path, manifest: &Manifest, decoded: &mut Decoded) -> Result<BTreeMap<String, Art>, Refusal> {
    let known = |key: &str| match manifest.kind {
        Kind::Crew => registry().is_crew_key(key),
        _ => registry().illustration.contains_key(key),
    };
    let mut paths = HashMap::new();
    let mut art = BTreeMap::new();
    for (key, value) in &manifest.assets {
        if !known(key) {
            return Err(Refusal::Unknown(key.clone()));
        }
        let bad = |why: serde_json::Error| Refusal::WrongValue(format!("{key}: {why}"));
        let (media, poster, fit, description, frame_ms) = if value.get("frames").is_some() {
            let animation: Animation = serde_json::from_value(value.clone()).map_err(bad)?;
            let frames = animation.frames.len();
            if frames == 0 || frames > MAX_FRAMES {
                return Err(Refusal::TooLarge(format!("{key} has {frames} frames; an animation may have 1 to {MAX_FRAMES}")));
            }
            let duration = animation.frame_ms.saturating_mul(frames as u32);
            if animation.frame_ms == 0 || duration > MAX_ANIMATION_MS {
                return Err(Refusal::TooLarge(format!("{key} runs {duration} ms; an animation may run {MAX_ANIMATION_MS} ms")));
            }
            (animation.frames, animation.poster, animation.fit, animation.description, animation.frame_ms)
        } else {
            let still: Still = serde_json::from_value(value.clone()).map_err(bad)?;
            let poster = still.poster.unwrap_or(Media { ..still.media });
            (Vec::new(), poster, still.fit, still.description, 0)
        };
        let fit = match (fit, manifest.kind) {
            (Some(fit), _) => fit,
            (None, Kind::Crew) => manifest.fit.unwrap_or(Fit::Contain),
            (None, _) => return Err(Refusal::WrongValue(format!("{key}: missing field `fit`"))),
        };
        if manifest.kind == Kind::Illustration && description.as_deref().is_none_or(|words| words.trim().is_empty()) {
            return Err(Refusal::WrongValue(format!("{key}: an illustration needs an accessible description")));
        }
        for item in media.iter().chain([&poster]) {
            check_path(&item.path)?;
            if let Some(other) = paths.insert(item.path.to_lowercase(), item.path.clone()) {
                if other != item.path {
                    return Err(Refusal::DuplicatePath(item.path.clone()));
                }
            }
            if (item.width, item.height) != (poster.width, poster.height) {
                return Err(Refusal::Dimensions(item.path.clone()));
            }
        }
        art.insert(key.clone(), Art {
            width: poster.width,
            height: poster.height,
            fit,
            description: description.map(Into::into),
            still: image(dir, &poster, decoded)?,
            frames: media.iter().map(|frame| image(dir, frame, decoded)).collect::<Result<_, _>>()?,
            frame: Duration::from_millis(frame_ms.into()),
        });
    }
    Ok(art)
}

fn check_path(path: &str) -> Result<(), Refusal> {
    if path.starts_with('/') || path.starts_with('\\') || Path::new(path).is_absolute() {
        return Err(Refusal::AbsolutePath(path.into()));
    }
    let plain = !path.is_empty() && !path.contains('\\') && !path.contains(':')
        && path.split('/').all(|part| !part.is_empty() && part != "." && part != "..")
        && Path::new(path).components().all(|part| matches!(part, Component::Normal(_)));
    if plain { Ok(()) } else { Err(Refusal::Traversal(path.into())) }
}

fn image(dir: &Path, media: &Media, decoded: &mut Decoded) -> Result<Arc<RenderImage>, Refusal> {
    if media.media_type != "image/png" {
        return Err(Refusal::NotPng(media.path.clone()));
    }
    if media.width == 0 || media.height == 0 || media.width > MAX_SIDE || media.height > MAX_SIDE {
        return Err(Refusal::TooLarge(format!("{} is {}x{}; a side may be 1 to {MAX_SIDE} pixels", media.path, media.width, media.height)));
    }
    let path = dir.join(&media.path);
    let meta = fs::symlink_metadata(&path).map_err(|why| Refusal::Unreadable(format!("{}: {why}", media.path)))?;
    if meta.is_symlink() {
        return Err(Refusal::Symlink(media.path.clone()));
    }
    if meta.len() > FILE_BYTES {
        return Err(Refusal::TooLarge(format!("{} is {} bytes; a file may have {FILE_BYTES}", media.path, meta.len())));
    }
    let bytes = fs::read(&path).map_err(unreadable)?;
    let digest = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    if digest != media.sha256.to_ascii_lowercase() {
        return Err(Refusal::DigestMismatch(media.path.clone()));
    }
    let image = match decoded.get(&digest) {
        Some(image) => image.clone(),
        None => {
            if !bytes.starts_with(PNG) {
                return Err(Refusal::NotPng(media.path.clone()));
            }
            let decoder = PngDecoder::new(Cursor::new(&bytes)).map_err(|_| Refusal::NotPng(media.path.clone()))?;
            let (width, height) = decoder.dimensions();
            if width > MAX_SIDE || height > MAX_SIDE {
                return Err(Refusal::TooLarge(format!("{} decodes to {width}x{height}", media.path)));
            }
            let mut pixels = DynamicImage::from_decoder(decoder).map_err(|_| Refusal::NotPng(media.path.clone()))?.into_rgba8();
            // gpui paints BGRA.
            for pixel in pixels.as_chunks_mut::<4>().0 {
                pixel.swap(0, 2);
            }
            let image = Arc::new(RenderImage::new(vec![Frame::new(pixels)]));
            decoded.insert(digest, image.clone());
            image
        }
    };
    let size = image.size(0);
    if (size.width.0 as u32, size.height.0 as u32) != (media.width, media.height) {
        return Err(Refusal::Dimensions(media.path.clone()));
    }
    Ok(image)
}
