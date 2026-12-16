// The only retained protocol diagnostic is a canonical closed-code record.
// Runtime stderr, unknown text and provider field names are never forwarded.
const maxima = [1, 8, 1024, 9, 1024, 16, 1, 5, 12, 1023, 3, 8, 8, 8, 8, 3, 2, 15, 15, 3, 8, 8, 8, 8, 5, 10]
const unavailable = 's63 unavailable'

function canonical(line) {
  if (line.length > 512 || !/^s63 [0-9 ]+$/.test(line)) return unavailable
  const fields = line.slice(4).split(' ')
  if (fields.length !== maxima.length) return unavailable
  const c = fields.map(Number)
  if (c.some((n, i) => String(n) !== fields[i] || n > maxima[i])) return unavailable
  const [version, startup, at, stage, frame, hold, reply, branch, method, mask, extra,
    methodKind, paramsKind, extension, other, timestamp, schema, missing, wrong, added,
    k0, k1, k2, k3, verdict, op] = c
  const failedStartup = method === 1 ? (reply ? 6 : 7) : method === 2 ? 3 : method === 12 ? 5 : 4
  if (version !== 1 || !!hold !== !!stage || !!hold !== !!op ||
      (!hold && (frame || branch || verdict)) || (!frame && (branch || verdict)) ||
      (startup < 2 && at) || (startup >= 2 && !at) ||
      (startup === 0 && reply) || (startup === 1 && !reply) ||
      (startup === 2 && (!reply || at !== 2)) ||
      (startup > 2 && (!hold || at !== frame || branch !== 3)) ||
      (startup > 2 && startup !== failedStartup) ||
      (startup < 2 && branch === 3) ||
      (startup === 2 && frame && frame <= at && stage !== 6 && stage !== 1) ||
      (startup !== 2 && hold && op !== 1) ||
      (method > 0 && method < 12 && methodKind !== 6)) return unavailable
  if (!branch) {
    if (c.slice(8, 24).some(Boolean) || (verdict && verdict !== 4)) return unavailable
  } else {
    const expected = ({ 24: 1, 40: 2, 1: 3, 9: 4 })[mask & 57] || 5
    if (branch !== expected || !!method !== !!(mask & 1) ||
        [methodKind, paramsKind, extension].some((v, i) => !v || (v !== 1) !== !!(mask & (1 << i))) ||
        (extra === 1 ? other < 2 : other !== 0) ||
        (extension === 1 ? timestamp !== 1 : timestamp !== 3 && !(timestamp === 2 && extension === 4)) ||
        schema !== (method <= 2 ? method : 0)) return unavailable
    if (!schema && added === 1) {
      // Post-setup structural detail. Keep the original closed record size.
      const family = missing, detail = wrong
      const replyFamily = family === 1 || family === 11
      const expectedMethod = family === 9 ? 7 : 12
      if (startup !== 2 || op < (family === 9 ? 2 : 7) || family < 1 || family > 11 ||
          (family <= 3 ? detail < 1 || detail > 13 :
            family === 9 ? detail > 14 || (detail && hold !== 15) : detail !== 0) ||
          [k0, k1, k2, k3].includes(0) ||
          (replyFamily ? branch !== 1 || op !== (family === 1 ? 7 : 9) || verdict !== 0 :
            method !== expectedMethod || verdict !== 5)) return unavailable
    } else if (!schema) {
      if (c.slice(17, 24).some(Boolean) || verdict !== (method ? 5 : 0)) return unavailable
    } else {
      let absent = 0, invalid = 0
      const kinds = [k0, k1, k2, k3]
      if (kinds.includes(0) || (paramsKind !== 8 && (added || kinds.some(k => k !== 1)))) return unavailable
      kinds.forEach((kind, i) => {
        if (kind === 1) {
          if (schema === 1 || i < 2) absent |= 1 << i
        } else if (schema === 2 && i === 3 ? kind !== 8 :
          kind !== 6 && !(kind === 2 && ((schema === 1 && i === 3) || (schema === 2 && i === 1)))) invalid |= 1 << i
      })
      if (absent !== missing || invalid !== wrong || !verdict || verdict === 5 ||
          (verdict !== 4 && (missing || wrong || extra || added || ![3, 7].includes(mask) ||
            timestamp === 3 || (schema === 1 && timestamp !== 2))) ||
          (verdict === 1 && (schema !== 1 || k3 !== 2)) ||
          (verdict === 2 && schema !== 2) || (verdict === 3 && schema !== 1)) return unavailable
    }
  }
  return 's63 ' + c.join(' ')
}

async function collect(stream, log = console.log, presend = false) {
  let partial = '', report, invalid = false, overflow = false
  try {
    for await (const chunk of stream) {
      const pieces = chunk.toString('latin1').split('\n')
      for (const [i, piece] of pieces.entries()) {
        if (partial.length + piece.length > 512) overflow = true
        if (!overflow) partial += piece
        if (i === pieces.length - 1) continue
        if (overflow || report !== undefined) invalid = true
        else if (partial.startsWith('s63')) report = canonical(partial)
        else if (presend && /^s67 (sealed|check [01] \d{1,4})$/.test(partial)) log(partial)
        else if (/^s610 (acknowledged|streaming|completed|interrupted|failed)$/.test(partial) ||
          /^s61 (runtime|setup=[1-7]|release|confirmed=(true|false)|committed|uncertain|answer)$/.test(partial) ||
          /^writes=\d{1,4} frames=\d{1,4} covered=\d{1,4} eof=(true|false) clean=(true|false) reclaimed=(true|false)$/.test(partial))
          log(partial)
        else if (partial !== 'Session held. No replacement submission.') invalid = true
        overflow = false
        partial = ''
      }
    }
  } catch { invalid = true }
  return invalid || partial || overflow || !report ? unavailable : report
}
module.exports = { collect }
