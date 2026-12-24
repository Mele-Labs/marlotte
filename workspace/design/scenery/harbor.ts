import type { Picture, Piece, Theme } from './paint'

// The harbor Home opens on. The ship is moored and never moves. Each moving part is a piece of its own,
// so the page's clock can move it without redrawing the rest. The still pieces are a complete picture.
// Drawn first in docs/design/prototypes/voyage-creators/harbor.svg, at dusk. `c` gives a colour its daylight.
const LAMP = 'url(#ml-harbor-lamp)'
const lamp = (x: number, y: number, r: number) => ({ box: [x - r, y - r, r * 2, r * 2] as const, loop: 'lamp', art: `<circle cx="${x}" cy="${y}" r="${r}" fill="${LAMP}"/>` })

// `wide` is country that carries on past the picture's sides. A part with `on` is in that picture alone.
type Part = Piece & { wide?: true; on?: 'tall' | 'strip' }
/** A strip of the same harbor, for a page with little room: the whole ship afloat near the middle, the
 * town to its left and the lighthouse to its right, over open water. The country behind is turned about
 * at each side of the tall picture, so it carries on without a seam. */
function strip(parts: Part[]): Picture {
  const w = 2100, h = 248, x = 680, y = 6
  return { w, h, pieces: parts.filter(p => p.on !== 'tall').map(({ box: [bx, by, bw, bh], art, loop, wide }, i) => {
    const id = `ml-harbor-wide-${i}`
    return { loop, box: wide ? [0, by + y, w, bh] as const : [bx + x, by + y, bw, bh] as const, art: wide
      ? `<g id="${id}" transform="translate(${x} ${y})">${art}</g><use href="#${id}" transform="matrix(-1 0 0 1 ${x * 2 + 2} 0)"/><use href="#${id}" transform="matrix(-1 0 0 1 ${(x + 720) * 2 - 2} 0)"/>`
      : `<g transform="translate(${x} ${y})">${art}</g>` }
  }) }
}

