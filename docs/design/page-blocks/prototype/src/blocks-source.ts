// What a Page keeps for each block: ordinary Markdown. A file or a check is a code fence whose first line
// names it after its language, with a copy of the words inside. A decision is a link on its own words.
// An app that knows none of this still shows the code or the words, and saves them back unchanged.
export type FileBlock = { kind: 'file'; path: string; from: number; to: number; on: string; at: string; show: 'code' | 'changes'; against: string; side: boolean; wrap: boolean; numbers: boolean; fixed: boolean; raw: boolean; inside: string; text: string }
export type DecisionBlock = { kind: 'decision'; id: string; revision: number; fixed: boolean; asks: boolean; text: string }
export type CheckBlock = { kind: 'check'; id: string; on: string; output: boolean; text: string }
export type Block = FileBlock | DecisionBlock | CheckBlock

const FENCE = /^(`{3,})[^`\n ]* marlotte:(file|check)\/([^`\n? ]+)(?:\?([^`\n ]*))?\n(?:([^]*)\n)?\1$/
const LINK = /^\[((?:\\[^]|[^\\[\]])+)\]\(marlotte:decision\/([\w-]+)(?:\?([^\s()]*))?\)$/
const LANGUAGE: Record<string, string> = { ts: 'ts', js: 'js', mjs: 'js', json: 'json', css: 'css', rs: 'rust', swift: 'swift', sh: 'sh', md: 'md', markdown: 'md', yml: 'yaml' }

export function readBlock(source: string): Block | undefined {
  const [, words, id, asked] = LINK.exec(source) ?? []
  if (id) { const q = new URLSearchParams(asked); return { kind: 'decision', id, revision: Number(q.get('rev') ?? 1), fixed: q.has('fixed'), asks: q.get('question') !== 'off', text: words.replace(/\\([[\]\\])/g, '$1') } }
  const [, fence, kind, where, query, text = ''] = FENCE.exec(source) ?? []
  if (!fence) return
  const q = new URLSearchParams(query), on = q.get('on') ?? 'main'
  if (kind === 'check') return { kind: 'check', id: where, on, output: q.has('output'), text }
  const [from, to] = (q.get('lines') ?? '1-1').split('-').map(Number)
  return { kind: 'file', path: decodeURIComponent(where), from, to, on, at: q.get('at') ?? '', show: q.get('show') === 'changes' ? 'changes' : 'code', against: q.get('against') ?? 'main', side: q.has('side'), wrap: q.get('wrap') !== 'off', numbers: q.get('numbers') !== 'off', fixed: q.has('fixed'), raw: q.has('raw'), inside: q.get('in') ?? '', text }
}
// Only what differs from the usual is written.
export function writeBlock(b: Block): string {
  const all = (pairs: [string, string | false][]) => { const on = pairs.filter(([, v]) => v !== false).map(([k, v]) => (v ? `${k}=${encodeURIComponent(v as string).replace(/%2F/g, '/').replace(/%3A/g, ':')}` : k)); return on.length ? '?' + on.join('&') : '' }
  if (b.kind === 'decision') return `[${b.text.replace(/[[\]\\]/g, '\\$&')}](marlotte:decision/${b.id}${all([['rev', String(b.revision)], ['fixed', b.fixed && ''], ['question', b.asks ? false : 'off']])})`
  const fence = '`'.repeat(Math.max(3, ...[...b.text.matchAll(/^\s*(`+)/gm)].map(([, x]) => x.length + 1))), body = b.text ? b.text + '\n' : ''
  if (b.kind === 'check') return `${fence}sh marlotte:check/${b.id}${all([['on', b.on], ['output', b.output && '']])}\n${body}${fence}`
  const path = b.path.split('/').map(encodeURIComponent).join('/')
  return `${fence}${LANGUAGE[/\.(\w+)$/.exec(b.path)?.[1] ?? ''] ?? 'text'} marlotte:file/${path}` + all([['lines', `${b.from}-${b.to}`], ['on', b.on], ['at', b.at || false], ['show', b.show === 'changes' && 'changes'], ['against', b.show === 'changes' && b.against], ['side', b.side && ''], ['wrap', !b.wrap && 'off'], ['numbers', !b.numbers && 'off'], ['fixed', b.fixed && ''], ['raw', b.raw && ''], ['in', b.inside || false]]) + `\n${body}${fence}`
}
