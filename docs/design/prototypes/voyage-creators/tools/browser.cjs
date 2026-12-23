'use strict'
// Opens the prototype from file:// in headless Chromium. Never shows a window. Uses a Playwright already on this Mac;
// set PW_MODULE to its folder and PW_CHROME to a headless Chromium. Nothing is installed.
const path = require('node:path'), url = require('node:url')
const page = url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href
async function open({ width = 1440, height = 900, scale = 1, reduced = false, hash = '', video } = {}) {
  const { chromium } = require(process.env.PW_MODULE || 'playwright')
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROME || undefined })
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: reduced ? 'reduce' : 'no-preference', acceptDownloads: true, ...(video ? { recordVideo: { dir: video, size: { width, height } } } : {}) })
  const p = await context.newPage(), problems = []
  p.on('console', (m) => { if (/error|warning/.test(m.type())) problems.push(m.text()) })
  p.on('pageerror', (e) => problems.push(e.message))
  p.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push('network ' + r.url()) })
  await p.goto(page + (hash ? '#' + hash : ''))
  await p.waitForSelector('main > *')
  const k = (name) => p.locator(`[data-k="${name}"]`)
  const choose = (name, value) => p.selectOption(`[data-sel=${name}]`, value)
  return { p, k, choose, problems, context, close: () => browser.close() }
}
module.exports = { open }
