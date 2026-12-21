'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import {
  READ_CONSOLE_PATH,
  cutoffDaySchema,
  freezeRead,
  parseSavedReads,
  readAtCutoff,
  serializeSavedReads,
  type FreezeRefusal,
} from '@/lib/fifth-seat/cutoff'
import { listClassedSeats, listSeatEvents, loadSavedReads, saveSavedReads } from '@/lib/fifth-seat/reservations'
import { parseInput } from '@/lib/validation'

// The write half of the read at a cut-off (LIVE-4606): freezing a read, so the same day gives the same
// answer for good. Site Admin and up, the same gate as the Console page; the action checks it again
// itself, because a page that hides a button is not a gate.
//
// The form sends ONE thing: the cut-off day. Every number is computed here, on the server, from the seat
// log and the classes as they stand. Nothing a browser sends is ever saved as a count. The rules (when a
// read may be frozen, and that the first freeze wins) are in lib/fifth-seat/cutoff.ts.

export type FreezeResult =
  /** `already` is true when a read was frozen for that day before this ask. Nothing changed. */
  | { ok: true; already: boolean }
  | { ok: false; error: string }

const WHY_NOT: Record<FreezeRefusal, string> = {
  not_ended: 'That day has not ended in Pacific time, so its read cannot be frozen yet.',
  sign_ins_unread:
    'The sign-in records could not be read, so test and unconfirmed accounts may be counted as real. Nothing was frozen. Try again in a minute.',
  saved_unreadable: 'Some saved reads could not be read, so nothing was frozen and nothing was written over.',
}
const NOT_A_DAY = 'That is not a day this page can read. Choose the cut-off day again.'
const NOT_SAVED = 'That could not be saved just now. Nothing was changed. Try again in a minute.'
/** How many times a freeze starts over when someone else saved first. Each try loads what they saved. */
const SAVE_TRIES = 3

export async function freezeCutoffRead(_previous: FreezeResult | null, formData: FormData): Promise<FreezeResult> {
  const { profileId } = await requireAdmin('admin')
  let day: string
  try {
    day = parseInput(cutoffDaySchema, formData.get('cutoff'))
  } catch {
    return { ok: false, error: NOT_A_DAY }
  }

  const now = new Date()
  let already: boolean
  try {
    // The log before the seats. Only a day that is over can be frozen, and for such a day a seat made
    // while the two are being read is later than the cut-off, and an account removed meanwhile is simply
    // gone: neither can look like a seat the log has no line for.
    const log = await listSeatEvents()
    const classed = await listClassedSeats()
    const read = readAtCutoff({ day, log, seats: classed.seats, signInsRead: classed.signInsRead })
    // What is saved is read last, right before the write, so a read someone froze a moment ago is kept.
    // The write then proves nothing was saved in between (it hands back the stamp it loaded). When two
    // people freeze two days at the same moment, the second one is told so, loads what the first one
    // saved and adds its own day to it, instead of writing over it.
    let outcome: ReturnType<typeof freezeRead>
    for (let tries = 1; ; tries += 1) {
      const kept = await loadSavedReads()
      outcome = freezeRead({ saved: parseSavedReads(kept.value), read, now, by: profileId })
      if (outcome.status !== 'frozen') break
      const result = await saveSavedReads(serializeSavedReads(outcome.reads), profileId, kept.stamp)
      if (result === 'saved') break
      if (result === 'failed' || tries === SAVE_TRIES) return { ok: false, error: NOT_SAVED }
    }
    if (outcome.status === 'refused') return { ok: false, error: WHY_NOT[outcome.reason] }
    already = outcome.status === 'already_frozen'
  } catch (error) {
    console.error('[fifth-seat] freezing a read failed', error instanceof Error ? error.message : error)
    return { ok: false, error: NOT_SAVED }
  }

  revalidatePath(READ_CONSOLE_PATH)
  return { ok: true, already }
}
