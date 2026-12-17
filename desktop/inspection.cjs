// Main-process broker for the disposable Voyage development stage only.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { BrowserWindow } = require('electron')
const { mount } = require('./artifact.cjs')
const { openVoyage, goal } = require('./voyage.cjs')

async function open(pkg, handle, broadcast) {
  const { node, digest } = pkg.voyage
  assert(path.isAbsolute(node) && fs.realpathSync(node) === node)
  assert.equal(
    require('node:crypto').createHash('sha256').update(fs.readFileSync(node)).digest('hex'),
    digest,
  )
  const run = path.join(pkg.base, 'voyage')
  let closing,
    view,
    opening,
    offline = false,
    pending = false
  function dismiss() {
    if (opening) opening.cancelled = true
    view?.close()
  }
  function changed() {
    if (!closing) broadcast('voyage-changed')
  }
  const port = await openVoyage({
    root: run,
    engine: pkg.voyage.engine,
    node: pkg.voyage.node,
    onChange: changed,
    resume: fs.existsSync(run),
  })
  const initial = await port.read()
  const session = initial.session
  async function current() {
    assert(!closing && !offline)
    const state = await port.read()
    assert(state.session === session && !state.error && !closing)
    return state
  }
  function lost() {
    offline = true
    dismiss()
    changed()
  }
  handle('voyage-read', async () => {
    if (offline || closing) return null
    try {
      const s = await current()
      return {
        head: s.head,
        goal,
        continueStep: s.continueStep,
        view: s.view,
        busy: s.busy || pending,
        artifacts: s.artifacts,
      }
    } catch {
      lost()
      return null
    }
  })
  handle('voyage-action', async (_, ...args) => {
    const [op, head] = args
    assert(args.length === 2 && ['start', 'approve', 'grant', 'delegate', 'continue'].includes(op))
    assert(Number.isSafeInteger(head) && !pending)
    pending = true
    try {
      const s = await current()
      if (s.head !== head || s.busy) return false
      if (op === 'delegate' && !s.view.steps.some((t) => t.id === 'source' && t.phase === 'passed'))
        return false
      if (op === 'continue' && !s.continueStep) return false
      const command = { op, head }
      if (op === 'start') command.goal = goal
      if (op === 'delegate') Object.assign(command, { step: 'compare', worker: 'mcp' })
      await port.command(command)
      return true
    } catch {
      return false
    } finally {
      pending = false
      changed()
    }
  })
  async function get(ref) {
    const s = await current()
    const item = s.artifacts.find(
      (a) => a.attempt === ref.attempt && a.manifest === ref.manifest && a.index === ref.index,
    )
    assert(item && item.status === 'intact')
    return port.artifact(ref)
  }
  handle('voyage-file', async (sender, ...args) => {
    const [op, attempt, manifest, index] = args
    assert(args.length === 4 && ['open', 'read', 'copy'].includes(op))
    assert(
      typeof attempt === 'string' && typeof manifest === 'string' && Number.isSafeInteger(index),
    )
    const ref = { attempt, manifest, index }
    const parent = BrowserWindow.fromWebContents(sender)
    assert(parent && !opening && !view)
    const token = (opening = { cancelled: false })
    try {
      const item = await get(ref)
      assert(!closing && !token.cancelled && !sender.isDestroyed())
      if (op === 'read') {
        assert(
          item.kind === 'source' &&
            item.files.length === 1 &&
            item.files[0].type === 'application/json',
        )
        return JSON.stringify(JSON.parse(item.files[0].bytes.toString('utf8')), null, 2)
      }
      if (op === 'copy') {
        const folder = fs.mkdtempSync(path.join(pkg.base, 'original-'))
        const parts = item.files.map(({ bytes, ...data }, i) => {
          const file = 'part-' + (i + 1) + '.bin'
          fs.writeFileSync(path.join(folder, file), bytes, { flag: 'wx', mode: 0o600 })
          return { ...data, file }
        })
        fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ ...ref, parts }), {
          flag: 'wx',
          mode: 0o600,
        })
        return path.basename(folder)
      }
      assert(['interactive', 'image'].includes(item.kind))
      const result = await mount(
        item,
        (reason) => {
          token.cancelled = true
          view = undefined
          if (!sender.isDestroyed()) sender.send('voyage-dismissed', reason)
        },
        parent,
      )
      if (closing || token.cancelled || sender.isDestroyed()) {
        result.close()
        return false
      }
      view = { ...result, ref }
      result.wc.focus()
      return true
    } finally {
      opening = undefined
    }
  })
  handle('voyage-close', () => dismiss())
  let checking = false
  const monitor = setInterval(async () => {
    if (checking || closing || offline) return
    checking = true
    try {
      const active = view
      if (active) await get(active.ref)
      else await current()
    } catch {
      lost()
    } finally {
      checking = false
    }
  }, 1000)
  return {
    dismiss,
    close() {
      if (!closing) {
        clearInterval(monitor)
        dismiss()
        closing = Promise.resolve()
          .then(() => port.close())
          .then((result) => {
            assert(result.closed && result.session === session)
          })
      }
      return closing
    },
  }
}
module.exports = { open }
