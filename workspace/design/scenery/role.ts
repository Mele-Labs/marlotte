import { crew } from './crew'
import { hash, type Traits } from './paint'

// The portrait of a role the crew pack has none for, drawn from its id alone, so a role looks the same in
// every place and every session, whoever joins or leaves. The salt is one that gives the roles in
// use an animal and a colour each (desktop/tests/role-portrait.cjs). Changing it, or an option's place,
// changes faces people know.
const SALT = 'role-1564211'
// No hedgehog, which the Engineer is, and no peaked cap, which is First mate's. Everyone wears a hat, which is what tells two of an animal apart when small.
const OPTIONS: Record<string, string> = {
  species: 'cat redpanda deer frog walrus puffin mouse ram', coat: 'pale warm deep cool', marking: 'plain blaze freckles',
  expression: 'calm bright', headwear: 'watchcap souwester goggles headscarf straw', eyewear: 'none none none round square',
  neckwear: 'scarf rollneck oilskin cape kerchief', colour: 'blue violet mint amber coral sand teal berry', emblem: 'star crescent wave fern gull sun key',
}
export function roleTraits(role: string, salt = SALT): Traits {
  const drawn = Object.entries(OPTIONS).map(([k, all]) => { const o = all.split(' '); return [k, o[hash([salt, role, k].join('|')) % o.length]] })
  // The pack's own portraits all face right.
  return { ...Object.fromEntries(drawn), facing: 'right' }
}

const drawn = new Map<string, string>()
/** A role's drawn portrait, as a picture's address. */
export function rolePicture(role: string): string {
  let is = drawn.get(role)
  if (!is) {
    const t = roleTraits(role)
    is = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${crew(t, t.emblem)}</svg>`)
    drawn.set(role, is)
  }
  return is
}
