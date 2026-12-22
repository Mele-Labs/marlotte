// Original small-scale illustration for the plan chart. The two ivory sails
// and the teal wave echo the Ship emblem. Coordinates are relative to the wake.
const cutter = `<g data-cutter stroke-linejoin="round" stroke-linecap="round">
  <ellipse rx="57" ry="5" fill="#092334" opacity=".72"/>
  <g fill="none" stroke-width="1.6">
    <path stroke="#6dc5c3" d="M-76 1q16 -3 29 0t29 1M-39 6h23m5 0h27m7 -1h16M-26 11h26m5 0h14" opacity=".8"/>
    <path stroke="#ffc27b" d="M15 2h31M-18 4H1m6 4h17M-5 14H7m-12 4H2" opacity=".76"/>
  </g>
  <g fill="none" stroke="#3a2932">
    <path stroke-width="2.3" d="M-4 -96L-2 -12M-29 -66L-28 -12M20 -12L58 -27"/>
    <path d="M-46 -15L-29 -65L-4 -89L51 -24M-4 -89L-40 -11M-28 -58L-7 -17" opacity=".9"/>
    <path stroke-width="2" d="M-4 -75L-26 -56M-3 -22L-37 -25"/>
  </g>
  <path d="M-4 -96C-13 -101 -18 -91 -31 -96Q-28 -91 -21 -91L-26 -86C-16 -85 -12 -94 -4 -90Z" fill="#ed6244" stroke="#743e39"/>
  <path d="M-5 -96Q-11 -98 -20 -94" stroke="#ffbc65" fill="none"/>
  <circle cx="-4" cy="-97" r="1.6" fill="#ffd687"/>
  <path d="M-31 -61Q-38 -38 -51 -27Q-42 -30 -31 -25Z" fill="url(#canvas-sail)" stroke="#593d39"/>
  <path d="M-30 -63L-45 -30L-39 -32Z" fill="#ffcf85"/>
  <path d="M-6 -82Q-17 -72 -25 -60Q-24 -40 -40 -24Q-22 -29 -5 -21Q-11 -50 -6 -82Z" fill="url(#canvas-sail)" stroke="#673f38"/>
  <path d="M-6 -81Q-16 -59 -10 -24L-5 -21Q-11 -48 -6 -81M-35 -26Q-22 -33 -8 -28L-6 -22Q-23 -29 -35 -26" fill="#cc8459" opacity=".66"/>
  <path d="M-1 -87Q15 -59 37 -25Q18 -30 1 -19Q7 -49 -1 -87Z" fill="url(#canvas-sail)" stroke="#674139"/>
  <path d="M3 -73Q13 -48 7 -26L1 -20Q6 -43 3 -73M8 -28Q17 -35 32 -31L37 -25Q19 -30 6 -22" fill="#bd7852" opacity=".62"/>
  <path d="M7 -76Q23 -54 48 -28L40 -26Z" fill="#ffe6ae" stroke="#805043"/>
  <g fill="none" stroke="#ae703e" stroke-width=".7" opacity=".7">
    <path d="M-23 -54Q-13 -57 -8 -52M-28 -40Q-19 -43 -8 -39M4 -59Q10 -63 16 -58M4 -43Q12 -48 25 -42"/>
  </g>
  <path d="M-24 -34L-16 -50L-17 -36L-11 -45L-12 -34Q-17 -38 -24 -34" fill="#207e83"/>
  <path d="M-41 -15V-24H-21L-17 -14" fill="#a85b38" stroke="#402934" stroke-width="1.5"/>
  <path d="M-44 -24L-40 -28L-22 -27L-18 -23Z" fill="#264354" stroke="#102939"/>
  <path d="M-38 -21h4v4h-4zM-31 -21h4v4h-4zM-24 -21h3v4h-3z" fill="#ffcf74"/>
  <path d="M-49 -18Q-13 -9 46 -22Q34 -2 18 0L-29 -1Q-43 -3 -49 -18Z" fill="url(#teal-hull)" stroke="#0c2130" stroke-width="2"/>
  <path d="M-48 -18Q-10 -10 46 -22L42 -17Q-7 -6 -46 -14Z" fill="#e69b52"/>
  <path d="M-45 -17Q-5 -10 45 -22M-39 -7Q-7 -1 33 -11" stroke="#ffdb89" stroke-width="1.3" fill="none"/>
  <path d="M-33 -11h17m7 0h14m6 -1h11" stroke="#0c2835" stroke-width="2" stroke-dasharray="2 5"/>
  <path d="M-68 -3Q-54 -1 -48 -5Q-39 -1 -28 -2L-9 1Q-33 4 -68 -3M10 0Q31 -1 40 -9L37 -5L49 -8Q41 -2 28 0L24 2Z" fill="#c3f5eb"/>
  <path d="M-59 3Q-46 6 -32 4M22 3Q44 2 53 -4" stroke="#65c5bc" stroke-width="2" fill="none"/>
</g>`


