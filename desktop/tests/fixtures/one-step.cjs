'use strict'
// One Voyage with a plan of one step for Engineer, handed over by the real handover.cjs to the sessions of tests/own-session.cjs.
module.exports = () => {
  const { QUESTION } = require('../../plan-approval.cjs'), row = (seq, kind, caller, body, more) => ({ id: 've_' + seq, seq, voyage: 'tides', kind, caller, body, ...more })
  const step = { id: 's1', title: 'Say hello', outcome: 'It is said.', role: 'engineer', status: 'waiting' }
  let journal = [row(1, 'plan', 'agent:first-mate@marlotte', { revision: 1, steps: [step] })]
  // When the owner pressed Approve, as it is kept on record. `presses` counts what let a step start.
  let at, presses = 0
  const pressed = [], approve = (when = new Date()) => { at = when.toISOString(); pressed.push({ step: null, at, n: ++presses }); journal = [...journal, row(2, 'decision', 'agent:first-mate@marlotte', { question: QUESTION.question, options: QUESTION.choices.map(c => c.choice), status: 'requested' }, { refs: [{ kind: 'url', id: 've_1' }] }),
    row(3, 'decision', 'person:owner', { question: QUESTION.question, status: 'resolved', resolution: 'Approve' }, { key: 'press', supersedes: 've_2', refs: [{ kind: 'url', id: 've_1' }] })] }
  const connect = me => {
    const h = require('../../handover.cjs').open({ every: () => [{ slug: 'tides', title: 'Tides', all: journal }], closed: () => false, pressed: x => x.id === 've_3', saw: () => [], goes: x => x.key === 'press' ? pressed : [], latest: () => presses, go: (key, step) => { pressed.push({ step, at: new Date().toISOString(), n: ++presses }) }, changed() {}, later: 0 })
    me.crew.onAssign = ({ step, role }) => { journal = [...journal, row(journal.length + 1, 'assignment', 'agent:first-mate@marlotte', { step, holder: { role } })] }
    me.s.join({ connect() {}, look() {}, follow() {}, card() {}, given() {} }, undefined, h)
    return h
  }
  return { step, approve, connect }
}
