'use strict'
// What a right click gives in any text that can be written in: the usual Mac menu, and for a
// Page's text the kinds its block can become. `turns` is [kind, name, chosen], from the page.
function editMenu({ editFlags: can, misspelledWord: wrong, dictionarySuggestions: right, selectionText }, turns, { replace, lookUp, turn, discuss, comment, note, deck }) {
  const word = selectionText.trim().replace(/\s+/g, ' '), line = { type: 'separator' }
  return [
    ...(wrong ? [...(right.length ? right.map(label => ({ label, click: () => replace(label) })) : [{ label: 'No Guesses Found', enabled: false }]), line] : []),
    ...(word ? [{ label: `Look Up “${word.length > 24 ? word.slice(0, 24).trimEnd() + '…' : word}”`, click: lookUp }, line] : []),
    ...(discuss ? [{ label: 'Discuss with First mate', click: discuss }] : []),
    ...(comment ? [{ label: 'Comment', click: comment }] : []),
    ...(discuss || comment ? [line] : []),
    // On a Page's text, what the app's own menu has for any other thing. A comment is its note.
    ...(turns.length && (note && !comment || deck) ? [...(note && !comment ? [{ label: 'Add a Note', click: note }] : []), ...(deck ? [{ label: 'Below Deck', click: deck }] : []), line] : []),
    { role: 'cut', enabled: can.canCut },
    { role: 'copy', enabled: can.canCopy },
    { role: 'paste', enabled: can.canPaste },
    { role: 'pasteAndMatchStyle', label: 'Paste Without Formatting', enabled: can.canPaste },
    ...(turns.length ? [line, { label: 'Turn Into', submenu: turns.map(([kind, label, checked]) => ({ label, type: 'checkbox', checked, click: () => turn(kind) })) }] : []),
  ]
}
module.exports = { editMenu }
