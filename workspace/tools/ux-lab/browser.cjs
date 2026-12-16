const { homedir } = require('node:os')
const assert = require('node:assert/strict')
const { measure } = require('./metrics.cjs')
const home = homedir()
async function launch() {
  const pw = process.env.PW_MODULE || home + '/.npm/_npx/9833c18b2d85bc59/node_modules/playwright'
  assert.equal(require(pw + '/package.json').version, '1.66.0-alpha-2026-12-10')
  return require(pw).chromium.launch({
    chromiumSandbox: true,
    executablePath:
      process.env.UX_CHROMIUM ||
      home +
        '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    args: ['--disable-background-networking'],
  })
}
// Only the pinned, synthetic regression fixture may opt in to scripts. The CLI never does.
async function specimen(
  browser,
  html,
  width,
  theme,
  trustedFixture = false,
  scheme = theme === 'midnight' ? 'dark' : 'light',
) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    offline: true,
    colorScheme: scheme,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: false,
  })
  page.setDefaultTimeout(6000)
  let served = false
  const address = 'https://specimen.invalid/'
  const csp =
    "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;" +
    (trustedFixture ? " script-src 'unsafe-inline'" : '')
  await page.route('**/*', (route) => {
    if (served || route.request().url() !== address) return route.abort()
    served = true
    return route.fulfill({
      body: html,
      contentType: 'text/html; charset=utf-8',
      headers: { 'Content-Security-Policy': csp },
    })
  })
  await page.goto(address)
  if (!trustedFixture)
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t
    }, theme)
  await page.mouse.move(0, 0)
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  if (page.url() !== address) throw Error('Snapshot navigated away')
  return page
}
async function snapshot(page) {
  const m = await page.evaluate(measure)
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('DOM.enable')
    await session.send('CSS.enable')
    const { root } = await session.send('DOM.getDocument')
    const { nodes } = await session.send('Accessibility.getFullAXTree')
    const controls = new Set([
      'button',
      'link',
      'checkbox',
      'textbox',
      'radio',
      'combobox',
      'tab',
      'switch',
      'slider',
      'DisclosureTriangle',
    ])
    const unnamed = nodes.filter(
      (n) => !n.ignored && controls.has(n.role?.value) && !n.name?.value?.trim(),
    )
    m.unnamed = []
    for (const n of unnamed) {
      let at = n.role.value
      if (n.backendDOMNodeId) {
        const { object } = await session.send('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId })
        const { result } = await session.send('Runtime.callFunctionOn', {
          objectId: object.objectId,
          functionDeclaration: `function(){let el=this,p=[];while(el&&el.parentElement){p.unshift(el.localName+':nth-child('+(1+[...el.parentNode.children].indexOf(el))+')');el=el.parentElement}return p.join(' > ')}`,
        })
        at = result.value.replace(/^body:nth-child\(\d+\)/, 'body')
      }
      m.unnamed.push(at)
    }
    const { nodeIds } = await session.send('DOM.querySelectorAll', {
      nodeId: root.nodeId,
      selector: 'body,body *',
    })
    const fonts = new Set()
    for (let i = 0; i < nodeIds.length; i += 32) {
      await Promise.all(
        nodeIds.slice(i, i + 32).map(async (nodeId) => {
          const { fonts: used } = await session.send('CSS.getPlatformFontsForNode', { nodeId })
          for (const f of used) if (f.glyphCount) fonts.add(f.familyName)
        }),
      )
    }
    m.renderedFonts = [...fonts].sort()
    return m
  } finally {
    await session.detach()
  }
}
module.exports = { launch, specimen, snapshot }
