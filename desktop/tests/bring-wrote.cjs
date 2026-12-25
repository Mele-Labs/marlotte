'use strict'
// Which changes to a file beside the store are the owner's, and which only opening Marlotte makes. The files are in the
// forms that the app writes them in; desktop/tests/installed.cjs has the real app write them.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs'), path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { keeper } = require('../keeper.cjs')
const { since, stored } = require('../bring-wrote.cjs')

const crew = 'fixture.crew-hosts/marlotte', at = { profile: 'Profile', crew }
const [A, B, C] = ['a', 'b', 'c'].map(x => `${x.repeat(8)}-1111-4111-8111-111111111111`)
const bytes = files => Object.fromEntries(Object.entries(files).map(([file, value]) => [`${crew}/${file}`, Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))]))
const found = (had, now) => since(bytes(now), bytes(had), at)
const DRAFTS = 'own-drafts-v1/drafts.json', PRESSES = 'presses-v1.jsonl', PENDING = 'sitting-abc123/pending.json', MESSAGES = 'first-mate-messages.own.json', MERGES = 'merges-v1.jsonl'
const pressed = { id: A, at: '2026-12-24T10:00:00.000Z', text: 'Pressed, not gone yet', pictures: [{ name: 'x.png', file: 'f'.repeat(64) }] }
const box = { text: 'Half a sentence', since: '2026-12-24T09:00:00.000Z', sent: [{ ...pressed, later: true }], carried: [{ key: 've_1:ve_2', press: A }] }
const answer = { key: 'desktop-1', target: 've_9', state: 'sending', at: 1, input: { voyage: 'reminders', kind: 'decision', supersedes: 've_9', body: { resolution: 'Yes' } } }
const note = { key: B, place: { key: 'page:' + C, title: 'Plan' }, words: 'A note' }

test('what opening writes by itself is not the owner’s', () => {
  const drafts = (drafts, now = {}) => [{ [DRAFTS]: { at: 1, ...drafts } }, { [DRAFTS]: { at: 2, ...now } }]
  for (const [what, [had, now]] of Object.entries({
    'the time and the order': drafts({ 'first-mate': box }, { 'first-mate': Object.fromEntries(Object.entries(box).reverse()) }),
    'when its record began': drafts({ 'first-mate': box }, { 'first-mate': { ...box, since: '2026-12-25T09:00:00.000Z' }, engineer: { text: '', since: '2026-12-25T09:00:00.000Z' } }),
    'a press that waits for the owner now': drafts({ 'first-mate': box }, { 'first-mate': { ...box, sent: [{ ...pressed, later: 'held' }] } }),
    'a press that the Engine has now': drafts({ 'first-mate': box }, { 'first-mate': { ...box, sent: [{ ...pressed, kept: C, asked: true }], carried: [{ key: 've_1:ve_2', press: A, message: C }] } }),
    'one that is gone from the box as it was sent': drafts({ 'first-mate': box }, { 'first-mate': { ...box, sent: [] } }),
    'a file that can’t be read, set aside': [{ [DRAFTS]: 'half of it' }, { 'own-drafts-v1/drafts-unread-1798180193771.json': 'half of it' }],
    'fields on a Voyage': [{ 'voyage-drafts-v1/drafts.json': { at: 1, fields: { a: 'x', b: '' }, talk: { t: 'old' } } }, { 'voyage-drafts-v1/drafts.json': { at: 2, talk: { t: 'old' }, fields: { b: '', a: 'x' } } }],
    'a note whose draft became a Page': [{ 'report-drafts-v1/drafts.json': { at: 1, drafts: { ['page:' + C]: note } } }, { 'report-drafts-v1/drafts.json': { at: 2, drafts: { 'page:other': { ...note, place: { key: 'page:other', title: 'Plan' } } } } }],
    'a sent note that found its Page': [{ [`report-outbox-v1/${B}.json`]: { key: B, draft: C, refused: false, input: { note: 'n' } } }, { [`report-outbox-v1/${B}.json`]: { key: B, refused: true, input: { note: 'n' } } }],
    'an answer that was cut off': [{ [PENDING]: { version: 1, actions: [answer] } }, { [PENDING]: { version: 1, actions: [{ ...answer, state: 'refused', reason: 'interrupted', tried: true, at: 2 }] } }],
    'the press of an answer that was held': [{ [PENDING]: { version: 1, actions: [answer] }, [PRESSES]: '' }, { [PENDING]: { version: 1, actions: [answer] }, [PRESSES]: '["told"]\n["for","desktop-1","decision ve_9"]\n["desktop-1","digest"]\n' }],
    'that it goes by the presses': [{ [PRESSES]: '["key","proof"]\n' }, { [PRESSES]: '["key","proof"]\n["told"]\n' }],
    'what became of a message': [{ [MESSAGES]: { version: 1, count: 1, messages: { [A]: { ids: { [A]: 'given' } } } } }, { [MESSAGES]: { version: 1, count: 2, messages: { [A]: { ids: { [A]: 'unsure' }, lost: true } } } }],
    'how a merge ended': [{ [MERGES]: '["on","reminders","main"]\n["making","k",1,"c"]\n' }, { [MERGES]: '["on","reminders","main"]\n["making","k",1,"c"]\n["came","k",2,"in",{}]\n' }],
    'a conversation’s own file': [{ 'first-mate.own.json': { session: 's' } }, { 'first-mate.own.json': { session: 's', stopped: { at: 1 } } }],
  })) assert.deepEqual(found(had, now), [], what)
})

