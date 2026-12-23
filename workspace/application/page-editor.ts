import {
  editPage,
  pageConflict,
  pageSave,
  type PageDocument,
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
  newPage,
  removeBlock,
  renamePage,
  pageSave,
  type BlockKind,
  type PageDocument,
} from '../model/page'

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
