// Usage: node run.cjs OUTPUT INPUT [BASELINE.png]
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { inspect, unpack } = require('./web.cjs')
const { trace } = require('./trace.cjs')
const { evidence, actions } = require('./actions.cjs')
const { library, sidecar, detect } = require('./components.cjs')
const { board } = require('./board.cjs')
const { launch, specimen, snapshot } = require('./browser.cjs')
const { decode, pixels } = require('./pixels.cjs')
const { example, renderer, read } = require('./journey.test.cjs')
const sha = (data) => createHash('sha256').update(data).digest('hex')
const json = (data) => JSON.stringify(data, null, 2) + '\n'
const save = (dir, name, data) =>
  fs.writeFileSync(path.join(dir, name), data, { flag: 'wx', mode: 0o600 })

async function run(out, input, baseline, mapFile, complete = summary => console.log(summary)) {
  if (baseline === '--map') {
    if (!mapFile) throw Error('Missing region map')
    baseline = undefined
  }
  const lib = library(process.env.UX_LIBRARY)
  if (!out || !input)
    throw Error(
      'Usage: node run.cjs NEW_DIRECTORY journey|FILE.html|FILE.png|FILE.json|CLIP.mp4|CLIP.mov|CLIP.webm [BASELINE.png | --map FILE.json]',
    )
  if (mapFile && !input.toLowerCase().endsWith('.png'))
    throw Error('Only PNG captures support a component map')
  const kind = input === 'journey' ? input : path.extname(input).slice(1).toLowerCase()
  const video = ['mov', 'mp4', 'webm'].includes(kind)
  if ((!video && !['journey', 'html', 'png', 'json'].includes(kind)) || (baseline && kind !== 'png'))
    throw Error(
      'Expected journey, static HTML, PNG (optional baseline), a measured JSON snapshot or local video',
    )
  if (kind === 'journey' && lib.ship !== 'Marlotte')
    throw Error('Use your own specimen with a custom Ship')
  if (video && fs.statSync(input).size > 256 * 1024 * 1024) throw Error('Use a clip under 256 MiB')
  const source = kind === 'journey' ? null : fs.readFileSync(input)
  const report = {
    version: 1,
    kind,
    ship: lib.ship,
    revision: lib.revision,
    authority: lib.authority,
    platform: process.platform + '-' + process.arch,
    node: process.version,
    source: source
      ? sha(source)
      : sha(read('components/journey.ts') + read('design/ui.ts') + read('design/theme.css')),
    library: lib.hash,
    tools: sha(
      [
        'run.cjs',
        'actions.cjs',
        'trace.cjs',
        'web.cjs',
        'metrics.cjs',
        'browser.cjs',
        'pixels.cjs',
        'components.cjs',
        'board.cjs',
        'journey.test.cjs',
        'profile.cjs',
        'video.cjs',
      ]
        .map((file) => fs.readFileSync(path.join(__dirname, file), 'utf8'))
        .join('\n'),
    ),
    cases: [],
    limits: [
      'No automatic UX approval. Inspect composition, interaction, continuity and assistive technology separately.',
    ],
  }
  fs.mkdirSync(out, { mode: 0o700 })
  if (video) {
    require('./video.cjs').video(out, input, lib, report, save)
  } else if (kind === 'png') {
    const base = baseline && fs.readFileSync(baseline)
    if (base) report.baseline = sha(base)
    const im = decode(source)
    const mapBytes = mapFile && fs.readFileSync(mapFile)
    const map = mapBytes && JSON.parse(mapBytes)
    if (mapBytes) report.map = sha(mapBytes)
    let measured
    if (map?.boxes) {
      if (map.image !== report.source || map.viewport?.[0] !== im.width || map.viewport?.[1] !== im.height)
        throw Error('Measurements do not match this PNG and viewport')
      measured = inspect(map, lib)
      evidence(measured, map, lib)
    }
    const pins = measured?.annotations ?? (map ? sidecar(map, source, lib) : detect(im, lib))
    const result = pixels(im, base && decode(base))
    if (result.bounds) {
      const [l, t, r, b] = result.bounds
      pins.unshift({
        kind: 'review',
        label: 'Changed pixels',
        source: 'Baseline comparison',
        description: result.findings.at(-1).detail,
        rect: [l, t, r - l + 1, b - t + 1],
      })
    }
    for (const p of pins) {
      const [x, y, w, h] = p.rect
      if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > im.width || y + h > im.height)
        throw Error('Region outside screenshot')
    }
    save(
      out,
      'board.html',
      board(source, im.width, im.height, pins, map?.title || 'Screenshot review', lib.hash, lib.ship),
    )
    report.cases.push({ id: 'image', ...result, ...measured, board: 'board.html', annotations: pins,
      findings: result.findings.concat(measured?.findings || []) })
    report.limits.push(measured
      ? 'Replayed supplied DOM measurements bound to the PNG. Verify source claims and actual paint.'
      : 'Pixels only. Fonts, semantics, text, contrast and behavior are unmeasured.')
  } else {
    report.limits.push(
      'Board highlights cover fully visible regions. Review the report for clipped or offscreen controls. Solid CSS color estimates only. Images, overlays, pseudo-elements and compositing need visual inspection. Reading and sizing prompts are heuristics.',
    )
    if (kind === 'json') {
      const data = JSON.parse(source)
      const result = inspect(data, lib)
      evidence(result, data, lib)
      if (data.png) {
        const png = unpack(data)
        save(
          out,
          'snapshot.html',
          board(png, ...data.viewport, result.annotations, 'Web app capture', lib.hash, lib.ship),
        )
        result.board = 'snapshot.html'
        result.image = data.image
      }
      report.cases.push({ id: 'snapshot', viewport: data.viewport, ...result })
      report.limits.push('Replayed supplied measurements. No new browser or image check.')
    } else {
      const browser = await launch()
      report.browser = browser.version()
      report.limits.push(
        'Static Chromium rendering, offline, reduced motion, 1×, UTC. Scripts and external resources blocked. Theme requests depend on the specimen CSS. No native app validation.',
      )
      try {
        const cases = []
        if (kind === 'journey') {
          const { buildHTML } = await renderer()
          for (const phase of ['assigned', 'granted', 'returned']) {
            const s = example(phase)
            s.artifacts = [
              {
                title: 'Review notes',
                revision: '1',
                worker: 'architecture',
                kind: 'text',
                status: 'intact',
                attempt: '1',
                manifest: 'sample',
                index: 0,
                files: [],
                candidate: 'sample',
              },
            ]
            Object.assign(s.build.followup, {
              reason: 'A hash gives each original a stable reference before comparison.',
              summary: 'Calculated a hash for the review notes.',
              files: [{ name: 'review.md', bytes: 512, sha256: 'b'.repeat(64) }],
              evidence: [{ name: 'Hashes', text: 'Sample output', sha256: 'c'.repeat(64) }],
              dispatchId: phase === 'returned' ? 'sample-run' : undefined,
              grantId: phase === 'assigned' ? undefined : 'sample-grant',
              expiresAt: phase === 'assigned' ? undefined : 1900000000000,
            })
            const html =
              '<!doctype html><html lang="en"><meta charset="utf-8"><style>' +
              read('design/theme.css') +
              '</style><body><main-host class="development" style="--scale:1"><main><section class="journey">' +
              buildHTML(s) +
              '</section></main></main-host></body></html>'
            cases.push([phase, html])
          }
        } else cases.push(['page', source.toString()])
        for (const [name, html] of cases)
          for (const { id: theme, scheme } of lib.themes)
            for (const width of lib.widths) {
              const id = [name, theme, width].join('-')
              const page = await specimen(browser, html, width, theme, false, scheme)
              try {
                if (kind === 'journey')
                  await page
                    .locator('[data-followup]')
                    .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
                const m = await snapshot(page)
                const shot = await page.screenshot({ animations: 'disabled' })
                const result = inspect(m, lib)
                evidence(result, m, lib, await trace(page, html, kind === 'journey', result.findings))
                m.image = sha(shot)
                const boxes = new Map(m.boxes.map(b => [b.at, b]))
                for (const { at, evidence: proof } of result.findings) {
                  const box = boxes.get(at)
                  const ref = proof.matched?.find(d => d.file) || proof.markup
                  if (box && !box.origin && ref) {
                    const file = ref.file === 'INPUT' ? path.basename(input) : ref.file
                    box.origin = file + ':' + ref.line + ':' + ref.column
                  }
                }
                const pins = result.annotations
                save(out, id + '.html', board(shot, width, 900, pins, id, lib.hash, lib.ship))
                save(out, id + '.png', shot)
                save(out, id + '.json', json(m))
                report.cases.push({
                  id,
                  viewport: m.viewport,
                  html: sha(html),
                  image: sha(shot),
                  snapshot: sha(json(m)),
                  board: id + '.html',
                  annotations: pins,
                  ...result,
                })
              } finally {
                await page.close()
              }
            }
      } finally {
        await browser.close()
      }
    }
  }
  const issues = new Map()
  for (const c of report.cases)
    for (const pin of c.annotations || []) {
      if (
        (!c.components && pin.kind === 'gap') ||
        (kind === 'png' && !c.components && ['issue', 'review'].includes(pin.kind) && pin.label !== 'Changed pixels')
      )
        c.findings.push({
          rule: pin.kind === 'gap' ? 'unmapped' : 'annotation',
          level: 'review',
          at: pin.source,
          detail: pin.description,
        })
    }
  for (const c of report.cases)
    for (const f of c.findings) {
      const key = JSON.stringify({ rule: f.rule, level: f.level, at: f.at, detail: f.detail })
      if (!issues.has(key)) issues.set(key, [])
      issues.get(key).push(c.id)
    }
  report.groups = [...issues].map(([key, ids]) => ({ ...JSON.parse(key), cases: ids }))
  const failures = [...issues.keys()].filter((k) => JSON.parse(k).level === 'failure').length
  const summary =
    report.cases.length +
    (report.cases.length === 1 ? ' case' : ' cases') +
    ' · ' +
    failures +
    ' distinct failures · ' +
    (issues.size - failures) +
    ' for review'
  const safe = (text) =>
    String(text)
      .replace(/[<>&\[\]()*_`#\\]/g, (x) => '&#' + x.charCodeAt(0) + ';')
      .replace(/[\r\n]/g, ' ')
  const md = [
    '# UX specimen report · ' + lib.ship,
    '',
    summary,
    '',
    'Source SHA-256 `' + report.source + '`',
    '',
    ...report.limits.map((l) => '- ' + l),
    '',
    '## Findings',
    '',
  ]
  if (!issues.size) md.push('No flags in measured checks. See coverage below.')
  for (const [key, ids] of issues) {
    const f = JSON.parse(key)
    md.push(
      '- **' +
        f.level +
        ' · ' +
        f.rule +
        '** ' +
        safe(f.detail) +
        ' `' +
        String(f.at).replace(/[^a-zA-Z0-9() >:-]/g, '?') +
        '` (' +
        ids[0] +
        (ids.length > 1 ? ' and ' + (ids.length - 1) + ' others' : '') +
        ')',
    )
  }
  const packet = actions(report)
  md.push('', '## First pass', '', '[All items and board locations](actions.json)', '')
  for (const item of packet.items.slice(0, 10)) {
    const ref = item.matched?.[0]?.file ? item.matched[0] : item.markup
    const where = ref ? ref.file + ':' + ref.line + ':' + ref.column : item.declared || item.at
    const change = item.suggestion
      ? [item.reference, item.suggestion.from + ' → ' + item.suggestion.to, item.retest].join(' · ')
      : item.next || item.observed
    md.push('- **' + safe(item.label || item.rule) + '** · ' + safe(where) + ' · ' + safe(change))
  }
  md.push('', '## Coverage', '')
  if (kind === 'png') md.push('[Open annotated board](board.html)', '')
  if (video) {
    for (const c of report.cases)
      md.push(
        '- [' +
          c.at +
          ' s](' +
          c.board +
          ') · ' +
          (c.changed ?? 'Initial sample') +
          ' ' +
          (c.changed == null ? '' : 'changed pixels'),
      )
  } else if (kind === 'png') {
    const c = report.cases[0]
    md.push(
      c.width +
        ' × ' +
        c.height +
        ' pixels. ' +
        (c.changed == null
          ? 'No baseline.'
          : c.changed + ' changed pixels. Bounds ' + JSON.stringify(c.bounds)),
    )
  } else {
    md.push(
      'Rendered fonts recorded by Chromium: ' +
        [...new Set(report.cases.flatMap((c) => c.renderedFonts || []))]
          .map((f) => String(f).replace(/[^a-zA-Z0-9 .-]/g, '?'))
          .join(', '),
      '',
    )
    for (const c of report.cases)
      md.push(
        '- ' +
          (c.image ? '[' + c.id + '](' + c.id + '.html)' : c.id) +
          ' · ' +
          c.elements +
          ' elements · ' +
          c.words +
          ' prose words · ' +
          c.contrast.checked +
          ' contrast estimates, ' +
          c.contrast.unknown +
          ' unknown · ' +
          c.accessibility,
      )
  }
  save(out, 'actions.json', json(packet))
  save(out, 'report.json', json(report))
  save(out, 'report.md', md.join('\n') + '\n')
  complete(summary, report, packet)
  return failures ? 1 : 0
}
if (require.main === module)
  run(...process.argv.slice(2))
    .then((code) => {
      process.exitCode = code
    })
    .catch((err) => {
      console.error(err.message)
      process.exitCode = 2
    })
module.exports = { run }
