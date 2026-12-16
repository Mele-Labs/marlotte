import { escape as e } from '../design/ui'

// Passive, local clips only. Check container and packet boundaries here.
// The sandbox's native decoder remains responsible for the compressed data.
const wav = 'data:audio/wav;base64,'
const webm = 'data:video/webm;base64,'
const maxMs = 30000

function pcm(raw: string, data: DataView) {
  if (raw.length < 44 || !raw.startsWith('RIFF') || data.getUint32(4, true) !== raw.length - 8 ||
      !raw.startsWith('WAVEfmt ', 8) || data.getUint32(16, true) !== 16 ||
      data.getUint16(20, true) !== 1) return false
  const channels = data.getUint16(22, true), rate = data.getUint32(24, true)
  const bits = data.getUint16(34, true), frame = channels * bits / 8
  if (![1, 2].includes(channels) || ![8, 16].includes(bits) || rate < 8000 || rate > 96000 ||
      data.getUint16(32, true) !== frame || data.getUint32(28, true) !== rate * frame) return false
  let pos = 36
  // FFmpeg may write an INFO list with its encoder name before the samples.
  if (raw.startsWith('LIST', pos)) {
    const end = pos + 8 + data.getUint32(pos + 4, true)
    if (end > raw.length || !raw.startsWith('INFO', pos + 8)) return false
    pos += 12
    while (pos + 8 <= end) {
      const size = data.getUint32(pos + 4, true)
      pos += 8 + size + size % 2
    }
    if (pos !== end) return false
  }
  if (pos + 8 > raw.length || !raw.startsWith('data', pos)) return false
  const size = data.getUint32(pos + 4, true)
  return size > 0 && size % frame === 0 && size <= rate * frame * maxMs / 1000 &&
    pos + 8 + size + size % 2 === raw.length
}

function check(valid: boolean) {
  if (!valid) throw new Error('Unsupported media')
}

type Element = { id: number, start: number, end: number }

function vp8(raw: string, data: DataView) {
  let budget = 2048
  function children(parent: Element, allowed: number[]) {
    const entries: Element[] = []
    let pos = parent.start
    function vint(id: boolean) {
      const first = data.getUint8(pos++)
      const length = Math.clz32(first) - 23
      check(length <= (id ? 4 : 8) && pos + length - 1 <= parent.end)
      let value = id ? first : first & (255 >> length)
      for (let n = 1; n < length; n++) value = value * 256 + data.getUint8(pos++)
      // Unknown-length elements cannot establish a complete local clip.
      check(id || value < 2 ** (7 * length) - 1)
      return value
    }
    while (pos < parent.end) {
      const id = vint(true), size = vint(false)
      check(--budget >= 0 && allowed.includes(id) && size <= parent.end - pos)
      entries.push({ id, start: pos, end: pos + size })
      pos += size
    }
    return entries
  }
  function one(entries: Element[], id: number) {
    const matches = entries.filter(entry => entry.id === id)
    check(matches.length === 1)
    return matches[0]
  }
  function number(entry: Element) {
    check(entry.end > entry.start && entry.end - entry.start <= 4)
    let value = 0
    for (let i = entry.start; i < entry.end; i++) value = value * 256 + data.getUint8(i)
    return value
  }
  const root = children({id: 0, start: 0, end: raw.length}, [0x1a45dfa3, 0x18538067])
  check(root.length === 2 && root[0].id === 0x1a45dfa3 && root[1].id === 0x18538067)
  const header = children(root[0], [0x4286, 0x42f7, 0x42f2, 0x42f3, 0x4282, 0x4287, 0x4285])
  const type = one(header, 0x4282)
  check(raw.slice(type.start, type.end) === 'webm')
  // Seek index, padding, tags and cues are opaque. No attachments or chapters.
  const segment = children(root[1], [0x114d9b74, 0xec, 0x1549a966, 0x1654ae6b,
    0x1254c367, 0x1f43b675, 0x1c53bb6b])
  const info = children(one(segment, 0x1549a966), [0x2ad7b1, 0x4d80, 0x5741, 0x4489])
  check(number(one(info, 0x2ad7b1)) === 1000000)
  const time = one(info, 0x4489)
  check([4, 8].includes(time.end - time.start))
  const duration = time.end - time.start === 4 ? data.getFloat32(time.start) : data.getFloat64(time.start)
  check(duration > 0 && duration <= maxMs)
  const tracks = children(one(segment, 0x1654ae6b), [0xae, 0xec])
  const track = children(one(tracks, 0xae), [0xd7, 0x73c5, 0x9c, 0x22b59c, 0x88, 0x86,
    0x83, 0x23e383, 0xe0, 0x55ee, 0xec])
  const codec = one(track, 0x86)
  check(number(one(track, 0xd7)) === 1 && number(one(track, 0x83)) === 1 &&
    raw.slice(codec.start, codec.end) === 'V_VP8')
  const video = children(one(track, 0xe0), [0xb0, 0xba, 0x9a, 0x55b0])
  const w = number(one(video, 0xb0)), h = number(one(video, 0xba))
  check(w > 0 && h > 0 && w <= 1024 && h <= 1024)
  let last = -1, frameCount = 0
  for (const cluster of segment.filter(item => item.id === 0x1f43b675)) {
    const blocks = children(cluster, [0xe7, 0xa3])
    check(blocks.length >= 2 && blocks[0].id === 0xe7)
    const base = number(one(blocks, 0xe7))
    for (const {start, end} of blocks.slice(1)) {
      const stamp = base + data.getInt16(start + 1)
      check(end - start >= 8 && data.getUint8(start) === 0x81 && stamp > last &&
        stamp < duration && ++frameCount <= 600)
      const pos = start + 4
      const tag = data.getUint32(pos, true) & 0xffffff
      const key = !(tag & 1), partition = tag >>> 5
      check(data.getUint8(start + 3) === (key ? 128 : 0) && (key || last >= 0) &&
        !!(tag & 16) && (tag & 14) <= 6 && partition > 0 && pos + (key ? 10 : 3) + partition < end)
      if (key) check(raw.startsWith('\x9d\x01\x2a', pos + 3) &&
        data.getUint16(pos + 6, true) === w && data.getUint16(pos + 8, true) === h)
      last = stamp
    }
  }
  return frameCount > 0
}

export function media(uri: string, label: string): string | null {
  if (uri.length > 262144 || label.length > 512) return null
  const audio = uri.startsWith(wav)
  if (!audio && !uri.startsWith(webm)) return null
  const encoded = uri.slice((audio ? wav : webm).length)
  if (!encoded || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null
  try {
    const raw = atob(encoded)
    if (btoa(raw) !== encoded) return null
    const data = new DataView(Uint8Array.from(raw, c => c.charCodeAt(0)).buffer)
    if (!(audio ? pcm(raw, data) : vp8(raw, data))) return null
    const tag = audio ? 'audio' : 'video'
    return '<' + tag + ' controls preload="metadata" aria-label="' +
      e(label.trim() || 'Embedded ' + tag) + '" src="' + uri + '"></' + tag + '>'
  } catch {
    return null
  }
}