test('what the owner wrote or pressed since is named, whatever opening changed beside it', () => {
  const words = 'words that aren’t sent or saved yet', drafts = now => [{ [DRAFTS]: { at: 1, 'first-mate': box } }, { [DRAFTS]: { at: 2, ...now } }, `${words} (own-drafts-v1)`]
  for (const [what, [had, now, says]] of Object.entries({
    'one letter more': drafts({ 'first-mate': { ...box, text: 'Half a sentence.' } }),
    'another picture': drafts({ 'first-mate': { ...box, pictures: [{ name: 'y.png', file: 'e'.repeat(64) }] } }),
    'the same words to someone else': drafts({ 'first-mate': box, engineer: { text: 'Half a sentence' } }),
    'a new press on Send': drafts({ 'first-mate': { ...box, sent: [...box.sent, { ...pressed, id: B }] } }),
    'a decision taken back': drafts({ 'first-mate': { ...box, carried: [{ key: 've_1:ve_2', press: A, dropped: true }] } }),
    'something this build doesn’t know': drafts({ 'first-mate': { ...box, sent: [{ ...pressed, extra: 'theirs' }] } }),
    'a file it can’t read': [{ [DRAFTS]: { at: 1 } }, { [DRAFTS]: 'half of it' }, `${words} (own-drafts-v1)`],
    'where there was no file': [{}, { [DRAFTS]: { at: 1, 'first-mate': { text: 'New' } } }, `${words} (own-drafts-v1)`],
    'a field on a Voyage': [{ 'voyage-drafts-v1/drafts.json': { at: 1, fields: { a: 'x' } } }, { 'voyage-drafts-v1/drafts.json': { at: 2, fields: { a: 'y' } } }, `${words} (voyage-drafts-v1)`],
    'a note': [{ 'report-drafts-v1/drafts.json': { at: 1, drafts: { p: note } } }, { 'report-drafts-v1/drafts.json': { at: 2, drafts: { p: { ...note, words: 'Another' } } } }, `${words} (report-drafts-v1)`],
    'an answer': [{ [PENDING]: { version: 1, actions: [answer] } }, { [PENDING]: { version: 1, actions: [{ ...answer, key: 'desktop-2', input: { ...answer.input, body: { resolution: 'No' } } }] } }, `${words} (sitting-abc123)`],
    'a press': [{ [PRESSES]: '["told"]\n' }, { [PRESSES]: '["told"]\n["go","a","b"]\n' }, 'answers you gave'],
    'a merge that was begun': [{ [MERGES]: '["on","reminders","main"]\n' }, { [MERGES]: '["on","reminders","main"]\n["making","k",1,"c"]\n' }, `${words} (marlotte)`],
    'a message taken back': [{ [MESSAGES]: { messages: { [A]: { ids: { [A]: 'given' } } } } }, { [MESSAGES]: { messages: { [A]: { ids: { [A]: 'given' }, removed: true } } } }, `${words} (marlotte)`],
    'a Page not saved yet': [{ [`page-drafts-v1/${A}.json`]: { text: 'x' } }, { [`page-drafts-v1/${A}.json`]: { text: 'y' } }, `${words} (page-drafts-v1)`],
  })) assert.deepEqual(found(had, now), [says], what)
})

test('a file of a kind that nothing here knows is compared to the byte', () => {
  assert.equal(found({ 'thread-open-v1-x': 'a' }, { 'thread-open-v1-x': 'a' }).length, 0)
  assert.equal(found({ 'thread-open-v1-x': 'a' }, { 'thread-open-v1-x': 'b' }).length, 1)
})

test('a role taken and a message delivered are not the owner’s, and what the crew may do is', t => {
  const dir = fs.mkdtempSync('/private/tmp/d21-wrote-'), keep = keeper({ base: dir, home: 'fixture', profile: 'Profile', ship: 'marlotte', copies: path.join(dir, 'Copies') })
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const made = (name, more = '') => { const file = path.join(dir, name), db = new DatabaseSync(file); db.exec(`CREATE TABLE authority_request (id, kind, state); CREATE TABLE authority_authorization (id); CREATE TABLE authority_log (seq); CREATE TABLE crew_message (id); CREATE TABLE crew_message_state (message, read_at);
    INSERT INTO authority_request VALUES ('rq_1', 'grant', 'pending'); INSERT INTO crew_message VALUES ('ms_1'); INSERT INTO crew_message_state VALUES ('ms_1', NULL); ${more}`); db.close(); return file }
  const had = made('had'), after = (name, more) => stored(keep, made(name, more), had)
  assert.deepEqual(after('opened', `INSERT INTO authority_request VALUES ('rq_2', 'bind', 'pending'); INSERT INTO authority_log VALUES (1); UPDATE crew_message_state SET read_at = 1`), [])
  assert.deepEqual(after('allowed', `UPDATE authority_request SET state = 'granted'`), ['what your crew may do'])
  assert.deepEqual(after('given', `INSERT INTO authority_authorization VALUES ('aa_1')`), ['what your crew may do'])
  assert.deepEqual(after('sent', `INSERT INTO crew_message VALUES ('ms_2'); INSERT INTO crew_message_state VALUES ('ms_2', NULL)`), ['a message to your crew'])
  assert.deepEqual(stored(keep, had).sort(), ['a message to your crew', 'what your crew may do'])
})
