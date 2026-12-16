// Offline rehearsal only. Run in a disposable evidence directory.
// node <tool> stage <W1.1 preview directory> <candidate preview directory>
// node <tool> trial <printed stage directory> --approve <candidate SHA256> --revert <W1.1 SHA256>
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const baseline = '18b11b483bcb8f39b47a8e83e7fc07ec668a598c9a6ec52c739215f3fd421599'
const key = 'marlotte.w1.5.false'
const sha = (data) => createHash('sha256').update(data).digest('hex')
const write = (file, data) => fs.writeFileSync(file, data, { flag: 'wx' })

function read(dir, expected) {
  const html = fs.readFileSync(path.join(dir, 'index.html'))
  const status = fs.readFileSync(path.join(dir, 'status.json'))
  const { state, requested, revision, sha256 } = JSON.parse(status)
  assert.equal(state, 'ready')
  assert.equal(requested, revision)
  assert.match(revision, /^[a-f0-9]{10,} · [a-f0-9]{12}$/)
  assert.ok(html.includes('<title>Marlotte · ' + revision + '</title>'))
  assert.equal(sha(html), sha256, 'Damaged build')
  if (expected !== undefined) assert.equal(sha256, expected, 'Digest not approved')
  return { html, status, revision, sha256 }
}

function stage(oldDir, nextDir) {
  const old = read(oldDir, baseline)
  const next = read(nextDir)
  assert.notEqual(next.sha256, old.sha256)
  const dir = fs.mkdtempSync('adoption-')
  for (const [slot, build] of [
    ['previous', old],
    ['candidate', next],
  ]) {
    fs.mkdirSync(path.join(dir, slot))
    write(path.join(dir, slot, 'index.html'), build.html)
    write(path.join(dir, slot, 'status.json'), build.status)
    console.log(slot, build.revision, build.sha256)
  }
  console.log('Staged without activation', dir)
}

