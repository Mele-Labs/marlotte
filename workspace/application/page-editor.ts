import {
  editPage,
  pageConflict,
  pageSave,
  type PageDocument,
  type PagePart,
  type PageReceipt,
  type PageSave,
  type PageVersion,
} from '../model/page'

// Optional owner-only, single-Ship adapter. The host verifies scope and owns
// receipt reconciliation. No IPC, credentials or startup reads in this view.
export type PageHost = {
  readonly ship: string
  read(input: { ship: string; page: string; revision?: number }): Promise<PageVersion>
  save(input: PageSave, idempotencyKey: string): Promise<PageReceipt>
}
export {
  changeBlock,
  editPage,
  insertBlock,
  isListed,
  moveBlock,
  newPage,
  numeral,
  ordinals,
  removeBlock,
  renamePage,
  pageParts,
  pageSave,
  readBlock,
  restorePage,
  settleLists,
  settlePage,
  type PageDocument,
  type PagePart,
  type PageVersion,
} from '../model/page'

export { joinPage } from '../model/page-join'
export {
  cutRich,
  DEEPEST,
  hasStyle,
  joinRich,
  HEADINGS,
  linksTo,
  linkTo,
  MARKS,
  readRich,
  readText,
  restyle,
  retype,
  rich,
  stretches,
  styled,
  stylesAt,
  writeRich,
  type BlockKind,
  type Mark,
  type MarkKind,
  type Rich,
  type Stretch,
  type Style,
} from '../model/page-text'

// The owner's Pages through the trusted host, which holds the keys, the drafts on this
// Mac and every unanswered save. This view names a draft and sends its text.
export type PageDraft = { id: string; page: string | null; base: number; title: string; parts: PagePart[] }
// What a Page belongs to. A Page nobody has moved belongs to its Ship.
export type PagePlace = { kind: 'ship' } | { kind: 'mission' | 'voyage'; id: string }
export type PageChange = { kind: 'move'; place: PagePlace } | { kind: 'archive' | 'unarchive' }
export type Arranged = { state: 'arranged' | 'conflict' | 'unknown' | PageTrouble; code?: string; arrangement?: { number: number; place: PagePlace; archived: boolean } }
// Where it is and the number a change is made from, when the Engine can hold that.
type Placed = { place?: PagePlace; number?: number; archived?: boolean }
export type ListedPage = Placed & { page: string; title: string; revision: number; saved_at: string; by?: string; arranged?: { by: string; at: string; only?: true } }
export type ListedDraft = { id: string; page: string | null; title: string; at: number; pending: boolean; conflict: boolean; his?: true; place?: PagePlace }
export type PageTrouble = 'unavailable' | 'unsupported' | 'refused'
export type PageList = { state: 'ok' | PageTrouble; pages?: ListedPage[]; places?: boolean; drafts: ListedDraft[]; unreadable: number | null }
export type PageSaid = {
  state: 'saved' | 'conflict' | 'unknown' | PageTrouble | 'unsent' | 'unkept' | 'stale'
  pending?: boolean
  code?: string
  draft?: PageDraft
  version?: PageVersion
  keys?: string[]
  current?: PageVersion
  // With `current`, the revision this text began from.
  from?: PageVersion
  by?: string
  // An automatic save asked for too soon: how long until one may go, in milliseconds.
  wait?: number
}
export type PageUnread = { state: PageTrouble; code?: string }
// `by` is who saved it, as `kind:id`, and `at` is when. An older Engine doesn't say.
export type PageFound = { state: 'ok'; version: PageVersion; by?: string; at?: string } | PageUnread
export type PagesPort = {
  list(): Promise<PageList>
  // The saved Pages alone, without the drafts.
  latest(): Promise<{ state: 'ok'; pages: ListedPage[] } | PageUnread>
  read(page: string, revision?: number): Promise<PageFound>
  // `his` when his own typing or press already let that text out, so it can go without another.
  draft(id: string): Promise<{ state: 'ok'; draft: PageDraft; pending: boolean; conflict: PageVersion | null; his?: true } | { state: 'gone' | 'failed' }>
  // `from` is the revision the draft stood on, once a newer one was joined into it.
  keep(draft: PageDraft, from?: number): Promise<{ state: 'kept' | 'stale' | 'failed' }>
  // `agreed` is the revision the owner was asked about, or true to discard whatever the Engine has.
  discard(id: string, agreed?: number | true): Promise<{ state: 'dropped'; version?: PageVersion } | { state: 'earlier'; version: PageVersion } | { state: 'held' | 'failed' } | PageUnread>
  useSaved(draft: PageDraft): Promise<{ state: 'ok' | 'earlier'; version: PageVersion } | { state: 'failed' } | PageUnread>
  // Without a press of Save, only words the owner has just written go out. Others are `unsent`.
  save(draft: PageDraft, mine?: boolean): Promise<PageSaid>
  // `base` is the number of the arrangement he saw. Offered only when `list` says `places`.
  arrange?(page: string, base: number, change: PageChange): Promise<Arranged>
  // Where a Page not yet saved will belong.
  place?(draft: string, place: PagePlace): Promise<{ state: 'kept' | 'failed' }>
  // Opens a web or email address outside Marlotte. False for any address but the one just pressed.
  follow(address: string): Promise<boolean>
  // Told at once when another revision was joined into the text on screen.
  joined(draft: PageDraft): void
  // Called when the desktop knows that a Page was saved, as by First mate's session in this app.
  changed(fn: (page: string) => void): () => void
}

