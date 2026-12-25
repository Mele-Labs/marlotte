const fs = require('node:fs'), { join, resolve } = require('node:path')
// A turn as long as real ones: words between the work, a command that fails and works later, and helpers. Told to, it
// holds on where it runs the tests again, until `go-on` is there.
module.exports = async (t, { tool, words, stopped, as }) => {
  if (t !== 'work in parts') return
  const file = resolve('kept.txt'), free = () => true, held = join(process.env.HOME, 'go-on')
  const read = () => tool('Read', { file_path: file }, { free, run: () => [fs.readFileSync(file, 'utf8')] })
  const change = line => tool('Edit', { file_path: file, old_string: 'three', new_string: 'three\n' + line }, { free, run: () => { fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('three', 'three\n' + line)); return ['Updated', { filePath: file, structuredPatch: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 2, lines: [' three', '+' + line] }] }] } })
  const tests = run => tool('Bash', { command: 'npx vitest run --config packages/notes/vitest.config.ts --reporter dot 2>&1 | tail -40' }, { free, run })
  fs.writeFileSync(file, 'three\n')
  await words('I’ll look at how notes are kept.')
  for (let i = 0; i < 4; i++) await read()
  await words('A note is only kept when the window closes, so one that stops early loses it. I’m going to keep each one as it is written.')
  await change('four'); await change('five'); await change('six')
  await tests(() => { throw Error('1 test failed') })
  await words('One test fails, so I’m fixing it.')
  await change('seven')
  await tool('Agent', { description: 'Look for other lists', prompt: 'Look for other lists', subagent_type: 'general-purpose' }, { free, run: async (_, id) => { as(id, 'h2'); await read(); await read(); as(null, 'h1'); return ['None', { agentId: 'h2' }] } })
  await tests(async () => { while (!fs.existsSync(held) && !stopped()) await new Promise(done => setTimeout(done, 50)); return ['ok'] })
  fs.rmSync(file)
  return 'Each note is kept as it is written now, and every test passes.'
}
