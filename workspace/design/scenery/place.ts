import type { Picture, Piece, Theme } from './paint'

// An empty place: the crew member who keeps it, at a porthole over the water, passing the time.
declare const art: Record<string, string>
export type PlaceKind = 'conversations' | 'voyages' | 'pages' | 'calm'
const keeper: Record<PlaceKind, string> = { conversations: 'First mate', voyages: 'Navigator', pages: 'Quartermaster', calm: 'Lookout' }

const PEN = 'stroke="#472d22" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
// What each keeps on the sill. The first piece is still, the rest are what moves.
const props: Record<PlaceKind, Piece[]> = {
  conversations: [
    { box: [128, 98, 40, 26], art: `<g ${PEN}><path fill="none" stroke-width="3.6" d="M156 105c9-1 9 11-1 11"/><path fill="#d5684c" d="M134 101h23l-2 18q0 3-3 3h-13q-3 0-3-3Z"/><path fill="#5a3226" d="M134 101h23l-.4 3.400h-22.200Z"/><path fill="none" stroke="#f6b078" stroke-width="2" d="M138.500 108l.8 9"/></g>` },
    { box: [134, 74, 24, 26], loop: 'steam', art: '<path fill="none" stroke="#fff3dc" stroke-width="2.400" stroke-linecap="round" opacity=".8" d="M141 98c-5-6 5-8 0-15M150 98c-5-6 5-9 0-18"/>' },
    { box: [32, 108, 36, 16], art: `<g ${PEN}><path fill="#f6e6c4" d="m36 113 26-3 2 11-26 1Z"/><path fill="none" d="m36 113 15 5 11-8"/><circle cx="50.500" cy="117" r="2.600" fill="#c25146" stroke="none"/></g>` },
  ],
  voyages: [
    { box: [26, 104, 66, 22], art: `<g ${PEN}><path fill="#f6e6c4" d="M34 111q26-6 50 0v10q-26-5-50 0Z"/><path fill="#e2c594" d="M34 109q-5 0-5 7t5 7q3-1 3-7t-3-7Zm50 0q5 0 5 7t-5 7q-3-1-3-7t3-7Z"/><path fill="none" stroke="#5f9482" stroke-width="1.500" d="M42 116q7-5 13-1"/><path fill="none" stroke="#c25146" stroke-width="1.600" stroke-dasharray="2.500 3" d="M58 113q8 3 16-1"/><path fill="none" stroke="#c25146" stroke-width="1.600" d="m75 109 3 4m0-4-3 4"/></g>` },
    { box: [134, 96, 30, 28], art: `<g ${PEN}><circle cx="149" cy="110" r="12" fill="#d9a441"/><circle cx="149" cy="110" r="8.500" fill="#fff4dc" stroke-width="1.200"/><path fill="#d9a441" d="M146.500 98v-3h5v3"/><path fill="none" stroke-width="1.100" d="M149 103.500v1.500m0 10v1.500m-6.500-6.500h1.500m10 0h1.500"/></g>` },
    { box: [141, 102, 16, 16], loop: 'needle', art: '<path fill="#c25146" d="m149 104 1.800 6h-3.600Z"/><path fill="#41455c" d="m149 116-1.800-6h3.600Z"/>' },
  ],
  pages: [
    { box: [110, 100, 62, 24], art: `<g ${PEN}><path fill="#7c3f3a" d="M112 121v-9l28 3 28-3v9l-28 2Z"/><path fill="#fff6e2" d="M140 118q-12-7-25-4v-9q13-3 25 4 12-7 25-4v9q-13-3-25 4Zm0 0v-9"/><path fill="none" stroke="#b49a7a" stroke-width="1.200" d="M119 108.500q8-1 15 2m-15 1.500q8-1 15 2m12-3.500q7-3 14-2"/></g>` },
    { box: [148, 84, 22, 28], loop: 'quill', art: `<g ${PEN}><path fill="#a4d0bb" d="M151 109q1-17 15-23 0 14-11 20Z"/><path fill="none" stroke-width="1.200" d="M150 111q4-12 13-21"/></g>` },
    { box: [36, 104, 24, 20], art: `<g ${PEN}><path fill="#41455c" d="M40 122q-2-9 5-11v-3h7v3q7 2 5 11Z"/><path fill="none" stroke="#8a879a" stroke-width="1.600" d="M44 119q0-4 3-5"/></g>` },
  ],
  calm: [
    { box: [26, 102, 60, 22], art: `<g ${PEN}><path fill="#7a4a35" d="m31 114 24-6 3 9-24 6Z"/><path fill="#d9a441" d="m54 107 16-4 3 11-16 4Z"/><path fill="#d9a441" d="m29.500 113 4-1 3 11-4 1Zm40-11 5-1.500 4 13.500-5 1Z"/><path fill="#a4d0bb" d="m75 101 3-.6 3.600 12.600-3 .8Z"/></g>` },
    { box: [124, 74, 52, 52], loop: 'lamp', art: '<circle cx="150" cy="106" r="24" fill="#ffc56d" opacity=".34"/><circle cx="150" cy="106" r="14" fill="#ffe08c" opacity=".4"/>' },
    { box: [134, 82, 32, 42], art: `<g ${PEN}><path fill="none" d="M143 92q7-11 14 0"/><path fill="#ffe59b" d="M143 97h14l2 20h-18Z"/><path fill="#8a5636" d="M141 93h18v5h-18Zm-1 23h20v6h-20Z"/><path fill="#f79a4c" stroke="none" d="M150 102q6 7 0 12-6-5 0-12Z"/><path fill="none" stroke-width="1.300" d="M146 98l-1 18m9-18 1 18"/></g>` },
  ],
}

