// What a world is made of, and the drawing tools the Nautical one lends to Space and Forest.
import type * as paint from './paint'
import type { Theme, Traits } from './paint'

// sky top, middle, low | disc | far | mid | near | lit | leaf | ground far, ground near | glint
export type Paint = Record<'top' | 'midsky' | 'low' | 'disc' | 'far' | 'mid' | 'near' | 'lit' | 'leaf' | 'w1' | 'w2' | 'glint', string>
export type Place = Paint & { accent: string; night: boolean; beam: string }
export type Palettes = Record<string, { accent: string } & Record<Theme, Paint>>
export type Random = () => number
/** outline, seams, emblem x, y and size */
export type Sail = [string, string, number, number, number]
export type Hull = { d: string; wheels?: number[][]; behind(trim: string): string; extra(trim: string, lit: string, paint: string): string }
export type Rig = { sails: Sail[]; back(): string; over(trim: string): string }

/** What a world draws around a place. The mist in Forest and the dust in Space are its waves. */
export type Stage = { t: Traits; p: Place; r: Random; gid: (n: string) => string; dx: number; dr: number; night: boolean }
export type Staged = { defs: string; sky: string; clouds?: string; waves: string[]; glints: string[]; front: string }
export type Drawer = {
  /** Landforms, drawn with land to the right. `stand` is where a landmark goes; `berth` is clear for the ship. */
  PLACE: Record<string, (r: Random, p: Place) => { stand: number[]; berth: number[]; art: string }>
  ship(t: Traits, look: Traits, theme: Theme, id: string, aboard: string): string
  landmark(kind: string, p: Place, night: boolean): string
  stage(s: Stage): Staged
  under(sx: number, by: number, p: Place, night: boolean): string
  wash(sx: number, by: number, p: Place): string
}

type Shape = (d: string, f: string, w?: number) => string
export type SceneKit = Pick<typeof paint, 'fill' | 'line' | 'oval' | 'box' | 'mix' | 'dark' | 'lite' | 'n1' | 'INK' | 'emblem'> & {
  shape: Shape; edge: string; W: number; H: number; HORIZON: number
  T(s: string): Paint; PAINT: Record<string, string>; PALETTE: Palettes
  dress(sails: Sail[], t: Traits, look: Traits, id: string): string
  ridge(r: Random, y: number, amp: number, n: number, bottom: number): string
  rock(r: Random, x: number, y: number, w: number, h: number, p: Paint): string
  pine(x: number, y: number, h: number, c: string, l: string): string
  tuft(r: Random, x: number, y: number, h: number, n: number, c: string, l: string): string
  cloud(x: number, y: number, w: number, c: string, l: string): string
}
export type WardrobeKit = Pick<typeof paint, 'fill' | 'dark' | 'lite' | 'emblem'> & {
  shape: Shape; line(d: string, w: number, c?: string, more?: string): string
  bead(x: number, y: number, rx: number, ry: number, f: string, w?: number): string
  soft(v: number | string): string; wash(c: string): string
  LINE: string; BRASS: string; CREAM: string; TORSO: string; NEAR: string; FAR: string
}
export type Hats = Record<string, (c: string, mark: string, d: string, l: string) => string>
export type Wear = Record<string, (c: string, mark: string, d: string, l: string) => [string, string]>
