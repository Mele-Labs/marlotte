// How a press ends. One that checked nothing, or was asked for a part it hasn't got, has failed, and never looks passed.
const none = (asked, names) => { console.error(`No part is named “${asked}”. The parts are:\n  ${[...new Set(names)].join('\n  ')}`); process.exit(1) }
exports.none = none
/** The parts whose name has the words asked for in it, or all of them. */
exports.chosen = (parts, asked) => { const some = parts.filter(([name]) => !asked || name.includes(asked)); return some.length ? some : none(asked, parts.map(([name]) => name)) }
/** With what was asked for and the names there are, one that found no such part says which there are. */
exports.ended = (ran, failed, asked, names) => { if (!ran && asked) none(asked, names); console.log(ran ? `${ran - failed}/${ran} passed` : 'Nothing was checked.'); process.exit(ran && !failed ? 0 : 1) }
