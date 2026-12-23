'use strict'
// The pictures and videos a handback names as evidence, read from the configured
// repository alone. A record can name any path, so a path is only a claim: a file
// is shown while it is an ordinary file inside that repository, reached through
// no link, that still has the bytes it was recorded with and is what its name
// says. The renderer gets a ticket and a file name, never a path to open.
//
// `ready` can be opened. `missing` and `changed` say what became of the file;
// `refused` is one this app won't open, with the reason in plain words.
const fs = require('node:fs')
const os = require('node:os')
const { basename, isAbsolute, join, normalize, sep } = require('node:path')
const { createHash } = require('node:crypto')

const SIZE = 16 * 1024 * 1024, COUNT = 12
const KINDS = { png: 'image', mp4: 'video' }
const BRANDS = ['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'iso7', 'iso8', 'iso9', 'mp41', 'mp42', 'avc1', 'M4V ']
const MISSING = { state: 'missing', reason: 'The file is no longer there.' }
const CHANGED = { state: 'changed', reason: 'The file changed after it was recorded.' }
const refused = reason => ({ state: 'refused', reason })
const digest = data => createHash('sha256').update(data).digest('hex')
const stamp = s => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':')

function genuine(kind, b) {
  return kind === 'image'
    ? b.length >= 33 && b.toString('hex', 0, 8) === '89504e470d0a1a0a' && b.toString('latin1', 12, 16) === 'IHDR'
    : b.length >= 16 && b.toString('latin1', 4, 8) === 'ftyp' && BRANDS.includes(b.toString('latin1', 8, 12))
}

function open(repo) {
  const root = repo && fs.realpathSync(repo)
  const cache = new Map()

  // Where a recorded path would be inside the repository, or nothing.
  function inside(id) {
    const raw = id.startsWith('~/') ? join(os.userInfo().homedir, id.slice(2)) : id
    if (!root || raw.includes('\0') || id.split('/').includes('..') || normalize(raw) !== raw) return undefined
    const top = [repo, root].find(r => raw.startsWith(r + sep))
    return top && join(root, raw.slice(top.length + 1))
  }

  // Reads the file, or with `known`, only as much as shows it is the one last read.
  function read(path, known) {
    // Every folder on the way is checked, then the file opened is checked to be the one at that path.
    if (fs.realpathSync(path) !== path) return refused('It is reached through a link.')
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      const s = fs.fstatSync(fd, { bigint: true })
      if (!s.isFile() || s.nlink !== 1n) return refused('It isn’t an ordinary file.')
      if (s.size > BigInt(SIZE)) return refused('It is larger than 16 MB.')
      const same = () => fs.realpathSync(path) === path && stamp(fs.lstatSync(path, { bigint: true })) === stamp(s)
      if (!same()) return CHANGED
      if (known?.stamp === stamp(s)) return known
      const bytes = Buffer.alloc(Number(s.size))
      let at = 0
      for (let n; at < bytes.length && (n = fs.readSync(fd, bytes, at, bytes.length - at, at)) > 0;) at += n
      if (at !== bytes.length || !same()) return CHANGED
      return { stamp: stamp(s), sha: digest(bytes), bytes }
    } finally { fs.closeSync(fd) }
  }

  function inspect(file, whole) {
    if (file.over) return refused(`Only the first ${COUNT} files of a result are shown.`)
    if (!file.sha256) return refused('It was recorded without a SHA-256, so it can’t be checked.')
    if (!isAbsolute(file.id) && !file.id.startsWith('~/')) return refused('Its path is relative, so which file it names isn’t known.')
    const path = inside(file.id)
    if (!path) return refused('It is outside the repository this app reads.')
    try {
      const got = read(path, whole ? undefined : cache.get(path))
      if (got.state) return got
      const { bytes, ...seen } = got
      if (bytes) cache.set(path, { ...seen, image: genuine('image', bytes), video: genuine('video', bytes) })
      if (got.sha !== file.sha256) return CHANGED
      if (!cache.get(path)[file.kind]) return refused(file.kind === 'image' ? 'It isn’t a PNG image.' : 'It isn’t an MP4 video.')
      return { state: 'ready', bytes }
    } catch (e) { return ['ENOENT', 'ENOTDIR'].includes(e.code) ? MISSING : refused('It couldn’t be read.') }
  }

  // The files of one handback that are named as a picture or a video, each once.
  function files(voyage, back) {
    const found = new Map()
    for (const r of back.refs ?? []) {
      const kind = r.kind === 'file' && KINDS[/\.(png|mp4)$/i.exec(r.id)?.[1].toLowerCase()]
      const ticket = kind && 'result-' + digest(JSON.stringify([voyage, back.entry, r.id, r.sha256 ?? null]))
      if (kind && !found.has(ticket)) found.set(ticket, { ticket, name: basename(r.id), kind, id: r.id, sha256: r.sha256, over: found.size >= COUNT })
    }
    return [...found.values()]
  }

  return {
    list: (voyage, back) => files(voyage, back).map(f => {
      const { state, reason } = inspect(f)
      return { ticket: f.ticket, name: f.name, kind: f.kind, state, ...(reason ? { reason } : {}) }
    }),
    // Opens only what the current view offers, and checks the file again in full.
    load(view, ticket) {
      const file = view?.state === 'ready' && !view.partial && !view.lost && [...view.steps, ...view.earlier]
        .map(x => x.assignment?.handback).filter(Boolean).flatMap(back => files(view.voyage.slug, back)).find(f => f.ticket === ticket)
      if (!file) return { state: 'unavailable', reason: 'It isn’t in the record shown now.' }
      const { bytes, ...got } = inspect(file, true)
      return bytes ? { ...got, kind: file.kind, src: `data:${file.kind === 'image' ? 'image/png' : 'video/mp4'};base64,` + bytes.toString('base64') } : got
    },
  }
}

module.exports = { open, SIZE, COUNT }
