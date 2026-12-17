// Resolve only the loaded static fixture. Never open paths supplied by a specimen.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const value = p => /url\s*\(/i.test(p.value) ? '[asset omitted]' : p.value.slice(0, 160)
const properties = {
  contrast: ['color', 'background-color', 'background'],
  'ui-mono': ['font-family', 'font'],
  'small-type': ['font-size', 'font'],
  'line-height': ['line-height', 'font'],
  'target-size': ['width', 'height', 'padding', 'min-width', 'min-height'],
  clipping: ['overflow', 'overflow-x', 'overflow-y', 'max-width', 'max-height'],
}
function unique(source, token) {
  const i = token ? source.indexOf(token) : -1
  if (i < 0 || source.indexOf(token, i + 1) !== -1) return null
  const lines = source.slice(0, i).split('\n')
  return { line: lines.length, column: lines.at(-1).length + 1 }
}

// CDP ranges point at matching authored declarations, not necessarily cascade winners.
async function trace(page, html, journey, findings) {
  const refs = new Map()
  if (!findings.length) return refs
  const session = await page.context().newCDPSession(page)
  const sheets = new Map()
  session.on('CSS.styleSheetAdded', ({ header }) => sheets.set(header.styleSheetId, header))
  const css = (journey ? readFileSync(join(__dirname, '../../design/theme.css'), 'utf8') : html).split('\n')
  const renderer = journey && readFileSync(join(__dirname, '../../components/journey.ts'), 'utf8')
  try {
    await session.send('DOM.enable')
    await session.send('CSS.enable')
    const { root } = await session.send('DOM.getDocument')
    const targets = [...new Set(findings.map(f => f.at))].slice(0, 64)
    for (const at of targets) {
      const node = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: at })
      if (!node.nodeId) continue
      const tag = await page.locator('css=' + at).first().evaluate(el => {
        const copy = el.cloneNode(false)
        const html = copy.outerHTML
        const close = '</' + el.localName + '>'
        return html.endsWith(close) ? html.slice(0, -close.length) : html
      })
      const location = unique(renderer || html, tag)
      const ref = {}
      if (location) ref.markup = { file: journey ? 'workspace/components/journey.ts' : 'INPUT', ...location }
      const wanted = new Set(findings.filter(f => f.at === at).flatMap(f => properties[f.rule] || []))
      if (wanted.size) {
        const styles = await session.send('CSS.getMatchedStylesForNode', { nodeId: node.nodeId })
        const matches = []
        for (const p of styles.inlineStyle?.cssProperties || []) {
          if (p.range && wanted.has(p.name) && !p.disabled && p.parsedOk !== false)
            matches.push({ selector: 'inline', property: p.name, value: value(p), ...ref.markup })
        }
        for (const { rule } of [...(styles.matchedCSSRules || [])].reverse()) {
          const header = sheets.get(rule.styleSheetId)
          if (!header?.isInline || rule.origin !== 'regular') continue
          for (const p of rule.style.cssProperties) {
            if (!p.range || !wanted.has(p.name) || p.disabled || p.parsedOk === false) continue
            const line = 1 + p.range.startLine + (journey ? 0 : header.startLine)
            const column = 1 + p.range.startColumn + (!journey && !p.range.startLine ? header.startColumn : 0)
            if (!css[line - 1]?.slice(column - 1).startsWith(p.name)) continue
            matches.push({
              file: journey ? 'workspace/design/theme.css' : 'INPUT', line, column,
              selector: rule.selectorList.text.slice(0, 200), property: p.name, value: value(p),
            })
          }
        }
        if (matches.length) ref.matched = matches.slice(0, 6)
      }
      if (Object.keys(ref).length) refs.set(at, ref)
    }
  } finally {
    await session.detach()
  }
  return refs
}
module.exports = { trace }
