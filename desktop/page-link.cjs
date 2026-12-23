'use strict'
// A link in a Page, opened in the owner's own browser or mail app. Only a web or email address
// goes: any other kind could start a program, or open a file, on this Mac.
const KINDS = ['http:', 'https:', 'mailto:']
function pageLink(address) {
  if (typeof address !== 'string' || address.length > 8192 || /[\s\0-\x1f\x7f\\]/.test(address) || !/^(https?:\/\/|mailto:)/i.test(address)) return
  try {
    const url = new URL(address)
    return KINDS.includes(url.protocol) ? url.href : undefined
  } catch {}
}
// `open` is Electron's shell.openExternal. True once the Mac has taken it.
async function followLink(address, open) {
  const url = pageLink(address)
  if (!url) return false
  try {
    await open(url)
    return true
  } catch {
    return false
  }
}
module.exports = { pageLink, followLink }
