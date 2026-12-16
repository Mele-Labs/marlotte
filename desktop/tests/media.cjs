'use strict'
// Run node --test desktop/tests/media.cjs. No browser, codec or network needed.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '../..')
const out = fs.mkdtempSync(path.join(tmpdir(), 'media-test-'))
after(() => fs.rmSync(out, {recursive:true, force:true}))
execFileSync('tsc', ['--strict','--target','es2022','--module','commonjs','--skipLibCheck',
  '--outDir',out,'workspace/components/media.ts'], {cwd:root,stdio:'inherit'})
const {media} = require(path.join(out,'components/media.js'))
const uri = (type, bytes) => 'data:' + type + ';base64,' + bytes.toString('base64')
const audio = bytes => uri('audio/wav', bytes)
const video = bytes => uri('video/webm', bytes)
const hex = s => Buffer.from(s,'hex')
const wav = hex('524946462800000057415645666d74201000000001000100401f0000401f00000100080064617461040000008081807f')

// Small finite WebM. One 64x64 blue VP8 keyframe encoded locally with libvpx.
function element(id, ...parts) {
  const data = Buffer.concat(parts)
  const size = data.length < 127 ? [128 + data.length] : [64 + (data.length >> 8), data.length & 255]
  return Buffer.concat([hex(id), Buffer.from(size), data])
}
const ebml = element('1a45dfa3', hex('4286810142f7810142f2810442f381084282847765626d4287810242858102'))
const info = element('1549a966',hex('2ad7b1830f42404d80816157418162448988408f400000000000'))
const fields = hex('d7810173c581018381018685565f565038e086b08140ba8140')
const track = element('ae',fields)
const frame = hex('810000809003009d012a4000400000470885858885848802020275aa03f80206e8415c31d21300555800feff4d12fffc5857f1615fc5857ff1615ffcfcceedc5fce600')
const cluster = element('1f43b675',hex('e78100'),element('a3',frame))
const clip = (...parts) => Buffer.concat([ebml,element('18538067',...parts)])
const tracks = element('1654ae6b',track)
const webm = clip(info,tracks,cluster)

test('native controls, metadata only, inert labels and canonical local sources', () => {
  for (const [tag,src] of [['audio',audio(wav)],['video',video(webm)]]) {
    assert.equal(media(src,'"><script>&'), '<' + tag +
      ' controls preload="metadata" aria-label="&quot;&gt;&lt;script&gt;&amp;" src="' + src + '"></' + tag + '>')
    assert(media(src,' ').includes('aria-label="Embedded ' + tag + '"'))
    for (const bad of [src+'\n',src+'=',src+'" autoplay',src.replace('base64','BASE64'),
      src.replace('base64,','base64, '),src.replace('data:','blob:')]) assert.equal(media(bad,''),null)
  }
  for (const bad of ['https://example.invalid/clip','file:///clip','data:audio/wav;base64,'+'A'.repeat(262144),
    video(wav),audio(webm)]) assert.equal(media(bad,''),null)
})

test('truncated or appended input, malformed RIFF or inconsistent PCM', () => {
  for (const [encode,bytes] of [[audio,wav],[video,webm]]) {
    for (let i=0;i<bytes.length;i++) assert.equal(media(encode(bytes.subarray(0,i)),''),null)
    assert.equal(media(encode(Buffer.concat([bytes,hex('00')])),''),null)
  }
  for (const offset of [0,4,8,12,16,20,22,24,28,32,34,36,40]) {
    const broken = Buffer.from(wav)
    broken[offset] ^= 255
    assert.equal(media(audio(broken),''),null)
  }
})

test('reject foreign tracks, missing clusters, invalid times, lacing and keyframe mismatches', () => {
  for (const bytes of [clip(info,tracks),clip(info,tracks,cluster,cluster),
    clip(info,element('1654ae6b',track,track),cluster),clip(info,tracks,cluster,element('1941a469'))])
    assert.equal(media(video(bytes),''),null)
  for (const [from,to] of [['7765626d','6d617472'],['565f565038','565f565039'],['b08140','b08100'],
    ['81000080','81000082'],['81000080','82000080'],['900300','f0ffff'],['9d012a','9d012b'],
    ['40004000','41004000'],['408f4000','7ff00000']]) {
    const mutated = webm.toString('hex').replace(from,to)
    assert.notEqual(mutated,webm.toString('hex'))
    assert.equal(media(video(hex(mutated)),''),null,from)
  }
})

test('finite FFmpeg padding, no unknown sizes or noncanonical padding bits', () => {
  const padded = padding => video(clip(info,element('1654ae6b',
    element('ae',fields,hex(padding))),cluster))
  const valid = padded('ec01000000000000020000')
  assert(media(valid,'Example'))
  assert.equal(media(padded('ec01000000000000030000'),''),null)
  assert.equal(media(padded('ecff0000'),''),null)
  const data = Buffer.concat([wav,hex('8080')])
  data.writeUInt32LE(data.length - 8,4)
  data.writeUInt32LE(data.length - 44,40)
  const canonical = audio(data)
  assert(media(canonical,'Example'))
  const alias = canonical.slice(0,-2)+'B='
  assert.notEqual(alias,canonical)
  assert.deepEqual(Buffer.from(alias.split(',')[1],'base64'),data)
  assert.equal(media(alias,''),null)
})
