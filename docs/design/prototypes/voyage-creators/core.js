/* Voyage art config, version 1. No dependencies. Loads as a plain script (file://) and through require().
 *
 * A config is a recipe. Every trait resolves on its own, in this order:
 *   1. `set[key]`   a value chosen by hand, or pinned by a lock
 *   2. a draw from hash(seed, part, trait, part roll, trait roll)
 * No draw reads another trait, so rerolling one can never move another. Artwork is a pure function of the
 * resolved traits. The option tables below are frozen for version 1: changing their order, weight or members changes
 * what existing seeds draw, so it needs a new version.
 */
(function (root) {
  'use strict'
  const FORMAT = 'marlotte.voyage-art'
  const VERSION = 1
  const CREW = 4
  const MAX_ROLL = 9999

  // [value, label, weight = 1]
  const SCHEMA = {
    look: {
      label: 'Shared look',
      traits: {
        palette: ['Palette', [['seaglass', 'Sea glass'], ['lantern', 'Lantern dusk'], ['heather', 'Heather'], ['ember', 'Ember'], ['frost', 'Frost'], ['saltmarsh', 'Salt marsh']]],
        emblem: ['Emblem', [['star', 'Star'], ['crescent', 'Crescent'], ['wave', 'Wave'], ['fern', 'Fern'], ['gull', 'Gull'], ['sun', 'Sun'], ['key', 'Key']]],
      },
    },
    scene: {
      label: 'Illustration',
      traits: {
        place: ['Place', [['headland', 'Headland'], ['fjord', 'Fjord'], ['islands', 'Islands'], ['marsh', 'Marsh'], ['ice', 'Ice field'], ['harbour', 'Harbour'], ['arches', 'Sea arches']]],
        landmark: ['Landmark', [['lighthouse', 'Lighthouse', 2], ['windmill', 'Windmill', 2], ['beacon', 'Signal beacon', 2], ['cabin', 'Cabin', 2], ['stones', 'Standing stones', 2], ['pine', 'Lone pine', 2], ['none', 'None', 1]]],
        sky: ['Sky', [['clear', 'Clear'], ['banks', 'Cloud banks'], ['streaks', 'Long streaks'], ['rays', 'Light rays'], ['flock', 'Birds'], ['rain', 'Distant rain']]],
        light: ['Light', [['low', 'Low'], ['high', 'High'], ['half', 'Half set'], ['veiled', 'Veiled']]],
        foreground: ['Foreground', [['rocks', 'Rocks'], ['grass', 'Grasses'], ['pines', 'Pines'], ['reeds', 'Reeds'], ['open', 'Open water']]],
        side: ['Land side', [['right', 'Right'], ['left', 'Left']]],
        arrangement: ['Arrangement', 999],
      },
    },
    ship: {
      label: 'Ship artwork',
      traits: {
        hull: ['Hull', [['cutter', 'Cutter'], ['longship', 'Longship'], ['junk', 'High stern'], ['tug', 'Tug'], ['barge', 'Barge'], ['outrigger', 'Outrigger']]],
        rig: ['Rig', [['sloop', 'Sloop'], ['ketch', 'Gaff ketch'], ['battened', 'Battened'], ['lateen', 'Lateen'], ['square', 'Square'], ['crabclaw', 'Crab claw'], ['steam', 'Funnel and mizzen']]],
        house: ['Deck house', [['none', 'None'], ['cabin', 'Low cabin', 2], ['wheelhouse', 'Wheelhouse', 2], ['glasshouse', 'Glasshouse', 2], ['canopy', 'Canopy', 2]]],
        cargo: ['On deck', [['none', 'Clear deck'], ['crates', 'Crates'], ['tree', 'Potted tree'], ['spyglass', 'Spyglass'], ['lantern', 'Stern lantern'], ['barrels', 'Barrels']]],
        paint: ['Hull paint', [['ink', 'Ink'], ['oxblood', 'Oxblood'], ['pine', 'Pine'], ['timber', 'Timber'], ['chalk', 'Chalk'], ['plum', 'Plum'], ['ochre', 'Ochre']]],
        canvas: ['Sail cloth', [['cream', 'Cream', 2], ['rust', 'Rust'], ['ochre', 'Ochre'], ['sage', 'Sage'], ['slate', 'Slate'], ['rose', 'Rose']]],
        pattern: ['Sail pattern', [['plain', 'Plain'], ['stripes', 'Stripes'], ['band', 'Wide band'], ['emblem', 'Emblem', 2], ['patched', 'Patched']]],
      },
    },
    crew: {
      label: 'Character',
      traits: {
        species: ['Animal', [['cat', 'Cat'], ['redpanda', 'Red panda'], ['deer', 'Deer'], ['hedgehog', 'Hedgehog'], ['frog', 'Frog'], ['walrus', 'Walrus'], ['puffin', 'Puffin'], ['mouse', 'Mouse'], ['ram', 'Ram']]],
        coat: ['Coat', [['pale', 'Pale'], ['warm', 'Warm'], ['deep', 'Deep'], ['cool', 'Cool']]],
        marking: ['Marking', [['plain', 'Plain'], ['blaze', 'Blaze'], ['freckles', 'Freckles'], ['patch', 'Eye patch']]],
        expression: ['Expression', [['calm', 'Calm'], ['bright', 'Bright'], ['wry', 'Wry'], ['focused', 'Focused']]],
        headwear: ['Headwear', [['none', 'None', 2], ['peaked', 'Peaked cap', 2], ['watchcap', 'Watch cap', 2], ['souwester', "Sou'wester", 2], ['goggles', 'Goggles', 2], ['headscarf', 'Headscarf', 2], ['straw', 'Straw hat', 2]]],
        eyewear: ['Eyewear', [['none', 'None', 5], ['round', 'Round glasses', 2], ['square', 'Square glasses', 1]]],
        neckwear: ['Neckwear', [['scarf', 'Scarf'], ['rollneck', 'Roll neck'], ['oilskin', 'Oilskin'], ['cape', 'Cape'], ['kerchief', 'Kerchief']]],
        colour: ['Clothing colour', [['blue', 'Blue'], ['violet', 'Violet'], ['mint', 'Mint'], ['amber', 'Amber'], ['coral', 'Coral'], ['sand', 'Sand'], ['teal', 'Teal'], ['berry', 'Berry']]],
        facing: ['Facing', [['right', 'Right'], ['left', 'Left']]],
      },
    },
  }

  /* Worlds. SCHEMA above is Nautical. Another world replaces some of its tables, option for option: the same number of
   * options with the same weights, so each option has a counterpart at the same position in every world. A seed therefore
   * draws the same crew everywhere, and changing world and back returns exactly the same set. Frozen like SCHEMA. */
  const WORLDS = {
    nautical: { label: 'Nautical', ship: 'Ship artwork', traits: {} },
    space: {
      label: 'Space', ship: 'Spacecraft artwork',
      traits: {
        'look.palette': ['Palette', [['nebula', 'Nebula'], ['reddust', 'Red dust'], ['starlight', 'Starlight'], ['eclipse', 'Eclipse'], ['icemoon', 'Ice moon'], ['aurora', 'Aurora']]],
        'look.emblem': ['Emblem', [['northstar', 'North star'], ['eclipsed', 'Eclipse'], ['comet', 'Comet'], ['orbit', 'Orbit'], ['rocket', 'Rocket'], ['ringed', 'Ringed planet'], ['spiral', 'Spiral galaxy']]],
        'scene.place': ['Place', [['crater', 'Crater moon'], ['spires', 'Rock spires'], ['asteroids', 'Asteroids'], ['dunes', 'Dust plain'], ['shards', 'Ice shards'], ['dock', 'Orbital dock'], ['giant', 'Ringed giant']]],
        'scene.landmark': ['Landmark', [['observatory', 'Observatory', 2], ['dish', 'Radio dish', 2], ['navbeacon', 'Nav beacon', 2], ['lander', 'Old lander', 2], ['crystals', 'Crystals', 2], ['gardendome', 'Garden dome', 2], ['none', 'None', 1]]],
        'scene.sky': ['Sky', [['stars', 'Clear stars'], ['nebula', 'Nebula clouds'], ['starriver', 'River of stars'], ['aurora', 'Aurora'], ['meteors', 'Meteors'], ['worlds', 'Twin worlds']]],
        'scene.foreground': ['Foreground', [['boulders', 'Drifting rocks'], ['prisms', 'Crystals'], ['truss', 'Station truss'], ['starreeds', 'Star reeds'], ['void', 'Open space']]],
        'ship.hull': ['Hull', [['courier', 'Courier'], ['whale', 'Star whale'], ['hauler', 'Hauler'], ['pod', 'Round pod'], ['saucer', 'Saucer'], ['twinhull', 'Twin hull']]],
        'ship.rig': ['Drive', [['solarkite', 'Solar kite'], ['wings', 'Panel wings'], ['fan', 'Fan sail'], ['reflector', 'Reflector'], ['balloon', 'Star balloon'], ['tailfin', 'Tall fin'], ['ringdrive', 'Ring drive']]],
        'ship.house': ['Deck module', [['none', 'None'], ['bubble', 'Bubble canopy', 2], ['bridge', 'Bridge', 2], ['plantdome', 'Plant dome', 2], ['lookout', 'Lookout', 2]]],
        'ship.cargo': ['On deck', [['none', 'Clear deck'], ['canisters', 'Canisters'], ['sprout', 'Sprout jar'], ['telescope', 'Telescope'], ['signal', 'Signal lamp'], ['probe', 'Small probe']]],
        'ship.canvas': ['Panel colour', SCHEMA.ship.traits.canvas[1]],
        'ship.pattern': ['Panel pattern', SCHEMA.ship.traits.pattern[1]],
        'crew.headwear': ['Headwear', [['none', 'None', 2], ['missioncap', 'Mission cap', 2], ['commscap', 'Comms cap', 2], ['helmet', 'Open helmet', 2], ['starvisor', 'Star visor', 2], ['headset', 'Headset', 2], ['ringhat', 'Planet hat', 2]]],
        'crew.neckwear': ['Suit', [['flightsuit', 'Flight suit'], ['pressuresuit', 'Pressure suit'], ['stationjacket', 'Station jacket'], ['starmantle', 'Star mantle'], ['harness', 'Harness']]],
        'crew.colour': ['Suit colour', SCHEMA.crew.traits.colour[1]],
      },
    },
    forest: {
      label: 'Forest', ship: 'Wagon artwork',
      traits: {
        'look.palette': ['Palette', [['moss', 'Moss'], ['maple', 'Maple'], ['bluebell', 'Bluebell'], ['birchbark', 'Birch bark'], ['snowpine', 'Snow pine'], ['firefly', 'Firefly']]],
        'look.emblem': ['Emblem', [['acorn', 'Acorn'], ['toadstool', 'Toadstool'], ['quill', 'Feather'], ['oakleaf', 'Oak leaf'], ['paw', 'Paw'], ['berries', 'Berries'], ['spruce', 'Spruce']]],
        'scene.place': ['Place', [['woodridge', 'Wooded ridge'], ['falls', 'Waterfall'], ['birches', 'Birch grove'], ['glade', 'Fern glade'], ['snowwood', 'Snowy wood'], ['treetown', 'Treehouse village'], ['oldgiants', 'Giant trees']]],
        'scene.landmark': ['Landmark', [['firetower', 'Fire lookout', 2], ['watermill', 'Water mill', 2], ['campfire', 'Campfire', 2], ['cottage', 'Cottage', 2], ['cairn', 'Mossy cairn', 2], ['oldoak', 'Old oak', 2], ['none', 'None', 1]]],
        'scene.sky': ['Sky', [['open', 'Clear'], ['clouds', 'Cloud banks'], ['mist', 'Mist bands'], ['sunbeams', 'Light beams'], ['swallows', 'Swallows'], ['drizzle', 'Distant rain']]],
        'scene.foreground': ['Foreground', [['mossrocks', 'Mossy rocks'], ['ferns', 'Ferns'], ['trunks', 'Near trunks'], ['toadstools', 'Toadstools'], ['clearing', 'Open ground']]],
        'ship.hull': ['Wagon', [['caravan', 'Caravan'], ['logcart', 'Log cart'], ['stump', 'Stump wagon'], ['gourd', 'Gourd coach'], ['handcart', 'Hand cart'], ['sledge', 'Sledge']]],
        'ship.rig': ['Top', [['bowtop', 'Bow top'], ['tents', 'Twin tents'], ['leafsail', 'Leaf sail'], ['mushroomtop', 'Mushroom top'], ['banners', 'Banners'], ['paperlantern', 'Paper lantern'], ['stovepipe', 'Stove pipe and awning']]],
        'ship.house': ['Cabin', [['none', 'None'], ['hut', 'Shingle hut', 2], ['treehouse', 'Treehouse', 2], ['fernhouse', 'Fern house', 2], ['porch', 'Leaf porch', 2]]],
        'ship.cargo': ['On board', [['none', 'Nothing'], ['baskets', 'Baskets'], ['sapling', 'Sapling'], ['beehive', 'Beehive'], ['lamppost', 'Lamp post'], ['firewood', 'Firewood']]],
        'ship.paint': ['Wagon paint', SCHEMA.ship.traits.paint[1]],
        'ship.canvas': ['Cloth', SCHEMA.ship.traits.canvas[1]],
        'ship.pattern': ['Cloth pattern', SCHEMA.ship.traits.pattern[1]],
        'crew.headwear': ['Headwear', [['none', 'None', 2], ['rangerhat', 'Ranger hat', 2], ['acorncap', 'Acorn cap', 2], ['mushroomcap', 'Mushroom cap', 2], ['headlamp', 'Head lamp', 2], ['leafcrown', 'Leaf crown', 2], ['feathercap', 'Feathered cap', 2]]],
        'crew.neckwear': ['Clothing', [['shawl', 'Fringed shawl'], ['cableknit', 'Cable knit'], ['fieldvest', 'Field vest'], ['leafcape', 'Leaf cape'], ['satchel', 'Shirt and satchel']]],
      },
    },
  }
  const HOME = 'nautical'
  const worldOf = (config) => config.world || HOME

  const PARTS = ['look', 'scene', 'ship']
  for (let i = 1; i <= CREW; i++) PARTS.push('crew.' + i)
  const kind = (part) => part.split('.')[0]
  const traitsOf = (part) => SCHEMA[kind(part)].traits
  const keysOf = (part) => Object.keys(traitsOf(part)).map((t) => part + '.' + t)
  const KEYS = PARTS.flatMap(keysOf)
  const KEYSET = new Set(KEYS)
  const split = (key) => { const i = key.lastIndexOf('.'); return [key.slice(0, i), key.slice(i + 1)] }
  /** [label, options] of a trait in one world. Without a world, every function below means Nautical. */
  const tableOf = (key, world = HOME) => { const [part, trait] = split(key); return WORLDS[world].traits[`${kind(part)}.${trait}`] || traitsOf(part)[trait] }
  const optionsOf = (key, world) => tableOf(key, world)[1]
  const nameOf = (key, world) => tableOf(key, world)[0]
  const isNumber = (key) => typeof optionsOf(key) === 'number'
  const valid = (key, v, world) => isNumber(key)
    ? Number.isInteger(v) && v >= 1 && v <= optionsOf(key)
    : optionsOf(key, world).some((o) => o[0] === v)
  const labelOf = (key, v, world) => isNumber(key) ? String(v) : optionsOf(key, world).find((o) => o[0] === v)[1]

  /** 32-bit string hash with a final avalanche. Integer maths only, so every engine agrees. */
  function hash(text) {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return (h ^ (h >>> 16)) >>> 0
  }
  /** mulberry32, for placement inside one drawing. */
  function rng(seed) {
    let a = hash(String(seed))
    return () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function value(config, key) {
    if (Object.hasOwn(config.set, key)) return config.set[key]
    const [part] = split(key)
    const h = hash([config.seed, key, config.rolls[part] || 0, config.rolls[key] || 0].join('|'))
    const options = optionsOf(key, worldOf(config))
    if (typeof options === 'number') return 1 + (h % options)
    let at = h % options.reduce((n, o) => n + (o[2] || 1), 0)
    for (const o of options) { at -= o[2] || 1; if (at < 0) return o[0] }
  }
  function resolvePart(config, part) {
    const out = {}
    for (const trait of Object.keys(traitsOf(part))) out[trait] = value(config, part + '.' + trait)
    return out
  }
  function resolve(config) {
    const out = { world: worldOf(config) }
    for (const part of PARTS) out[part] = resolvePart(config, part)
    return out
  }

  /** `world` is left out for Nautical, so every config saved before there were worlds reads and writes unchanged. */
  const worldField = (world) => (world && world !== HOME ? { world } : {})
  const copy = (c) => ({ format: FORMAT, version: VERSION, ...worldField(c.world), seed: c.seed, rolls: { ...c.rolls }, set: { ...c.set }, lock: [...c.lock] })
  const locked = (c, key) => c.lock.includes(key)

  /** No two crew share an animal or a clothing colour in a fresh set. Only unlocked traits move. */
  function spread(config) {
    for (const trait of ['species', 'colour']) {
      const keys = PARTS.filter((p) => kind(p) === 'crew').map((p) => p + '.' + trait)
      const used = new Set(keys.filter((k) => locked(config, k)).map((k) => value(config, k)))
      for (const key of keys) {
        if (locked(config, key)) continue
        while (used.has(value(config, key))) config.rolls[key] = (config.rolls[key] || 0) + 1
        used.add(value(config, key))
      }
    }
    return config
  }
  const create = (seed, world = HOME) => spread({ format: FORMAT, version: VERSION, ...worldField(checkWorld(world)), seed: checkSeed(seed), rolls: {}, set: {}, lock: [] })
  function checkWorld(world) {
    if (typeof world !== 'string' || !Object.hasOwn(WORLDS, world)) throw new Error(`World ${JSON.stringify(world)} is not one of ${Object.keys(WORLDS).join(', ')}.`)
    return world
  }
  /** The same set in another world. Chosen and locked values become their counterparts; nothing is drawn again. */
  function changeWorld(config, world) {
    const next = copy({ ...config, world: checkWorld(world) }), from = worldOf(config)
    for (const key of Object.keys(next.set)) if (!isNumber(key)) next.set[key] = optionsOf(key, world)[optionsOf(key, from).findIndex((o) => o[0] === next.set[key])][0]
    return next
  }

  function checkSeed(seed) {
    if (typeof seed !== 'string' || !seed.trim() || seed.length > 48) throw new Error('Seed must be 1 to 48 characters.')
    return seed.trim()
  }
  /** New seed for the whole set. Locked traits keep their values. */
  function rerollSet(config, seed) {
    const next = copy(config)
    next.seed = checkSeed(seed)
    next.rolls = {}
    next.set = Object.fromEntries(next.lock.map((k) => [k, config.set[k]]))
    return spread(next)
  }
  /** New draw for one part. Other parts, and this part's locked traits, do not move. */
  function rerollPart(config, part) {
    if (!PARTS.includes(part)) throw new Error('Unknown part: ' + part)
    const next = copy(config)
    const open = keysOf(part).filter((k) => !locked(config, k))
    if (!open.length) return next
    for (const key of open) { delete next.set[key]; delete next.rolls[key] }
    const same = () => open.every((k) => value(next, k) === value(config, k))
    const taken = kind(part) === 'crew' && !locked(config, part + '.species')
      ? new Set(PARTS.filter((p) => p !== part && kind(p) === 'crew').map((p) => value(config, p + '.species'))) : new Set()
    do bump(next, part); while (same() || (taken.size && taken.has(value(next, part + '.species'))))
    return next
  }
  /** New draw for one trait. It always lands on a different value. */
  function rerollTrait(config, key) {
    need(key)
    const next = copy(config)
    if (locked(config, key)) return next
    delete next.set[key]
    do bump(next, key); while (value(next, key) === value(config, key))
    return next
  }
  function bump(c, key) { c.rolls[key] = ((c.rolls[key] || 0) + 1) % (MAX_ROLL + 1) }
  function need(key) { if (!KEYSET.has(key)) throw new Error('Unknown trait: ' + key) }
  function edit(config, key, v) {
    need(key)
    if (!valid(key, v, worldOf(config))) throw new Error(`${key} cannot be ${JSON.stringify(v)}.`)
    const next = copy(config)
    next.set[key] = v
    return next
  }
  /** Locking pins the current value into `set`, so it survives any reroll and any new seed. */
  function lock(config, key, on) {
    need(key)
    const next = copy(config)
    next.lock = next.lock.filter((k) => k !== key)
    if (on) { next.set[key] = value(config, key); next.lock.push(key) }
    return next
  }

  /** Stable text: keys follow schema order, zero rolls are dropped. */
  function stringify(config, space = 2) {
    const order = [...PARTS, ...KEYS]
    const pick = (o) => Object.fromEntries(order.filter((k) => Object.hasOwn(o, k) && o[k] !== 0).map((k) => [k, o[k]]))
    return JSON.stringify({ format: FORMAT, version: VERSION, ...worldField(config.world), seed: config.seed, rolls: pick(config.rolls), set: pick(config.set), lock: KEYS.filter((k) => locked(config, k)) }, null, space)
  }
  /** Strict: anything unknown is refused with a reason. Nothing is guessed or dropped. */
  function parse(text) {
    if (text.length > 20000) throw new Error('That is too large to be a Voyage art config.')
    let raw
    try { raw = JSON.parse(text) } catch { throw new Error('That is not valid JSON.') }
    const object = (o) => o !== null && typeof o === 'object' && !Array.isArray(o)
    if (!object(raw) || raw.format !== FORMAT) throw new Error(`This is not a Voyage art config. "format" must be "${FORMAT}".`)
    if (raw.version !== VERSION) throw new Error(`Version ${JSON.stringify(raw.version)} is not supported. This prototype reads version ${VERSION}.`)
    for (const k of Object.keys(raw)) if (!['format', 'version', 'world', 'seed', 'rolls', 'set', 'lock'].includes(k)) throw new Error(`Unknown field "${k}".`)
    const { world = HOME, rolls = {}, set = {}, lock: locks = [] } = raw
    checkWorld(world)
    if (!object(rolls) || !object(set) || !Array.isArray(locks)) throw new Error('"rolls" and "set" must be objects and "lock" must be a list.')
    for (const [k, n] of Object.entries(rolls)) {
      if (!KEYSET.has(k) && !PARTS.includes(k)) throw new Error(`Unknown name in "rolls": "${k}".`)
      if (!Number.isInteger(n) || n < 0 || n > MAX_ROLL) throw new Error(`"rolls" for ${k} must be a whole number from 0 to ${MAX_ROLL}.`)
    }
    for (const [k, v] of Object.entries(set)) {
      if (!KEYSET.has(k)) throw new Error(`Unknown trait in "set": "${k}".`)
      if (!valid(k, v, world)) throw new Error(`${k} cannot be ${JSON.stringify(v)}${world === HOME ? '' : ` in ${WORLDS[world].label}`}.`)
    }
    for (const k of locks) if (!KEYSET.has(k) || !Object.hasOwn(set, k)) throw new Error(`Locked trait ${JSON.stringify(k)} needs a value in "set".`)
    return copy({ world, seed: checkSeed(raw.seed), rolls, set, lock: [...new Set(locks)] })
  }

  const api = { FORMAT, VERSION, CREW, SCHEMA, WORLDS, PARTS, KEYS, kind, keysOf, split, optionsOf, nameOf, isNumber, valid, labelOf, hash, rng, value, resolve, resolvePart, worldOf, create, changeWorld, rerollSet, rerollPart, rerollTrait, edit, lock, locked, stringify, parse }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.VoyageCore = api
})(typeof globalThis === 'object' ? globalThis : this)
