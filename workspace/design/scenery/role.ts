import { crew } from './crew'
import { hash, type Traits } from './paint'

// The portrait of a role the crew pack has none for, drawn from its id. Two roles of a Ship never look
// alike: one whose own drawing is too close to that of a role seated before it is drawn again. Roles are seated in the
// order they were registered, and the Engine never removes one, so a newcomer never changes a face people
// know. Changing the salt, or an option's place, changes them all. This salt gives the roles in use an
// animal and a colour each (desktop/tests/role-portrait.cjs).
const SALT = 'role-1564211'
// No hedgehog, which the Engineer is, and no peaked cap, which is First mate's. Everyone wears a hat,
// which is what tells two of an animal apart when small.
const OPTIONS: Record<string, string> = {
  species: 'cat redpanda deer frog walrus puffin mouse ram', coat: 'pale warm deep cool', marking: 'plain blaze freckles',
  expression: 'calm bright', headwear: 'watchcap souwester goggles headscarf straw', eyewear: 'none none none round square',
  neckwear: 'scarf rollneck oilskin cape kerchief', colour: 'blue violet mint amber coral sand teal berry', emblem: 'star crescent wave fern gull sun key',
}
// What reads as the same at 24 px: a knitted cap and a scarf, two brims, and these colours and coats.
const SAME = {
  headwear: ['watchcap headscarf', 'souwester straw'], colour: ['blue violet', 'mint teal', 'amber sand', 'coral berry'],
  coat: { redpanda: ['warm deep cool'], deer: ['warm deep'], walrus: ['warm deep'], puffin: ['pale cool', 'warm deep'], ram: ['pale deep'] } as Record<string, string[]>,
}
const same = (groups: string[], a: string, b: string) => a === b || groups.some(g => g.split(' ').includes(a) && g.split(' ').includes(b))
/** Two of one animal are told apart only when hat, coat and colour all differ. */
export const alike = (a: Traits, b: Traits) => a.species === b.species && (same(SAME.headwear, a.headwear, b.headwear) ||
  same(SAME.colour, a.colour, b.colour) || same(SAME.coat[a.species] ?? [], a.coat, b.coat))

/** `roll` 0 is a role's own drawing, and each after it is another. */
export function roleTraits(role: string, roll = 0, salt = SALT): Traits {
  const drawn = Object.entries(OPTIONS).map(([k, all]) => { const o = all.split(' '); return [k, o[hash([salt, role, k, ...roll ? [roll] : []].join('|')) % o.length]] })
  // The pack's own portraits all face right.
  return { ...Object.fromEntries(drawn), facing: 'right' }
}

/** Everyone's traits, each drawn to differ from all before it. */
export function seating(roles: string[], faces = new Map<string, Traits>()): Map<string, Traits> {
  for (const role of roles) if (!faces.has(role)) {
    const others = [...faces.values()]
    let t = roleTraits(role)
    // There is always room for fifteen. Past that a Ship may run out, and the last drawing stands.
    for (let roll = 1; roll < 1000 && others.some(o => alike(o, t)); roll++) t = roleTraits(role, roll)
    faces.set(role, t)
  }
  return faces
}

let faces = new Map<string, Traits>(), seats = ''
const pictures = new Map<string, string>()
/** Seats a Ship's drawn roles, in the order they were registered. A role only a record names comes after
 * them. Says whether a portrait already drawn has changed. */
export function seatRoles(roles: string[]): boolean {
  if (roles.join() === seats) return false
  seats = roles.join()
  const before = faces
  faces = seating([...roles, ...before.keys()])
  const moved = [...before].filter(([role, was]) => JSON.stringify(was) !== JSON.stringify(faces.get(role)))
  return moved.filter(([role]) => pictures.delete(role)).length > 0
}
/** A role's drawn portrait, as a picture's address. */
export function rolePicture(role: string): string {
  let is = pictures.get(role)
  if (!is) {
    const t = seating([role], faces).get(role)!
    is = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${crew(t, t.emblem)}</svg>`)
    pictures.set(role, is)
  }
  return is
}
