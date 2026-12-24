'use strict'
// Codex's lines: calls and their replies, what it asks and what it says. A call whose reply never came fails with
// `lost`, as what became of it isn't known. One that Codex refused has its `code`.
const WAIT = 60_000
// It turned the call away before reading it, so the same call can be made again.
const OVERLOADED = -32001

function wire({ write, says, asks, wait = WAIT, pause = 500 }) {
  const calls = new Map()
  let n = 0, over = false
  const lost = why => Object.assign(Error(why), { lost: true })
  const put = row => { if (!over) write(JSON.stringify(row) + '\n') }
  function once(method, params) {
    if (over) return Promise.reject(lost('Codex has ended'))
    const id = ++n
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { calls.delete(id); reject(lost(`Codex didn’t answer ${method}`)) }, wait)
      calls.set(id, { resolve, reject, timer })
      put({ id, method, params })
    })
  }
  async function call(method, params = {}) {
    for (let tries = 0; ; tries++) {
      try { return await once(method, params) } catch (error) {
        if (error.code !== OVERLOADED || tries === 3) throw error
        await new Promise(go => setTimeout(go, pause * 2 ** tries * (1 + Math.random())))
      }
    }
  }
  function line(text) {
    let row
    try { row = JSON.parse(text) } catch { return }
    if (!row || typeof row !== 'object') return
    if (typeof row.method === 'string') return row.id === undefined ? says(row.method, row.params ?? {}) : question(row)
    const waiting = calls.get(row.id)
    if (!waiting) return
    calls.delete(row.id)
    clearTimeout(waiting.timer)
    if (row.error) waiting.reject(Object.assign(Error(String(row.error.message)), { code: row.error.code }))
    else waiting.resolve(row.result ?? {})
  }
  // It waits for an answer to each, so one that can't be read is refused and never left.
  function question({ id, method, params = {} }) {
    const no = message => put({ id, error: { code: -32601, message } })
    try { if (asks(method, params, id) === false) no('Not supported by this app') } catch (error) {
      console.error('Codex request not read:', method, error.message)
      no('Marlotte couldn’t read this request, so nothing was done.')
    }
  }
  function end(said) {
    over = true
    for (const { reject, timer } of calls.values()) { clearTimeout(timer); reject(lost(said || 'Codex has ended')) }
    calls.clear()
  }
  return { call, line, end, tell: (method, params) => put({ method, ...(params ? { params } : {}) }), reply: (id, result) => put({ id, result }) }
}

module.exports = { wire }
