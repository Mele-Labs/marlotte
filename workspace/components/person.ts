// A crew role or alias, as the owner reads it.
export const providers = new Map([['claude', 'Claude'], ['anthropic', 'Claude'], ['codex', 'Codex'], ['openai', 'OpenAI']])
export function person(id: string): string {
  if (id === 'ux-principal') return 'UX Principal'
  if (id === 'architecture-principal') return 'Architecture Principal'
  // A crew alias that ends in its provider, such as first-mate-claude, names the role and the provider.
  const tail = /^(.+)-(claude|codex)$/.exec(id)
  if (tail) return person(tail[1]) + ' (' + providers.get(tail[2]) + ')'
  return id.replaceAll('-', ' ').replace(/^[a-z]/, c => c.toUpperCase())
}
