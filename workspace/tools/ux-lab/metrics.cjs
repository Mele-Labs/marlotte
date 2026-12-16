// This function is also usable with page.evaluate() on an already mounted, synthetic fixture.
// Collect geometry and numeric features, never text, account IDs or form values.
function measure() {
  const style = (el) => getComputedStyle(el)
  const path = (el) => {
    const parts = []
    for (; el && el !== document.body; el = el.parentElement) {
      parts.unshift(el.localName + ':nth-child(' + (1 + [...el.parentNode.children].indexOf(el)) + ')')
    }
    return 'body' + (parts.length ? ' > ' + parts.join(' > ') : '')
  }
  const rgb = (color) => {
    if (!/^rgb\(\d+, \d+, \d+\)$/.test(color)) return null
    return color.match(/\d+/g).map(Number)
  }
  function background(el) {
    let bg
    for (; el; el = el.parentElement) {
      const s = style(el)
      if (+s.opacity !== 1 || s.filter !== 'none' || s.mixBlendMode !== 'normal') return null
      if (!bg) {
        if (s.backgroundImage !== 'none') return null
        if (s.backgroundColor === 'rgba(0, 0, 0, 0)') continue
        bg = rgb(s.backgroundColor)
        if (!bg) return null
      }
    }
    return bg || null
  }
  const boxes = []
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(),
      s = style(el)
    if (s.visibility !== 'visible' || !el.checkVisibility({ opacityProperty: true })) continue
    if ((!r.width || !r.height) && !el.matches('img')) continue
    const control = el.matches(
      'button,summary,a[href],input,select,textarea,[role=button],[role=tab],[role=link]',
    )
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.nodeValue)
      .join(' ')
      .trim()
    const clipped = (axis) => {
      const x = axis === 'X'
      return (
        ['hidden', 'clip'].includes(s['overflow' + axis]) &&
        (x
          ? el.clientWidth && el.scrollWidth > el.clientWidth + 1
          : el.clientHeight && el.scrollHeight > el.clientHeight + 1)
      )
    }
    const hasText = !!text && !el.matches('textarea,script,style,option')
    const box = {
      at: path(el),
      rect: [r.x, r.y, r.width, r.height],
      control,
      clipped: !!(clipped('X') || clipped('Y')),
      missingAlt: el.matches('img:not([alt])'),
      brokenImage: el.matches('img') && !el.naturalWidth,
      positiveTabIndex: el.tabIndex > 0,
      heading: el.matches('h1,h2,h3,h4,h5,h6') ? +el.tagName[1] : 0,
    }
    const id = el.dataset.componentId || el.dataset.component
    const origin = el.closest('[data-ux-source]')?.dataset.uxSource
    if (origin && origin.length <= 240) box.origin = origin
    const role =
      el.getAttribute('role') || (el.matches('input[type=checkbox]') ? 'checkbox' : el.localName)
    const candidate = el.matches('.nav')
      ? 'nav-row'
      : el.matches('header')
        ? 'top-bar'
        : el.matches('nav')
          ? 'sidebar-shell'
          : el.matches('.journey article')
            ? 'plan-step-row'
            : ''
    if (id || candidate || control || role === 'switch')
      box.component = { id, role, candidate, state: el.dataset.componentState }
    if (hasText) {
      const words = text.split(/\s+/)
      box.type = {
        family: s.fontFamily,
        size: parseFloat(s.fontSize),
        weight: Number(s.fontWeight),
        line: parseFloat(s.lineHeight) || null,
        ink: rgb(s.color),
        paper: background(el),
        literal: !!el.closest('code,pre,kbd,samp'),
        prose: el.matches('p,li,blockquote'),
        upper: /[A-Z]{4}/.test(text) && !/[a-z]/.test(text),
        words: words.length,
        longest: Math.max(...text.split(/[.!?]+/).map((t) => t.trim().split(/\s+/).length)),
      }
    }
    boxes.push(box)
  }
  return {
    viewport: [innerWidth, innerHeight],
    overflow: document.documentElement.scrollWidth - innerWidth,
    language: !!document.documentElement.lang,
    boxes,
  }
}
const luminance = (values) =>
  values
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
function audit(m, rules = {}) {
  const {
    minTargetPx = 24,
    minTextPx = 12,
    maxSentenceWords = 30,
    contrast = 4.5,
    largeContrast = 3,
  } = rules
  const findings = [],
    fonts = new Set()
  const flag = (rule, at, detail, level = 'review') => findings.push({ rule, level, at, detail })
  if (!Array.isArray(m.boxes) || !m.boxes.length)
    throw Error('No measurable elements. Supply a populated static capture.')
  if (
    !Array.isArray(m.viewport) ||
    m.viewport.length !== 2 ||
    !m.viewport.every((v) => Number.isFinite(v) && v > 0) ||
    !Number.isFinite(m.overflow) ||
    typeof m.language !== 'boolean'
  )
    throw Error('Invalid snapshot metadata')
  if (!m.language) flag('language', 'html', 'Declare the document language.')
  if (m.overflow > 1) flag('viewport', 'html', m.overflow + ' px of horizontal overflow', 'failure')
  let heading = 0,
    checked = 0,
    unknown = 0,
    words = 0
  for (const b of m.boxes) {
    const {
      at,
      rect: [, , w, h],
      type: t,
    } = b
    if (typeof at !== 'string' || b.rect.length !== 4 || !b.rect.every(Number.isFinite))
      throw Error('Invalid element measurement')
    if (b.missingAlt) flag('image-alt', at, 'Missing alt attribute. Mark decorative images explicitly.')
    if (b.brokenImage) flag('image-load', at, 'Image did not load in this capture.')
    if (b.clipped) flag('clipping', at, 'Content exceeds clipped bounds. Check full access.')
    if (b.positiveTabIndex) flag('focus-order', at, 'Positive tabindex changes keyboard order.')
    if (b.control && Math.min(w, h) < minTargetPx)
      flag('target-size', at, 'Target below ' + minTargetPx + ' CSS px. Check spacing and alternatives.')
    if (b.heading) {
      if (b.heading > heading + 1) flag('heading-order', at, 'Heading level jumps to ' + b.heading + '.')
      heading = b.heading
    }
    if (!t) continue
    fonts.add(t.family + ' / ' + t.size + 'px / ' + t.weight)
    if (t.size < minTextPx) flag('small-type', at, t.size + ' px. Inspect legibility.')
    if (t.upper && b.heading && !t.literal)
      flag('heading-case', at, 'Check sentence case or an acronym exception.')
    if (!t.literal && /^(monospace|ui-monospace|["\x27]?(menlo|sf mono|courier))/i.test(t.family))
      flag('ui-mono', at, 'Check whether this is literal technical content.')
    if (t.prose && !t.literal) {
      words += t.words
      if (t.longest > maxSentenceWords)
        flag(
          'sentence-length',
          at,
          t.longest + ' words in a sentence candidate. Check for a simpler instruction.',
        )
      if (t.line && t.line < t.size * 1.2 && t.words > 12)
        flag('line-height', at, 'Check dense multiline text.')
    }
    if (!t.ink || !t.paper) {
      unknown++
      continue
    }
    const [a, bg] = [luminance(t.ink), luminance(t.paper)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (bg + 0.05)
    const min = t.size >= 24 || (t.weight >= 700 && t.size >= 56 / 3) ? largeContrast : contrast
    checked++
    if (ratio < min)
      flag(
        'contrast',
        at,
        ratio.toFixed(3) + ':1 below ' + min + ':1 on estimated solid background. Confirm actual paint.',
      )
  }
  for (const item of m.unnamed || [])
    flag('accessible-name', item, 'Control has no name in the browser accessibility tree.', 'failure')
  return {
    elements: m.boxes.length,
    words,
    fonts: [...fonts].sort(),
    renderedFonts: m.renderedFonts,
    contrast: { checked, unknown },
    accessibility: m.unnamed ? 'Browser names checked' : 'Browser names unavailable',
    findings,
  }
}
module.exports = { measure, audit }
