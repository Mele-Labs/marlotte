'use strict'
// The owner's own presses in this app: each one's key and a digest of its words, one to a line, so what the Engine
// holds under the owner's name can be told from what was pressed here. The app writes them (sitting.cjs), and First
// mate's tools read them before a step starts (tools-server.cjs).
// This tells apart, it does not protect. A program running as the owner can add a line here and have its own words
// count as theirs, as one that can read the owner's credential can record in their name.
const { join } = require('node:path'), { createHash } = require('node:crypto')
const { readText } = require('./private-files.cjs')

const fileIn = folder => join(folder, 'presses-v1.jsonl')
const proof = ({ key, body }) => JSON.stringify([key, createHash('sha256').update(String(body.resolution ?? body.judgment ?? body.reason)).digest('hex')])
// Whether an entry is one of them. With no file, or none that can be read, none is.
function read(folder) {
  let lines
  try { lines = new Set(readText(fileIn(folder)).split('\n')) } catch { lines = new Set() }
  return entry => lines.has(proof(entry))
}
module.exports = { fileIn, proof, read }