export type Page = {
  id: string
  doc: PageDocument
  source: string
  pending?: string
  outcome?: string
  conflict?: ReturnType<typeof pageConflict>
}

// Never overwrite a draft with a late read. A save needs both a receipt
// and a read of that exact revision, including every retained paragraph.
export async function savePage(page: Page, adapter: PageHost, key: string, refresh: () => void) {
  const ship = page.doc.ship
  if (page.pending || page.conflict || page.source || adapter.ship !== ship) return
  const doc = page.doc
  let input: PageSave
  try {
    input = pageSave(doc)
  } catch {
    page.outcome = 'Check the title and block text before saving.'
    refresh()
    return
  }
  page.pending = key
  page.outcome = 'Saving…'
  refresh()
  try {
    const receipt = await adapter.save(input, key)
    if (receipt.conflict) {
      page.conflict = pageConflict(doc, receipt)
      page.outcome = 'Another edit was saved. Your draft is still here.'
    } else {
      const { page: id, revision } = receipt
      if (
        !receipt.id ||
        !id ||
        revision !== (doc.base?.revision ?? 0) + 1 ||
        (doc.base && doc.base.page !== id)
      )
        throw Error()
      const v = await adapter.read({ ship, page: id, revision })
      const parts = pageSave(doc).change.paragraphs
      if (
        adapter.ship !== ship ||
        v.ship !== ship ||
        v.page !== id ||
        v.revision !== revision ||
        v.title !== doc.title ||
        parts.length !== v.paragraphs.length ||
        !parts.every((part, i) => {
          const saved = v.paragraphs[i]
          return typeof part === 'string'
            ? part === saved.text
            : part.text === saved.text && (part.id === null || part.id === saved.id)
        })
      )
        throw Error()
      page.doc = editPage(v)
      page.id = id
      page.outcome = 'Saved revision ' + revision
    }
    page.pending = undefined
  } catch {
    // Keep the key and prevent a duplicate creation on uncertain receipt.
    page.outcome = 'Save unconfirmed. Copy your draft before quitting.'
  }
}

export async function loadPage(host: PageHost, ship: string, page: string): Promise<Page> {
  if (ship !== host.ship) throw Error()
  const v = await host.read({ ship, page })
  if (host.ship !== ship || v.ship !== ship || v.page !== page) throw Error()
  return { id: page, doc: editPage(v), source: '' }
}
