'use strict'
const fs = require('node:fs'), { join, resolve } = require('node:path'), { execSync } = require('node:child_process')
// What Marlotte itself gives a crew member (handover.cjs): a step to do, or what came of one. A step is done as a real
// Engineer did one: it reads the Voyage, tries the plan's Page, sets the step running, commits in its copy and reports. The
// step then still says running. `handing.json` has the step to ask First mate about first, and the one to be
// in the middle of for ever.
module.exports = async (t, { use, tool, marlotte, words, EDITS, edits }) => {
  const [, voyage] = /^Voyage: .*, id (\S+)$/m.exec(t), step = /^Step: \d+, id (\S+)$/m.exec(t)?.[1], { ask, busy } = JSON.parse(fs.readFileSync(join(process.env.HOME, 'handing.json'), 'utf8'))
  if (/\nTo do: /.test(t)) {
    const { plan } = await use('voyage_read', { voyage })
    // Not shared with it, so that is refused.
    if (plan.page) await tool('mcp__marlotte__page_read', { page: plan.page }, { free: () => true, run: async input => [await marlotte('page_read', input)] })
    await use('voyage_step', { voyage, step, state: 'running' })
    if (step === ask && !/First mate’s note/i.test(t)) {
      await use('voyage_step', { voyage, step, state: 'held', why: 'Which phone should it reach?' })
      return words('I asked First mate which phone.')
    }
    if (step === busy) return new Promise(() => {}) // until it is killed
    const file = resolve(step + '.txt'), content = 'Done: ' + step + (/sent this back/.test(t) ? ', again' : '')
    if (!await tool('Write', { file_path: file, content }, { suggestions: EDITS, free: edits, run: () => { fs.writeFileSync(file, content); return ['Written', { type: 'create', filePath: file, content, structuredPatch: [] }] } })) return words('I need to write that file first.')
    const command = `git add ${step}.txt && git -c user.name=F -c user.email=f@example.invalid -c commit.gpgsign=false commit -q -m "${step}" && git rev-parse --short HEAD`
    const made = await tool('Bash', { command }, { free: () => true, run: () => [execSync(command, { encoding: 'utf8' }).trim()] })
    await use('voyage_report', { voyage, step, result: `${step}.txt is there to read.`, checked: ['I read it back.'], ...(made ? { commits: [made] } : {}) })
    return words('It’s reported.')
  }
  if (/on hold\n/.test(t)) {
    await use('voyage_handoff', { voyage, next: 'Either phone will do.' })
    await use('voyage_step', { voyage, step: ask, state: 'waiting' })
    return words('I answered Engineer.')
  }
  await words(/reported/.test(t) ? 'There is a file for you to read.' : 'All right.')
}