function trial(dir, approve, digest, revert, previous) {
  assert.equal(approve, '--approve')
  assert.equal(revert, '--revert')
  assert.equal(previous, baseline)
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.notEqual(digest, baseline)
  const old = read(path.join(dir, 'previous'), baseline)
  const next = read(path.join(dir, 'candidate'), digest)
  // check.cjs opens preview/index.html relative to cwd. Only replace this new copy.
  process.chdir(fs.mkdtempSync('trial-'))
  fs.mkdirSync('preview')
  const active = 'preview/index.html'
  write(active, old.html)
  const replace = (build) => {
    assert.equal(sha(build.html), build.sha256)
    write(active + '.tmp', build.html)
    fs.renameSync(active + '.tmp', active)
    assert.equal(sha(fs.readFileSync(active)), build.sha256)
  }
  require('./check.cjs')(async (p, a) => {
    const url = p.url()
    await p.setViewportSize({ width: 800, height: 440 })
    const draft = p.locator('textarea')
    const saved = () => p.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), key)
    const edit = async (text, offset) => {
      await draft.fill(text)
      await draft.evaluate((el) => el.setSelectionRange(2, 8))
      await p.locator('main').evaluate((el, y) => (el.scrollTop = y), offset)
      await p.waitForFunction(
        ([k, y]) => {
          const state = JSON.parse(sessionStorage.getItem(k)).state
          const d = state.drafts[state.pending.scope]
          return d.start === 2 && d.end === 8 && state.scroll['["","Home"]'] === y
        },
        [key, offset],
      )
      return saved()
    }
    const verify = async (build, expected) => {
      a.equal(p.url(), url)
      a.equal(await p.title(), 'Marlotte · ' + build.revision)
      a.equal(await draft.count(), 1, 'Workspace did not mount')
      await p.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      const { pending, drafts, scroll } = expected.state
      a.equal(pending.outcome, 'unknown')
      a.equal(await draft.inputValue(), drafts[pending.scope].text, 'Incompatible draft')
      // Allow only additive W1.2 view fields on first adoption. Compare them too on revert.
      const observed = await saved()
      const original = structuredClone(observed)
      if (build === next) {
        for (const field of ['resumeFocus', 'editorScroll']) {
          if (!(field in expected.state)) delete original.state[field]
        }
      }
      a.deepEqual(original, expected)
      a.deepEqual(
        await draft.evaluate((el) => [
          el.value,
          el.selectionStart,
          el.selectionEnd,
          el === document.activeElement,
          document.querySelector('main').scrollTop,
        ]),
        [drafts[pending.scope].text, 2, 8, true, scroll['["","Home"]']],
      )
      a.match(await p.locator('body').innerText(), /Submission unconfirmed/)
      console.log(
        'Verified',
        build.revision,
        build.sha256,
        'session',
        sha(JSON.stringify(observed)),
        'selection 2–8, focused, scroll',
        scroll['["","Home"]'],
        'pending',
        pending.id,
      )
    }
    const load = async (build, expected) => {
      if (build === old) {
        // W1.1 cannot enforce W1.2 access and replay restrictions.
        const current = await saved()
        if (current?.state?.revoked) throw Error('Revert refused: revoked')
        if (current?.state?.hold) throw Error('Revert refused: hold')
        if (current?.state?.uncertain !== false) throw Error('Revert refused: history')
        a.deepEqual(current, expected, 'Session changed before revert')
      }
      replace(build)
      await p.reload()
      await verify(build, expected)
    }
    await p.locator('select').selectOption({ label: 'Lose next receipt' })
    await p.locator('[data-do=scope]').first().click()
    await p.locator('dialog [data-do=submit]').click()
    const before = await edit('Unsent before adoption', 24)
    await verify(old, before)
    a.throws(
      () => replace({ ...next, html: Buffer.concat([next.html, Buffer.from('!')]) }),
      a.AssertionError,
    )
    a.equal(sha(fs.readFileSync(active)), baseline)
    console.log('PASS damaged candidate refused before activation')
    // A build that reads a different key mounts a fresh workspace over an intact draft.
    const incompatible = Buffer.from(
      old.html.toString().replaceAll('marlotte.w1.5.', 'marlotte.invalid.'),
    )
    a.notEqual(sha(incompatible), baseline)
    await a.rejects(
      load({ ...old, html: incompatible, sha256: sha(incompatible) }, before),
      /Incompatible draft/,
    )
    await load(old, before)
    console.log('PASS incompatible storage key detected and reverted')
    // A digest-valid document with the right title can still fail to mount.
    const html = Buffer.from('<title>Marlotte · ' + next.revision + '</title>')
    await a.rejects(load({ ...next, html, sha256: sha(html) }, before), /Workspace did not mount/)
    await load(old, before)
    console.log('PASS failed activation recovered')
    try {
      await load(next, before)
    } catch (error) {
      await load(old, before)
      throw error
    }
    for (const [event, reason, recovery] of [
      ['Withdraw permission', 'revoked', 'Restore permission'],
      ['Disconnect', 'hold', 'Recover connection'],
      ['Interrupt', 'history', 'Recover connection'],
    ]) {
      await p.locator('select').selectOption({ label: event })
      const held = await saved()
      await a.rejects(load(old, held), { message: 'Revert refused: ' + reason })
      a.equal(sha(fs.readFileSync(active)), digest)
      a.deepEqual(await saved(), held)
      await p.locator('select').selectOption({ label: recovery })
      a.equal((await saved()).state.uncertain, false)
      console.log('PASS revert refused during', event)
    }
    const latest = await edit('Unsent after adoption', 36)
    a.equal(latest.state.drafts[latest.state.pending.scope].text, 'Unsent after adoption')
    a.deepEqual(latest.state.pending, before.state.pending)
    a.notEqual(
      latest.state.drafts[latest.state.pending.scope].text,
      before.state.drafts[before.state.pending.scope].text,
    )
    await verify(next, latest)
    await load(old, latest)
    console.log('PASS explicit adoption and revert in one tab with latest synthetic state')
  })
}

const [, , mode, ...args] = process.argv
if (mode === 'stage' && args.length === 2) stage(...args)
else if (mode === 'trial' && args.length === 5) trial(...args)
else throw Error('Expected stage OLD NEXT or trial DIR --approve SHA --revert SHA')