export function harbor(theme: Theme, short = false): Picture {
  const night = theme === 'midnight', c = (dusk: string, day: string) => night ? dusk : day
  const all = [0, 0, 720, 220] as const
  const still = (art: string) => ({ box: all, art: `<g fill="none">${art}</g>` })
  const wide = (art: string) => ({ ...still(art), wide: true as const })
  const parts: Part[] = [
    still(`<defs>
    <linearGradient id="ml-harbor-sky" x1="0" y1="0" x2="0" y2="150" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="${c('#17253a', '#8dbdcd')}"/><stop offset=".36" stop-color="${c('#34506f', '#b4d6d6')}"/><stop offset=".66" stop-color="${c('#7f7f98', '#e3e0c8')}"/><stop offset=".86" stop-color="${c('#d99a84', '#f8dcae')}"/><stop offset="1" stop-color="${c('#f6c48d', '#fce6bd')}"/>
    </linearGradient>
    <radialGradient id="ml-harbor-dusk" cx="0" cy="0" r="1" gradientTransform="matrix(250 0 0 112 572 140)" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="${c('#ffe3a8', '#fffbe6')}" stop-opacity=".95"/><stop offset=".35" stop-color="${c('#ffbe83', '#ffe9b4')}" stop-opacity=".55"/><stop offset="1" stop-color="${c('#ee9a7c', '#ffd99a')}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ml-harbor-far" x1="0" y1="52" x2="0" y2="146" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#667ca0', '#a3bfca')}"/><stop offset=".6" stop-color="${c('#9789a0', '#bfcac6')}"/><stop offset="1" stop-color="${c('#dba491', '#eedcbb')}"/></linearGradient>
    <linearGradient id="ml-harbor-mid" x1="0" y1="72" x2="0" y2="148" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#3d5879', '#7a9fa9')}"/><stop offset=".65" stop-color="${c('#5b6783', '#97b0ae')}"/><stop offset="1" stop-color="${c('#947c88', '#c9c9a8')}"/></linearGradient>
    <linearGradient id="ml-harbor-hill" x1="0" y1="98" x2="0" y2="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#2d5561', '#5f9482')}"/><stop offset="1" stop-color="${c('#1b3543', '#3f7567')}"/></linearGradient>
    <linearGradient id="ml-harbor-water" x1="0" y1="147" x2="0" y2="220" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#d39b86', '#eed3a6')}"/><stop offset=".12" stop-color="${c('#83829a', '#9ccac7')}"/><stop offset=".38" stop-color="${c('#335f74', '#68aab0')}"/><stop offset=".72" stop-color="${c('#1c4254', '#4c929c')}"/><stop offset="1" stop-color="${c('#122838', '#3b7a86')}"/></linearGradient>
    <radialGradient id="ml-harbor-glade" cx="0" cy="0" r="1" gradientTransform="matrix(118 0 0 64 574 148)" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c('#ffdca0', '#fff6d2')}" stop-opacity=".85"/><stop offset="1" stop-color="${c('#f3a57f', '#ffe2a6')}" stop-opacity="0"/></radialGradient>
    <linearGradient id="ml-harbor-hull" x1="316" y1="0" x2="530" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#173848"/><stop offset=".55" stop-color="#1f5260"/><stop offset="1" stop-color="#3d8180"/></linearGradient>
    <linearGradient id="ml-harbor-keel" x1="0" y1="150" x2="0" y2="179" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#0b1d2a" stop-opacity="0"/><stop offset="1" stop-color="#0b1d2a" stop-opacity=".72"/></linearGradient>
    <linearGradient id="ml-harbor-main" x1="314" y1="90" x2="386" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#cda98b"/><stop offset=".5" stop-color="#f0d9b4"/><stop offset="1" stop-color="#fff0ce"/></linearGradient>
    <linearGradient id="ml-harbor-fore" x1="396" y1="104" x2="456" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#d3ae8c"/><stop offset=".5" stop-color="#f6dfb8"/><stop offset="1" stop-color="#fff3d5"/></linearGradient>
    <linearGradient id="ml-harbor-jib" x1="462" y1="90" x2="556" y2="106" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e2b992"/><stop offset="1" stop-color="#fff0c9"/></linearGradient>
    <linearGradient id="ml-harbor-stone" x1="0" y1="150" x2="0" y2="178" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6d6c78"/><stop offset="1" stop-color="#26313f"/></linearGradient>
    <radialGradient id="ml-harbor-lamp"><stop offset="0" stop-color="#ffe7a6" stop-opacity=".9"/><stop offset=".3" stop-color="#ffc56d" stop-opacity=".45"/><stop offset="1" stop-color="#ffac55" stop-opacity="0"/></radialGradient>
    <linearGradient id="ml-harbor-fade" x1="0" y1="178" x2="0" y2="218" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <mask id="ml-harbor-mirror" maskUnits="userSpaceOnUse" x="280" y="176" width="320" height="44"><path fill="url(#ml-harbor-fade)" d="M280 176h320v44H280z"/></mask>
    </defs>`),
    wide(`<path fill="url(#ml-harbor-sky)" d="M0-10h721v162H0z"/>`),
    still(`<path fill="url(#ml-harbor-dusk)" d="M300 20h540v132H300z"/>`),
    wide(night ? `<g fill="#fff1cf"><circle cx="38" cy="22" r="1.5"/><circle cx="96" cy="42" r="1.1"/><circle cx="152" cy="16" r="1.7"/><circle cx="276" cy="19" r="1.2"/><circle cx="430" cy="15" r="1.5"/><circle cx="506" cy="28" r="1.1"/><circle cx="664" cy="18" r="1.4"/></g>` : ''),
    still(night ? `<path fill="#fff0cb" d="M224 21a13 13 0 1 0 12 19 11.500 11.500 0 0 1-12-19Z"/>` : ''),
    { box: [0, 36, 720, 44], loop: 'cloud', wide: true, art: `
    <path fill="${c('#536886', '#fffaf0')}" opacity=".7" d="M12 62c30-9 48-3 66-8 24-7 48 1 72-1 18-2 34 4 50 7-46 7-84 2-116 6-28 3-50 0-72-4Z"/>
    <path fill="${c('#a68b9b', '#fff4dc')}" opacity=".62" d="M478 48c26-3 38-10 62-7 20-8 46-4 62 1 24-3 48 1 74 5-34 7-66 3-96 7-36 3-70 0-102-6Z"/>
    <path fill="${c('#ffc99a', '#fffdf4')}" opacity=".72" d="M500 51c42 3 74 1 104-1 20-2 42-2 58-1-30 6-56 5-80 7-32 2-58-1-82-5Z"/>
    <path fill="${c('#e7a58c', '#fff0cc')}" opacity=".55" d="M556 72c34-6 72-5 112-1 16 1 34 0 52-1v6c-52 4-114 5-164-4Z"/>
    <path fill="${c('#c48e92', '#fff6e4')}" opacity=".42" d="M232 58c22-5 48-4 70-1-22 5-48 6-70 1Z"/>` },
    { box: [470, 30, 90, 40], loop: 'gull', art: `<path fill="none" stroke="${c('#f7dfc4', '#6f8c92')}" stroke-width="1.500" stroke-linecap="round" d="M486 52q4-5 7 0 3-5 7 0m10-9q3-4 6 0 3-4 6 0m8 14q3-4 5 0 2-4 5 0"/>` },
    wide(`
    <path fill="url(#ml-harbor-far)" d="M0 112l36-20 24 10 28-20 22 12 38-32 22 17 20-13 28 24 30-30 13-6 15 17 25 17 34-20 28 14 42-32 11-3 34 27 32-31 14-7 18 21 27 21 27-13 30 18 38-24 34 21 24-11 26 8v70H0Z"/>
    <path fill="${c('#ffd4b0', '#fff1d2')}" opacity=".64" d="m148 62 22 17 8 11-16-6-10 3Zm113-8 15 17 18 14-20-3-10 5Zm147 8 34 25-20-3-10 6Zm88-8 17 21 22 19-23-5-10 5Zm147 24 28 19-20-1-8 5ZM88 82l22 12 6 7-18-5Z"/>
    <path fill="#f8ead9" opacity=".82" d="m148 62-12 10 7 1 5-3 6 6 5-4Zm113-8-13 6-9 10 9-1 6-4 7 7 6-5 6 2Zm147 8-10 3-9 8 10-2 7 5 6-5 8 2Zm88-8-14 7-10 9 10-1 7-4 5 6 8-6 6 1Z"/>
    <path fill="${c('#f1b79b', '#fbe6c0')}" opacity=".34" d="M180 124c80-14 154-6 230-10 100-7 200-8 310 2v32H180Z"/>
    <path fill="url(#ml-harbor-mid)" d="m0 82 28-13 14-3 20 18 28-9 30 20 26 5 34-7 38 21 34 2 34-9 42 18 44-8 38 7 54-3 48-1 36-16 34-21 16-3 26 17 26-10 38 15 32-6v60H0Z"/>
    <path fill="${c('#c8949a', '#d9d8bd')}" opacity=".5" d="m42 66 20 18 15 15-21-7-9 4Zm48 9 30 20 18 13-26-8Zm90 18 38 21-24-3Zm484-13 26 17 14 14-23-8-10 3Zm-376 25 30 13-18 0Z"/>
    <path stroke="${c('#2c4867', '#5b8790')}" stroke-width="2" stroke-linecap="round" opacity=".55" d="m36 74-14 16m50-6-14 14m64-2-12 14m73-10-14 12m451-31-22 22m46-14-16 14m-60-2-18 16"/>
    <path fill="${c('#efb396', '#fae3ba')}" opacity=".28" d="M230 136c90-11 200-7 330-9l70 6v16H230Z"/>
    <path fill="url(#ml-harbor-hill)" d="M0 101c32-7 58 1 92 11 46 13 88 19 132 25 34 6 60 9 88 12H0Zm540 48c34-5 52-15 78-21 22-4 34-13 58-13 20-1 32-6 44-8v42Z"/>
    <path fill="#4e7a75" opacity=".62" d="M6 103c30-5 56 2 86 12-30-3-58-9-86-12Zm606 28c22-7 38-14 62-14 18 0 30-4 46-7v5c-24 6-40 5-56 7-20 2-34 6-52 9Z"/>
    <path fill="${c('#17333f', '#2f6457')}" d="m4 116 6-22 7 22Zm11 4 6-25 7 26Zm214 22 5-19 6 20Zm12 2 4-15 5 16Zm-24-3 4-16 5 17Zm378-2 5-15 5 14Zm11-2 6-18 6 17Zm98-20 6-23 7 21Zm-10 4 5-17 6 16Zm-96 13 4-13 5 12Z"/>`),
    still(`
    <path fill="#e9d5bd" d="m656 86-3 32h18l-3-32Z"/><path fill="#a98588" d="m656 86-3 32h6l1-32Z"/><path fill="#b5563f" d="m655.200 96-1 9h15.600l-1-9Z"/>
    <path fill="#ffe59b" d="M657 74h10v10h-10z"/><path fill="#253847" d="M655 75c1-6 3-8 7-9 4 1 6 3 7 9Zm-1 9h16v3h-16z"/>
    <path fill="#a77e7a" d="M673 108h15v11h-15z"/><path fill="#5a3942" d="m671 109 4-7h11l4 7Z"/><path fill="#ffd67f" d="M678 111h5v5h-5z"/>
`),
    wide(`<path fill="url(#ml-harbor-water)" d="M0 147h721v96H0z"/>`),
    still(`<path fill="url(#ml-harbor-glade)" d="M456 148h236v64H456z"/>`),
    wide(`
    <path fill="${c('#3b5068', '#7fb3b4')}" opacity=".42" d="M264 148h278c-26 4-40 5-62 6 14 3-24 5-54 6 12 4-46 5-90 3-22-2-48-2-72-2Z"/>
    <path fill="${c('#1b3a49', '#4f8f8c')}" opacity=".7" d="M556 148h164v14c-26 2-38-1-58 1-20-4-42-2-60-6-18-1-32-4-46-9Z"/>`),
    lamp(662, 78, 25),
    { box: [270, 144, 450, 32], loop: 'far', art: `<g fill="none" stroke-linecap="round" stroke-width="1.800">
    <path stroke="#ffe0ac" opacity=".8" d="M534 154h32m14 0h42m-66 5h24m16 1h34m-76 5h42m10 1h18"/>
    <path stroke="#8fa2b3" opacity=".5" d="M286 157h28m184 4h24m-46 6h26m140-12h26m-14 6h38"/>
    </g>` },
    // The quay carries on to the left, with the rest of the town along it.
    { on: 'strip', box: [-680, 60, 681, 120], art: `<g fill="none"><use href="#ml-harbor-town" transform="translate(-14 30) scale(-.8 .8)"/><use href="#ml-harbor-panes" transform="translate(-14 30) scale(-.8 .8)"/>
    <path fill="url(#ml-harbor-stone)" d="M-680 151H1v28h-681Z"/><path fill="#c49d8c" d="M-680 150H1v5h-681Z"/>
    <path stroke="#212d3b" stroke-width="1.500" opacity=".7" d="M-680 162H1m-681 8H1"/><path stroke="#212d3b" stroke-width="7" stroke-dasharray="1.500 35" opacity=".7" d="M-680 159H0m-698 15H0"/><path stroke="#212d3b" stroke-width="8" stroke-dasharray="1.500 36" opacity=".7" d="M-662 166H0"/>
    <path fill="${c('#122b36', '#2f6470')}" opacity=".7" d="M-680 172${'c50 3 90-3 140 1 50 2 90-2 133 1 50-1 45-1 67-1'.repeat(2)}v11h-680Z"/>
    <path stroke="#f4c883" stroke-width="2" stroke-linecap="round" opacity=".4" d="M-44 187h12m-10 6h9m-52-6h11m-9 6h12m-52-6h10m-10 6h8m-55-6h12m-9 6h10"/></g>` },
    still(`<g id="ml-harbor-town">
    <path fill="#5f5e70" d="M34 91h28v24H34zM106 99h26v22h-26z"/><path fill="#392e40" d="m29 93 19-17 19 17Zm72 8 18-16 18 16Z"/>
    <path fill="#a9606a" opacity=".6" d="m48 76 19 17h-9L46 78Zm71 9 18 16h-9l-11-14Z"/>
    <path fill="#b77e6c" d="M14 118h42v34H14z"/><path fill="#8b8a92" d="M60 105h30v47H60z"/><path fill="#c9a184" d="M94 122h40v30H94z"/><path fill="#6b7f86" d="M138 98h24v54h-24z"/><path fill="#a56d5f" d="M166 122h50v30h-50z"/>
    <path fill="#27273a" opacity=".36" d="M14 118h12v34H14zm46-13h9v47h-9zm34 17h11v30H94zm44-24h7v54h-7zm28 24h13v30h-13z"/>
    <path fill="#443347" d="m8 121 27-23 27 23Z"/><path fill="#2f4456" d="m55 108 20-24 20 24Z"/><path fill="#593a43" d="m89 125 25-20 25 20Z"/><path fill="#2a4453" d="m134 101 16-29 16 29Z"/><path fill="#3e3245" d="m161 125 10-18h40l10 18Z"/>
    <path fill="#e39b7f" opacity=".5" d="m35 98 27 23H50L33 100Zm40-14 20 24H84L73 87Zm39 21 25 20h-11l-16-18Zm36-33 16 29h-9l-8-26Zm61 35 10 18h-10l-7-18Z"/>
    <path stroke="#7c6572" stroke-width="1.200" opacity=".65" d="m22 114h25m-32 4h38m13-14h19m-24 4h27m1 14h26m29-28h12m-15 7h19m16 19h42m-39-6h36"/>
    <path fill="#50404d" d="M42 96h7v13h-7zm157 6h8v11h-8z"/>
    <path stroke="#d9e4e4" stroke-width="2" stroke-linecap="round" d="M150 73V62"/><path fill="#d5684c" d="m151 62 11 3-11 4Z"/></g>`),
    { box: [0, 90, 240, 65], loop: 'panes', art: `
    <g fill="#ffa84e" opacity=".33"><path d="M17 123h15v17H17zm20 0h15v17H37zm27-14h13v17H64zm0 21h13v17H64zm34-4h15v17H98zm46-20h13v17h-13zm0 21h13v17h-13zm26-1h14v16h-14zm28 0h14v16h-14zM40 94h14v14H40zm71 7h14v14h-14z"/></g>` },
    still(`
    <g id="ml-harbor-panes" fill="#ffda82"><path d="M20 126h9v11h-9zm20 0h9v11h-9zm27-14h8v11h-8zm0 21h8v11h-8zm34-4h9v11h-9zm46-20h7v11h-7zm0 21h7v11h-7zm26 0h8v9h-8zm28 0h8v9h-8zM43 97h8v8h-8zm71 7h8v8h-8z"/></g>
    <path stroke="#704738" stroke-width="1.300" d="M24.500 126v11m-4.500-5.500h9m15.500-5.500v11m-4.500-5.500h9m22-19.500v11m0 10v11m30.500-15v11m-4.500-5.500h9m40.500-25.500v11m0 10v11m26.500-11v9m28-9v9M47 97v8m71-1v8"/>
    <path fill="#3b2b37" d="M34 140h7v12h-7zm85-9h9v21h-9zm67-1h9v22h-9z"/><path fill="#ffcc73" d="M121 134h5v6h-5zm67-1h5v6h-5z"/>
    <path fill="#d65f49" d="M164 129h22l3 5h-28zm32 0h21l3 5h-27z"/><path fill="#f3d9b4" d="M169 129h5l-1 5h-6zm10 0h4l3 5h-6zm22 0h5l0 5h-6zm10 0h4l3 5h-6z"/>
    <path fill="url(#ml-harbor-stone)" d="M0 151h270l5 5-2 23H0Z"/><path fill="#c49d8c" d="M0 150h270l5 5H0Z"/>
    <path stroke="#212d3b" stroke-width="1.500" opacity=".7" d="M0 162h273M0 170h272M22 156v6m34-6v6m38-6v6m32-6v6m40-6v6m35-6v6m36-6v6M38 162v8m36-8v8m40-8v8m34-8v8m38-8v8m36-8v8m30-8v8M18 170v8m40-8v8m38-8v8m42-8v8m34-8v8m40-8v8"/>
    <path fill="${c('#122b36', '#2f6470')}" opacity=".7" d="M0 173c50-3 90 3 140-1 50-2 90 2 133-1v11H0Z"/>
    <path stroke="#182837" stroke-width="2.800" stroke-linecap="round" d="M230 151v-25"/><path fill="#ffe8a6" d="m226 115h8l1.500 9h-11Z"/><path fill="#182837" d="m224 116 6-6 6 6Zm0 8h12v2.500h-12z"/>
    <path fill="#9a673f" d="M202 137h16v14h-16z"/><path stroke="#5b392b" stroke-width="1.600" d="M202.800 137.800h14.400v12.400h-14.400zm0 0 14.400 12.400"/>
    <path fill="#7c4a35" d="M190 140c0-3 11-3 11 0 1.500 4 1.500 7 0 11h-11c-1.500-4-1.500-7 0-11Z"/><path stroke="#d0a16b" stroke-width="1.500" d="M189.500 143h12m-12 5h12"/>
    <path fill="#1b2b38" d="M258 143h9v3l-2 2v5h-5v-5l-2-2Z"/>
    <g mask="url(#ml-harbor-mirror)"><use href="#ml-harbor-vessel" transform="translate(0 267) scale(1 -.5)"/></g>
    <path fill="#875d43" d="m270 148 51-17 3 4-51 18Z"/><path stroke="#d3a072" stroke-width="1.500" d="m270 148 51-17m-41 13 3 5m8-9 3 5m8-8 3 5"/>
    <g id="ml-harbor-vessel">
    <g stroke="#26313c" stroke-width="1.200" opacity=".9"><path d="M388 14 318 128M388 20l68 24m0-8 116 78M456 42l74 90M388 32l-26 106m26-106 24 112M456 56l-22 90m22-90 22 88"/><path d="M379 68h17m-20 14h23m-27 15h31m-34 15h37m-41 15h45m46-41h14m-17 13h20m-24 13h27"/></g>
    <path stroke="#6d4531" stroke-width="5" stroke-linecap="round" d="M388 148V14m68 132V36"/><path stroke="#d79a68" stroke-width="1.600" stroke-linecap="round" d="M389.500 146V16m68 128V38"/>
    <path stroke="#7a4e35" stroke-width="4" stroke-linecap="round" d="m516 138 58-24"/><path stroke="#dba46f" stroke-width="1.400" stroke-linecap="round" d="m518 135.500 55-23"/>
    <path fill="#e7c59c" stroke="#4e3a37" stroke-width="1.600" stroke-linejoin="round" d="M385 21c-2 9-2 16-1 23-14-4-28-10-41-19 17 3 31 2 42-4Z"/>
    <path fill="url(#ml-harbor-main)" stroke="#4e3a37" stroke-width="1.800" stroke-linejoin="round" d="M385 49c-20-4-38-12-54-23-7 22-14 45-18 69 12 7 22 1 34 6 12 3 24 4 37 0-4-18-4-35 1-52Z"/>
    <path fill="#3f8b87" d="M325 46c18 10 36 16 57 19-1 5-1 9-1 14-22-3-42-9-61-18Z"/><path fill="#a4d0bb" opacity=".45" d="M355 58c8 4 17 6 27 7l-1 14-25-6Z"/>
    <path stroke="#9b735e" stroke-width="1.600" stroke-linecap="round" opacity=".62" d="M341 36c-7 18-12 38-15 58m30-51c-7 18-10 37-10 55m26-49c-5 16-6 34-4 52"/>
    <path stroke="#fff8df" stroke-width="2" stroke-linecap="round" opacity=".7" d="M348 40c-7 19-11 35-13 51m41-39c-4 13-5 28-4 45"/>
    <path fill="url(#ml-harbor-fore)" stroke="#4e3a37" stroke-width="1.800" stroke-linejoin="round" d="M453 63c-17-3-31-9-44-19-7 20-12 43-14 66 11 5 20 0 31 4 9 3 18 3 27-1-3-17-4-33 0-50Z"/>
    <path fill="#b9593f" d="m427 66 4 14 13 4-13 4-4 14-4-14-13-4 13-4Z"/><path fill="#ed9b60" d="m427 66 4 14-4 4Zm17 18-13 4-4-4Zm-17 18-4-14 4-4Zm-17-18 13-4 4 4Z"/>
    <path stroke="#9b735e" stroke-width="1.500" stroke-linecap="round" opacity=".58" d="M416 53c-7 18-11 37-12 55m39-45c-3 17-3 33 0 49"/>
    <path stroke="#fff8df" stroke-width="1.800" stroke-linecap="round" opacity=".75" d="M448 67c-2 14-2 28 0 41"/>
    <path fill="url(#ml-harbor-jib)" stroke="#4e3a37" stroke-width="1.800" stroke-linejoin="round" d="M462 48c26 25 58 47 101 66-32 4-65 3-98-3 5-22 4-43-3-63Z"/>
    <path fill="#d47b57" d="M462 48c12 12 25 23 40 33-12 1-24 0-35-3-1-10-2-20-5-30Z"/><path stroke="#a57860" stroke-width="1.500" stroke-linecap="round" opacity=".6" d="M472 85c18 10 36 18 60 25m-60-10c12 5 22 8 36 11"/>
    <path stroke="#6d4531" stroke-width="3.400" stroke-linecap="round" d="M388 49 329 24m59 78-77-7m145-33-50-20m50 74-63-5"/>
    <path stroke="#edd5aa" stroke-width="1.700" opacity=".9" d="m329 96 2 4m13-2 1 4m14-3 1 5m14-4 1 5m31 7 1 4m13-3 1 4m13-3 1 4"/>
    <path fill="#8b563c" stroke="#36303a" stroke-width="1.600" d="M320 111h48v34h-46Z"/><path fill="#ca8051" d="M351 112h16v30h-16z"/><path fill="#244653" stroke="#36303a" stroke-width="1.400" d="M315 110c17-4 37-4 57 0v5h-57Z"/>
    <path fill="#ffa84e" opacity=".5" d="M323 117h41v20h-41z"/><path fill="#ffe08c" stroke="#593a2e" stroke-width="1.700" d="M326 120h9v14h-9zm13 0h9v14h-9zm13 0h9v14h-9z"/><path stroke="#a96636" stroke-width="1.200" d="M330.500 120v14m13-14v14m13-14v14"/>
    <path stroke="#dbb277" stroke-width="1.700" stroke-linecap="round" d="M316 101h54m-53 9v-9m13 8v-8m13 7v-7m13 7v-7m13 9v-9"/>
    <path fill="#a96543" stroke="#36303a" stroke-width="1.600" d="M397 130h32v20h-32z"/><path fill="#315d66" stroke="#36303a" stroke-width="1.400" d="M394 127h38v5h-38z"/><circle cx="406" cy="140" r="4.200" fill="#ffe08c" stroke="#54372f" stroke-width="1.500"/><circle cx="420" cy="140" r="4.200" fill="#ffe08c" stroke="#54372f" stroke-width="1.500"/>
    <path fill="url(#ml-harbor-hull)" stroke="#14232f" stroke-width="2" stroke-linejoin="round" d="M314 129c36 15 82 20 124 18 34-1 65-7 94-18-6 22-18 39-36 50H342c-17-10-26-27-28-50Z"/>
    <path fill="url(#ml-harbor-keel)" d="M318 146c38 12 146 18 205 2-6 13-14 23-27 31H342c-12-7-20-18-24-33Z"/>
    <path fill="#efc981" d="M314 129c36 15 82 20 124 18 34-1 65-7 94-18l-2 7c-28 11-58 17-92 18-44 2-86-4-122-18Z"/><path fill="#fff0bd" opacity=".72" d="M442 147c33-1 62-7 90-18l-1 3c-28 11-56 17-89 18Z"/>
    <path fill="#a94f3d" d="M331 171c50 4 124 4 176-1-3 4-7 7-11 9H342c-4-2-8-5-11-8Z"/>
    <path stroke="#6fa49b" stroke-width="1.300" stroke-linecap="round" opacity=".6" d="M322 151c50 13 134 14 196-1m-192 9c50 9 126 9 185 0"/>
    <path stroke="#f6bd88" stroke-width="2.200" stroke-linecap="round" opacity=".75" d="M526 140c-5 13-12 23-22 32"/>
    <g stroke="#dfb86f" stroke-width="1.700"><circle cx="350" cy="158" r="4" fill="#ffd982"/><circle cx="374" cy="161" r="4" fill="#ffd982"/><circle cx="399" cy="163" r="4" fill="#ffd982"/><circle cx="425" cy="163" r="4" fill="#ffd982"/><circle cx="451" cy="161" r="4" fill="#ffd982"/><circle cx="476" cy="158" r="4" fill="#ffd982"/></g>
    <path stroke="#efc981" stroke-width="1.800" stroke-linecap="round" d="M498 153c6-3 9-7 17-7-3 4-8 6-13 7"/>
    </g>
    <ellipse cx="344" cy="128" rx="38" ry="24" fill="url(#ml-harbor-lamp)" opacity=".62"/><ellipse cx="413" cy="140" rx="28" ry="18" fill="url(#ml-harbor-lamp)" opacity=".5"/>
    <path stroke="#59402f" stroke-width="2" d="M316 128v-22h-6v3"/><path fill="#ffe8a6" stroke="#3a2d2a" stroke-width="1.300" d="M306.500 109h7l1 8h-9Z"/>
    <path stroke="#f0d2a0" stroke-width="1.200" d="m466 111 15 24"/>
    <path stroke="#ead0a0" stroke-width="1.700" stroke-linecap="round" d="M262 146c17 11 36 7 56-6m-55 8c23 19 43 17 63 11M516 144c18 20 32 28 51 27"/>
    <path fill="#4c4242" stroke="#1b2935" stroke-width="1.500" d="M563 166h9v29h-9z"/><path fill="#d39b72" d="M569 167h3v26h-3z"/><path fill="#6b5145" d="M561 163h13v5h-13z"/><path stroke="#ead0a0" stroke-width="2" d="M562 171h11m-11 3h11"/>
    <path fill="#f3eadb" d="M563 159c0-4 4-5 6-4 1-3 4-3 5-1l3 1-3 1c0 4-3 6-6 6-4 0-8 1-11 2 1-2 3-4 6-5Z"/><path fill="#71808d" d="M559 161c3-3 7-4 11-3-1 3-5 4-11 3Z"/>`),
    { box: [34, 66, 22, 30], loop: 'smoke', art: `<g fill="#d5c2c5" opacity=".45"><path d="M45 95c-5-5 4-8 0-13-3-5 3-8 7-11-1 5 1 7 0 11-1 5 1 9-2 13Z"/></g>` },
    { box: [192, 74, 24, 28], loop: 'smoke', art: `<g fill="#d5c2c5" opacity=".38"><path d="M202 101c-5-5 3-8 1-13-2-4 3-7 8-9-3 5 0 7-1 11-1 5-1 8-4 11Z"/></g>` },
    lamp(230, 119, 25), lamp(310, 112, 20),
    { box: [0, 180, 270, 25], loop: 'shimmer', art: `<g fill="none" stroke="#ffc873" stroke-linecap="round" stroke-width="2.600"><path opacity=".8" d="M20 185h12m-9 6h13m-10 6h8m-5 7h9M66 184h11m-8 7h10m-7 7h7m68-14h13m-10 6h11m-9 7h9m-5 7h6"/></g>` },
    { box: [0, 180, 270, 25], loop: 'shimmer', art: `<g fill="none" stroke="#ffc873" stroke-linecap="round" stroke-width="2.600"><path opacity=".72" d="M100 185h13m-9 6h11m-10 7h8m70-13h14m-11 7h11m-8 6h7m31-14h15m-12 6h11m-10 7h12m-9 7h7"/></g>` },
    { box: [389, 4, 34, 20], loop: 'pennant', art: `<path fill="#d9644a" d="M389 12c10-5 17 4 31-1-7 4-10 6-13 11-6-3-12-1-18 1Z"/><path fill="#f6b078" d="M389 12c10-5 17 4 31-1l-6 4c-10 1-16-3-25 1Z"/>` },
    { box: [311, 80, 32, 30], loop: 'watch', art: `<g fill="none" transform="translate(327 110)">
    <path fill="#3e5b8c" stroke="#25283a" stroke-width="1.100" d="M-5.500 0c-1-6 1-12 5.500-12s6.500 6 5.500 12Z"/><path stroke="#f0ca78" stroke-width="1.200" stroke-linecap="round" d="M1.500-7.500v.1m0 3.400v.1"/>
    <path fill="#e98745" stroke="#25283a" stroke-width="1" stroke-linejoin="round" d="m-5-16-.5-7 4 2.500h3l4-2.500-.5 7c0 3-2 5-5 5s-5-2-5-5Z"/><path fill="#fff0d8" d="M0-14.500c2-2 4-1.500 5-1 0 3-2 4.500-4.500 4.500Z"/><circle cx="1.800" cy="-17" r=".9" fill="#1d2230"/>
    <path fill="#f8ead0" stroke="#25283a" stroke-width=".9" d="M-5-20.500c1-5 9-5 10 0Z"/><path fill="#25344e" d="M-5-21H6.500v2H-5Z"/>
    <path stroke="#c99448" stroke-width="2.200" stroke-linecap="round" d="m4-16 8-2"/><path stroke="#3e5b8c" stroke-width="2.800" stroke-linecap="round" d="m2-9 5-6"/>
    </g>` },
    { box: [427, 118, 32, 30], loop: 'work', art: `<g fill="none" transform="translate(443 148)">
    <path fill="#dca344" stroke="#25283a" stroke-width="1.100" d="M-5.500 0c-1-6 1-12 5.500-12s6.500 6 5.500 12Z"/><path fill="#a2b2bd" stroke="#25283a" stroke-width="1" stroke-linejoin="round" d="m-5-16-.5-7 4 2.500h3l4-2.500-.5 7c0 3-2 5-5 5s-5-2-5-5Z"/>
    <path fill="#f3eee0" d="M-4-14c2-2 4-1.500 5-1 0 3-1 4-2.500 4Z"/><circle cx="-1.800" cy="-17" r=".9" fill="#1d2230"/><path fill="#c25146" d="M-5-12.500c3 1.500 7 1.500 10 0v3c-3 1.500-7 1.500-10 0Z"/>
    <path stroke="#dca344" stroke-width="2.800" stroke-linecap="round" d="m-2-8-5 2"/><path fill="#f2dfb4" stroke="#6b4d3d" stroke-width=".9" d="m-14-9 7-1 1 6-7 1Z"/>
    </g>` },
    { box: [472, 115, 32, 30], loop: 'haul', art: `<g fill="none" transform="translate(488 145)">
    <path fill="#b9534a" stroke="#25283a" stroke-width="1.100" d="M-5.500 0c-1-6 1-12 5.500-12s6.500 6 5.500 12Z"/><path fill="#83b06d" stroke="#25283a" stroke-width="1" d="M-5.500-15c0-3 1-5 2.500-6 1-1.500 3-1 3 .5 1-1.500 3-1.500 3.500 0 1.500 1.500 2 3 2 5.500 0 2.500-2.500 4-5.500 4s-5.500-1.500-5.500-4Z"/>
    <circle cx="-2" cy="-18" r="1.100" fill="#1d2230"/><path stroke="#355a3b" stroke-width="1" stroke-linecap="round" d="M-4-14c2 1 4 1 6 0"/>
    <path fill="#f3d47d" d="M-5.500-19.500c2-5 9-5 11.500 0Z"/><path stroke="#b9534a" stroke-width="2.800" stroke-linecap="round" d="m-1-9-6-1"/>
    </g>` },
    { box: [233, 121, 32, 30], loop: 'shore', art: `<g fill="none" transform="translate(249 151)">
    <path stroke="#25283a" stroke-width="2.800" stroke-linecap="round" d="M-2-3v3m4-3v3"/><path fill="#5b9a83" stroke="#25283a" stroke-width="1.100" d="M-5.500-2c-1-6 1-11 5.500-11s6.500 5 5.500 11Z"/>
    <path fill="#bd623c" stroke="#25283a" stroke-width="1" stroke-linejoin="round" d="m-5-17-.5-7 4 2.500h3l4-2.500-.5 7c0 3-2 5-5 5s-5-2-5-5Z"/><path fill="#fff0d8" d="M0-15.500c2-2 4-1.500 5-1 0 3-2 4.500-4.500 4.500Z"/><circle cx="1.800" cy="-18" r=".9" fill="#1d2230"/><path fill="#e6bb63" d="M-5-13.500c3 1.500 7 1.500 10 0v3c-3 1.500-7 1.500-10 0Z"/>
    <path stroke="#5b9a83" stroke-width="2.800" stroke-linecap="round" d="m2-9 5 0"/><path stroke="#54372f" stroke-width="1" d="M8-9v3"/><circle cx="8" cy="-4" r="6" fill="#ffc56d" opacity=".34"/><path fill="#ffe8a6" stroke="#54372f" stroke-width=".9" d="M6-6h4v5H6Z"/>
    </g>` },
    { box: [320, 174, 230, 16], loop: 'wash', art: `<g fill="none" stroke="#f2e0c2" stroke-linecap="round"><path stroke-width="2.200" opacity=".85" d="M330 180c14-3 24 2 38 0s24 2 38 0 24 2 38 0 24 2 38 0 14-1 22 0"/><path stroke-width="1.700" opacity=".55" d="M346 185h30m22 1h38m26-1h28m66 10h18m-22 3h12"/></g>` },
    { box: [30, 178, 690, 30], loop: 'mid', art: `<g fill="none" stroke-linecap="round" stroke-width="2.200">
    <path stroke="#78a5aa" opacity=".62" d="M282 188c14-3 25-2 38 0m72 5c18-4 34-3 50 0m66-2c14-3 26-2 40 0m46-10c16-3 30-2 46 0m24 5c12-2 20-2 30 0"/>
    <path stroke="${c('#0f2a39', '#2f6f7c')}" opacity=".68" d="M302 193c16 3 34 3 50 0m102 5c18 3 36 3 54 0m94-9c16 3 32 3 46 0M40 201c18 3 34 3 50 0"/>
    <path stroke="#ffcf96" opacity=".62" d="M546 183h12m22 3h30m-20 6h38m-52 7h26"/>
    </g>` },
    { box: [40, 200, 580, 24], loop: 'near', art: `<g fill="none" stroke-linecap="round" stroke-width="3">
    <path stroke="${c('#568791', '#8cc4c6')}" opacity=".6" d="M54 210c22-5 44-4 66 0m62-2c24-5 48-4 74 0m56 2c26-5 54-4 80 0m46-4c24-5 48-4 72 0"/>
    <path stroke="${c('#0d2230', '#2c6a78')}" opacity=".65" d="M116 215c26 4 52 4 76 0m70 0c28 4 56 4 82 0m62-1c30 5 60 4 88 0"/>
    </g>` },
    { on: 'tall', ...still(`
    <path fill="${c('#0c2030', '#2c6470')}" opacity=".55" d="M602 203c24 6 58 6 80 0l-8 7h-62Z"/><path fill="#7a4738" stroke="#182532" stroke-width="1.600" stroke-linejoin="round" d="M600 188c24 7 58 6 84-2-4 11-10 18-18 20h-46c-10-3-17-9-20-18Z"/><path fill="#d99a63" d="M600 188c24 7 58 6 84-2l-2 5c-24 7-56 8-80 1Z"/><path stroke="#e7bd85" stroke-width="2.200" stroke-linecap="round" d="m628 191-20-12m44 13 24-15"/><path fill="#d99a63" d="m604 174 9 6-2 3-10-6Zm76 0-9 5 2 4 10-6Z"/>
    <path fill="${c('#0d202c', '#2f6259')}" d="M622 220c12-8 24-5 34-11 14-7 24-1 34-8 10-6 20-6 30-8v27ZM0 206c14-4 22 1 32 4 12 3 18 5 26 10H0Z"/>
    <path stroke="${c('#24505a', '#4d8a74')}" stroke-width="2.200" stroke-linecap="round" d="M690 205c0-9-3-14-7-19m11 17c1-11 4-18 9-24m-2 23c3-9 7-14 13-17M8 208c0-8-2-13-5-17m10 18c1-8 4-13 8-17m-1 20c3-5 7-8 12-10"/><path stroke="${c('#66867d', '#8db593')}" stroke-width="1.700" stroke-linecap="round" d="M650 212c10-5 18-3 26-7m14-4c8-3 14-4 22-5"/>`) },
  ]
  return short ? strip(parts) : { w: 720, h: 220, pieces: parts.filter(p => p.on !== 'strip') }
}
