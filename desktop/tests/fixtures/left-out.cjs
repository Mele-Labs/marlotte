'use strict'
// Files that Git leaves out of a merge without a clash, for the tests of what it left out.
const fs = require('node:fs'), { join } = require('node:path'), { git } = require('./handing-over.cjs')

const OLD = 'a1\na2\na3\na4\na5\na6\na7\na8\n', NEW = 'b1\nb2\n', EDIT = OLD.replace('a2\n', 'a2\nput in\n'), TRIM = 'a1\n'
const put = (dir, files) => { for (const [f, text] of Object.entries(files)) { const at = join(dir, f); if (text === null) fs.rmSync(at); else { fs.mkdirSync(join(at, '..'), { recursive: true }); fs.writeFileSync(at, text) } } }
// All but the crew's own copy, which is in the project's folder.
const add = dir => git(dir, 'add', '-A', '--', '.', ':!.claude')
// Each as it was, on one side, on the other, and the files that go.
const GONE = {
  'the target there with the old content': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': OLD }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'the target there as the other side has it, moved and edited': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': EDIT }, { 'one.js': null, 'moved.js': EDIT }, ['one.js']],
  'only lines taken out': [{ 'one.js': OLD }, { 'one.js': TRIM, 'moved.js': OLD }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'a whole folder moved': [{ 'src/one.js': OLD, 'src/two.js': OLD.replaceAll('a', 'c') }, { 'src/one.js': NEW, 'lib/one.js': OLD }, { 'src/one.js': null, 'src/two.js': null, 'lib/one.js': OLD, 'lib/two.js': OLD.replaceAll('a', 'c') }, ['src/one.js']],
  'split on one side': [{ 'one.js': OLD }, { 'one.js': 'a1\na2\na3\n', 'moved.js': OLD, 'rest.js': 'a4\na5\na6\na7\na8\n' }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'copied to more than one place': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': OLD, 'more.js': OLD }, { 'one.js': null, 'moved.js': OLD, 'other.js': EDIT }, ['one.js']],
}
module.exports = { EDIT, GONE, NEW, OLD, TRIM, add, put }
