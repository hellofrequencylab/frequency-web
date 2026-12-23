import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// UNDO AN IMPORT, AND SAY WHAT STAYED. One statement removes the lot. When the database refuses it, one
// contact is usually the cause, so the import is split until only the contacts that cannot go are left.
// A contact who has written to the Space stays: their messages need a sender, and nothing here removes
// or rewrites a message.
//
// authz-delegated: rollbackImport has matched the import to its creator and re-checked their access to
// the Space (or the platform list) before it passes these ids.

export interface KeptContact {
  id: string
  name: string
  reason: string
}
interface UndoOutcome {
  deleted: number
  kept: KeptContact[]
}

const WROTE_TO_YOU = 'They have messages in your Inbox, and those messages need a sender.'
const IN_USE = 'Something else in the Space still uses this contact.'
export const COULD_NOT_REMOVE = 'We could not remove this contact just now. Undo the import again to retry.'

type DbError = { code?: string; message?: string }
type Row = { id: string; display_name: string | null; email: string | null }

function reasonFor(error: DbError): string {
  if (error.code === '23514' && error.message?.includes('comms_messages')) return WROTE_TO_YOU
  return error.code === '23514' || error.code === '23503' ? IN_USE : COULD_NOT_REMOVE
}

const contacts = () => (createAdminClient() as unknown as { from: (t: string) => any }).from('contacts') // eslint-disable-line @typescript-eslint/no-explicit-any

/** This import's own rows: still a lead nobody edited, or subscribed only because THIS import confirmed
 *  them (LIVE-2312). Repeated on every delete, so someone who subscribes meanwhile is left alone. */
function ownRows<Q extends { eq: (column: string, value: string) => Q }>(
  query: Q, spaceId: string, batchId: string, consent: 'unknown' | 'subscribed',
): Q {
  const own = query.eq('space_id', spaceId).eq('meta->>import_batch', batchId).eq('source', 'import').eq('consent_state', consent)
  return consent === 'subscribed' ? own.eq('meta->consent_attestation->>import', batchId) : own
}

/** Throws when the list cannot be read, so an undo that did nothing never looks finished. */
export async function deleteImportedContacts(spaceId: string, batchId: string): Promise<UndoOutcome> {
  const outcome: UndoOutcome = { deleted: 0, kept: [] }
  for (const consent of ['unknown', 'subscribed'] as const) {
    const own = (query: any) => ownRows(query, spaceId, batchId, consent) // eslint-disable-line @typescript-eslint/no-explicit-any
    const all = await own(contacts().delete()).select('id')
    if (!all.error) {
      outcome.deleted += all.data?.length ?? 0
      continue
    }
    const remove = async (rows: Row[]): Promise<void> => {
      if (!rows.length) return
      const { data, error } = await own(contacts().delete().in('id', rows.map((row) => row.id))).select('id')
      if (!error) {
        outcome.deleted += data?.length ?? 0
      } else if (rows.length === 1 || !['23514', '23503'].includes(error.code)) {
        // One contact, or a fault that splitting the list cannot get around.
        const reason = reasonFor(error)
        outcome.kept.push(...rows.map((row) => ({ id: row.id, name: row.display_name?.trim() || row.email || 'A contact', reason })))
      } else {
        const half = Math.ceil(rows.length / 2)
        await remove(rows.slice(0, half))
        await remove(rows.slice(half))
      }
    }
    // Read by id, so removing one page never makes the next page skip anyone.
    for (let after = ''; ;) {
      let page = own(contacts().select('id, display_name, email'))
      if (after) page = page.gt('id', after)
      const { data, error } = await page.order('id', { ascending: true }).limit(200)
      if (error || !data) throw new Error('import contacts could not be read')
      await remove(data as Row[])
      if (data.length < 200) break
      after = data[data.length - 1].id
    }
  }
  return outcome
}
