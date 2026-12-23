// Colour, shapes and chance shared by the drawings. Pure: the same input always gives the same markup.
export type Traits = Record<string, string>
export type Theme = 'midnight' | 'fieldnotes'
/** One layer of a picture: its place in the picture, its markup in the picture's own units, and how it moves. */
export type Piece = { box: readonly [number, number, number, number]; art: string; loop?: string }
export type Picture = { w: number; h: number; pieces: Piece[] }

export const INK = '#33231d'
export const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
export const mix = (a: string, b: string, t: number) => { const y = hex(b); return '#' + hex(a).map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('') }
export const dark = (c: string, t = 0.28) => mix(c, '#2a1a2e', t)
export const lite = (c: string, t = 0.28) => mix(c, '#fff3d8', t)
export const n1 = (v: number) => +v.toFixed(1)

export const fill = (d: string, f: string, more = '') => `<path d="${d}" fill="${f}" ${more}/>`
export const line = (d: string, w: number, c = INK, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
export const oval = (x: number, y: number, rx: number, ry: number, f: string, more = '') => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="${f}" ${more}/>`
export const box = (x: number, y: number, w: number, h: number, f: string, more = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${f}" ${more}/>`

/** Every world's emblems. Space and Forest add theirs in crew.ts. */
export const EMBLEM: Record<string, string> = {
  star: 'M0 -22 L6 -7 L21 -7 L9 3 L14 18 L0 9 L-14 18 L-9 3 L-21 -7 L-6 -7 Z',
  crescent: 'M8 -20 A21 21 0 1 0 8 20 A17 17 0 1 1 8 -20 Z',
  wave: 'M-22 8 C-16 -14 2 -20 12 -8 C6 -10 0 -6 2 2 C6 10 16 10 22 4 C18 18 -8 20 -22 8 Z',
  fern: 'M-2 22 L0 -22 L3 22 Z M0 -12 L13 -20 L2 -3 Z M0 -12 L-13 -20 L-2 -3 Z M0 0 L18 -7 L2 9 Z M0 0 L-18 -7 L-2 9 Z M1 11 L15 7 L2 19 Z M0 11 L-15 7 L-2 19 Z',
  gull: 'M-24 -4 C-14 -16 -5 -12 0 0 C5 -12 14 -16 24 -4 C14 -8 7 -2 4 10 L-4 10 C-7 -2 -14 -8 -24 -4 Z',
  sun: 'M0 -10 A10 10 0 1 0 0.1 -10 Z M-3 -13 L0 -23 L3 -13 Z M-3 13 L0 23 L3 13 Z M13 -3 L23 0 L13 3 Z M-13 -3 L-23 0 L-13 3 Z M8 -11 L17 -17 L11 -8 Z M-8 -11 L-17 -17 L-11 -8 Z M8 11 L17 17 L11 8 Z M-8 11 L-17 17 L-11 8 Z',
  key: 'M0 -22 A10 10 0 0 1 4 -3 L4 20 L-4 20 L-4 -3 A10 10 0 0 1 0 -22 Z M0 -16 A4 4 0 1 0 0.1 -16 Z M4 8 L13 8 L13 13 L4 13 Z M4 15 L10 15 L10 20 L4 20 Z',
}
export const emblem = (name: string, x: number, y: number, k: number, c: string) => `<path transform="translate(${x} ${y}) scale(${k})" d="${EMBLEM[name]}" fill="${c}" fill-rule="evenodd"/>`

/** 32-bit string hash with a final avalanche. Integer maths only, so every engine agrees. */
export function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}
/** mulberry32, for placement inside one drawing. */
export function rng(seed: string): () => number {
  let a = hash(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
