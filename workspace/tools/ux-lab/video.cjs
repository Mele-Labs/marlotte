const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const fs = require('node:fs')
const { decode, pixels } = require('./pixels.cjs')
const { detect, sha } = require('./components.cjs')
const { board } = require('./board.cjs')
// Only local media containers. Do not follow playlists, subtitles or remote inputs.
function video(out, input, lib, report, save, interval = process.env.UX_INTERVAL) {
  const step = Number(interval || 1)
  if (!Number.isFinite(step) || step < 0.1 || step > 60)
    throw Error('UX_INTERVAL must be 0.1–60 seconds')
  const version = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0]
  report.sampling = { step, limit: 12, version }
  report.limits.push(
    'Up to 12 frames sampled from the start. Differences are between samples. No audio, event, font, semantic or full motion coverage.',
  )
  const format = /\.webm$/i.test(input) ? 'matroska' : 'mov'
  execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-protocol_whitelist',
      'file',
      '-f',
      format,
      '-i',
      require('node:path').resolve(input),
      '-an',
      '-sn',
      '-dn',
      '-map',
      '0:v:0',
      '-threads',
      '1',
      '-vf',
      'fps=1/' +
        step +
        ':round=up,scale=min(1920\\,iw):min(1920\\,ih):force_original_aspect_ratio=decrease',
      '-frames:v',
      '12',
      '-n',
      join(out, 'frame-%02d.png'),
    ],
    { timeout: 60000 },
  )
  let previous
  for (const file of fs
    .readdirSync(out)
    .filter((f) => /^frame-\d{2}\.png$/.test(f))
    .sort()) {
    const id = file.slice(0, -4),
      data = fs.readFileSync(join(out, file)),
      im = decode(data)
    const at = Number((report.cases.length * step).toFixed(3))
    const delta = pixels(im, previous)
    // Motion is expected. Record it as a measurement, never as a defect.
    delta.findings = delta.findings.filter((f) => f.rule !== 'pixel-delta')
    const pins = detect(im, lib)
    if (delta.bounds) {
      const [x, y, x2, y2] = delta.bounds
      pins.push({
        kind: 'candidate',
        source: 'Frame comparison',
        label: 'Visible change',
        rect: [x, y, x2 - x + 1, y2 - y + 1],
        description:
          delta.changed +
          ' pixels differ from the prior sample. Inspect whether the movement was intended.',
      })
    }
    save(
      out,
      id + '.html',
      board(data, im.width, im.height, pins, 'Video sample · ' + at + ' s', lib.hash, lib.ship),
    )
    report.cases.push({ id, at, image: sha(data), ...delta, annotations: pins, board: id + '.html' })
    previous = im
  }
  if (!previous) throw Error('No video samples captured')
}
module.exports = { video }