// A chart for a short, ordered plan. The markers have the same horizontal
// positions as the step links below. A boat means running, never percent complete.
export function chart(steps: string[], surface: 'home' | 'voyage' = 'home'): string {
  const n = steps.length
  if (n < 2 || n > 6) return ''
  const x = (i: number) => (i + .5) * 960 / n
  const y = (i: number) => [140, 117, 142, 121, 146, 115][i]
  const line = steps.map((_, i) => i ? `C${x(i-1)+75} ${y(i-1)} ${x(i)-75} ${y(i)} ${x(i)} ${y(i)}` : `M${x(i)} ${y(i)}`).join(' ')
  const markers = steps.map((s, i) => {
    const done = s === 'done'
    const boat = s === 'running'
    return `<g transform="translate(${x(i)} ${y(i)})">
      <path d="M0 8V${174-y(i)}" stroke="currentColor" stroke-opacity=".4" stroke-dasharray="2 5"/>
      ${boat ? cutter : `<circle r="11" fill="#12283c" stroke="${done ? '#92eddb' : '#dbe9ed'}" stroke-width="2" ${s === 'reported' ? 'stroke-dasharray="4 3"' : ''}/>
        ${done ? '<path d="M-5 0L-1 4L6 -4" fill="none" stroke="#92eddb" stroke-width="3"/>' : ''}`}</g>`
  }).join('')
  const trees = Array.from({ length: 26 }, (_, i) => {
    const h = 9 + (i * 17 % 23)
    return `<path transform="translate(${i < 13 ? i*7 : 960-(i-13)*7} ${95 - (13-i%13)*1.8})" d="M0 -${h}L-6 -8H-3L-9 2H9L3 -8H6Z"/>`
  }).join('')
  const glints = Array.from({length: 58}, (_,i) => `<path d="M${i*137%948} ${100+i*19%69}h${6+i*11%27}"/>`).join('')
  return `<div data-chart><svg viewBox="0 0 960 174" width="960" height="174" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="canvas-sail"><stop stop-color="#e8a262"/><stop offset=".4" stop-color="#fff0c4"/><stop offset=".85" stop-color="#fff8e6"/><stop offset="1" stop-color="#f7be79"/></linearGradient>
      <linearGradient id="teal-hull" x2=".1" y2="1"><stop stop-color="#153147"/><stop offset=".65" stop-color="#21898c"/><stop offset="1" stop-color="#103350"/></linearGradient>
      <linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#142944"/><stop offset=".44" stop-color="#374777"/><stop offset=".82" stop-color="#b27980"/><stop offset="1" stop-color="#ffc476"/></linearGradient>
      <radialGradient id="afterglow" cx=".66" cy=".86" r=".55"><stop stop-color="#ffde93"/><stop offset=".28" stop-color="#fc8a58" stop-opacity=".85"/><stop offset="1" stop-color="#fc8652" stop-opacity="0"/></radialGradient>
      <linearGradient id="inlet" x2="0" y2="1"><stop stop-color="#5b889e"/><stop offset=".4" stop-color="#22546f"/><stop offset="1" stop-color="#0b263c"/></linearGradient>
    </defs>
    <path fill="url(#dusk)" d="M0 0H960V98H0Z"/>
    <path fill="url(#afterglow)" d="M0 0H960V98H0Z"/>
    <g fill="#f6c496" opacity=".85"><circle cx="97" cy="19" r="1"/><circle cx="172" cy="44" r="1"/><circle cx="305" cy="13" r="1"/><circle cx="198" cy="24" r=".7"/><circle cx="852" cy="33" r="1"/></g>
    <path fill="#fc8f6d" opacity=".72" d="M390 68Q455 64 463 55Q483 45 491 52Q523 47 528 56L559 60L478 59ZM722 42Q767 32 780 22Q795 16 802 21Q845 12 868 14L809 22L788 29Z"/>
    <path fill="#fdb376" d="M488 74L545 65L610 67L536 69ZM676 61L763 48L792 50L728 55Z"/>
    <circle cx="635" cy="79" r="22" fill="#fff1ba"/>
    <path fill="#575176" d="M0 95V25L99 52L155 36L238 77L307 48L341 70L369 57L451 91L527 81L593 95L652 93L704 77L741 85L841 33L879 56L960 23V96Z"/>
    <path fill="#e69778" d="M307 48L341 70L315 61L319 69ZM369 57L451 91L399 75L386 76ZM841 33L821 54L807 56L774 73Z"/>
    <path fill="#243e5b" d="M0 98V34L73 48L113 71L166 61L202 76L274 72L315 84L475 95L558 97ZM960 97V26L890 66L814 58L767 86L704 92L658 97Z"/>
    <path fill="url(#inlet)" d="M0 96H960V174H0Z"/>
    <path fill="#efa476" opacity=".84" d="M564 96H710L645 100L673 103L619 104L584 101L631 99ZM619 108H654L624 110L660 113H602L635 111ZM597 120H645L616 122ZM628 128H667L638 130ZM609 139H638L619 141Z"/>
    <g fill="#11273c">${trees}<path d="M0 48L95 87L161 102L0 112ZM960 60L885 90L841 99L778 104L960 114Z"/></g>
    <g fill="none" stroke="#cef1f4" stroke-opacity=".27">${glints}</g>
    <g fill="none" stroke="#243047" stroke-width="1.6"><path d="M557 42q6 -6 12 0q5 -7 12 -4M590 29q4 -4 8 0q4 -5 9 -3M543 38q3 -3 6 0q3 -4 7 -2"/></g>
    <path d="${line}" stroke="#e6f6f2" fill="none" stroke-width="2" stroke-dasharray="5 6" opacity=".65"/>${markers}
  </svg></div>`.replaceAll('id="', 'id="' + surface + '-').replaceAll('url(#', 'url(#' + surface + '-')
}
