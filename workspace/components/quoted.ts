import { escape as e } from '../design/ui'

// The owner's words as recorded. A long answer shows its first lines, the rest one press away.
const LONG = 280
export const folds = (said: string) => said.length > LONG || said.split('\n').length > 3
export function quoted(html: string, said: string, key: string): string {
  if (!folds(said)) return `<p data-said>${html}</p>`
  return `<details data-said data-evidence="said-${e(key)}"><summary><span>${html}</span><span data-more>Show all</span><span data-less>Show less</span></summary></details>`
}