export function place(kind: PlaceKind, theme: Theme): Picture {
  const night = theme === 'midnight', c = (dusk: string, day: string) => night ? dusk : day
  const all = [0, 0, 200, 140] as const, id = `ml-place-${kind}`, face = art[`art/${keeper[kind].toLowerCase().replace(' ', '-')}.neutral.png`]
  const inside = (body: string) => `<clipPath id="${id}-w"><circle cx="100" cy="68" r="57"/></clipPath><g clip-path="url(#${id}-w)">${body}</g>`
  return { w: 200, h: 140, pieces: [
    { box: all, art: `<linearGradient id="${id}-s" x1="0" y1="10" x2="0" y2="84" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#24365a', '#a9d3da')}"/><stop offset=".6" stop-color="${c('#7d6a8c', '#e9e2c6')}"/><stop offset="1" stop-color="${c('#f0a884', '#fbdfae')}"/></linearGradient>`
      + inside(`<path fill="url(#${id}-s)" d="M40 8h120v78H40Z"/><circle cx="128" cy="${night ? 34 : 38}" r="${night ? 8 : 10}" fill="${c('#ffe9b8', '#fffbe8')}"/>${night ? '<path fill="#fff1cf" d="M62 32h1.800v1.800H62Zm18-12h1.600v1.600H80Zm26 7h1.500v1.500H106ZM56 52h1.500v1.500H56Z"/>' : ''}<path fill="${c('#5b5479', '#a9c3b4')}" d="M40 80q16-16 30-8t26-2 30 2 34-4v18H40Z"/><path fill="${c('#38546f', '#74b3b6')}" d="M40 82h120v46H40Z"/>`) },
    { box: all, loop: 'mid', art: `<clipPath id="${id}-v"><circle cx="100" cy="68" r="54"/></clipPath><g clip-path="url(#${id}-v)" fill="none" stroke="${c('#ffcf96', '#e4f5ee')}" stroke-width="2" stroke-linecap="round" opacity=".75"><path d="M40 90q5-3 10 0t10 0m72-3q5-3 10 0t10 0M44 100q5-3 10 0m88-1q5-3 10 0"/></g>` },
    { box: all, art: `<circle cx="100" cy="68" r="59" fill="none" stroke="#472d22" stroke-width="9"/><circle cx="100" cy="68" r="59" fill="none" stroke="#c08a43" stroke-width="5.600"/><path fill="none" stroke="#f3d08a" stroke-width="1.600" stroke-linecap="round" d="M44 50a59 59 0 0 1 36-37"/>${[20, 90, 160, 200, 340].map(a => `<circle cx="${(100 + Math.cos(a * Math.PI / 180) * 59).toFixed(1)}" cy="${(68 - Math.sin(a * Math.PI / 180) * 59).toFixed(1)}" r="1.700" fill="#6b4a26"/>`).join('')}` },
    ...(face ? [{ box: [52, 26, 96, 96], loop: 'idle', art: `<image href="${face}" x="52" y="26" width="96" height="96"/>` } as const] : []),
    { box: all, art: `<g ${PEN}><path fill="#a9744a" d="M20 121h160q4 0 4 4v4q0 4-4 4H20q-4 0-4-4v-4q0-4 4-4Z"/><path fill="none" stroke="#e0ae78" stroke-width="1.600" d="M22 124h112m8 0h12"/></g>` },
    ...props[kind],
  ] }
}
