// PEOPLE WHO LEFT, IN NUMBERS (EMAIL-239). Email settings listed every suppressed address as "Unsubscribed" or
// "Left every Space", so a reply that said no, a bounced address and a staff block all read like an unsubscribe.
// This module names each row by what really happened and which list the person came from, and folds the rows
// into the counts the settings page draws: by kind, by list, and by month. Pure, so it is tested without a database.

export type LeftKind = 'unsubscribed' | 'declined' | 'bounced' | 'spam' | 'blocked'
export type LeftList = 'imported' | 'outreach' | 'members' | 'other'

export interface LeftRow {
  email: string
  reason: string | null
  isGlobal: boolean
  createdAt: string
  /** contacts.source for this address in the Space, null when it is not a contact or the read failed. */
  source: string | null
}

export const LEFT_KINDS: readonly LeftKind[] = ['unsubscribed', 'declined', 'bounced', 'spam', 'blocked']
export const LEFT_LISTS: readonly LeftList[] = ['imported', 'outreach', 'members', 'other']

export const LEFT_KIND_WORD: Record<LeftKind, string> = {
  unsubscribed: 'Unsubscribed',
  declined: 'Said no by reply',
  bounced: 'Bounced',
  spam: 'Marked as spam',
  blocked: 'Blocked',
}

export const LEFT_LIST_WORD: Record<LeftList, string> = {
  imported: 'Imported contacts',
  outreach: 'Outreach leads',
  members: 'Members and sign-ups',
  other: 'Other',
}

/** What happened, from email_suppressions.reason. An unknown reason on the Space's own row is an opt-out (the
 *  old screen's reading); an unknown global row is a block, since nobody unsubscribes from every Space at once. */
export function leftKind(reason: string | null, isGlobal: boolean): LeftKind {
  const r = (reason ?? '').toLowerCase()
  if (r === 'flowweb_declined' || r === 'declined') return 'declined'
  if (r === 'complaint') return 'spam'
  if (r.includes('bounce')) return 'bounced'
  if (r === 'unsubscribe') return 'unsubscribed'
  if (r === 'manual') return 'blocked'
  return isGlobal ? 'blocked' : 'unsubscribed'
}

/** Which list the person came from, from contacts.source. */
export function leftList(source: string | null): LeftList {
  const s = (source ?? '').toLowerCase()
  if (s.startsWith('import')) return 'imported'
  if (s === 'flowweb' || s === 'found_event' || s.startsWith('lead_')) return 'outreach'
  if (s === 'signup' || s === 'beta_waitlist' || s === 'team' || s === 'referral' || s === 'scan_invite') return 'members'
  return 'other'
}

/** One row's line on the list: what happened, and for a block or bounce, that it holds for every Space. */
export function leftLine(row: LeftRow): string {
  const kind = leftKind(row.reason, row.isGlobal)
  const word = kind === 'blocked' && row.isGlobal ? 'Blocked by Frequency' : LEFT_KIND_WORD[kind]
  return row.reason === 'soft_bounce_repeat' ? 'Kept bouncing' : word
}

export interface LeftSummary {
  total: number
  byKind: { kind: LeftKind; count: number }[]
  /** Each list with any rows: how many left, and how many of those unsubscribed. */
  byList: { list: LeftList; count: number; unsubscribed: number }[]
  /** The last six calendar months, oldest first, each kind counted (UTC months). */
  months: { key: string; label: string; counts: Record<LeftKind, number>; total: number }[]
  /** Unsubscribes in the last 7 days and the 7 before. */
  unsubscribedThisWeek: number
  unsubscribedWeekBefore: number
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY = 86_400_000

function zero(): Record<LeftKind, number> {
  return { unsubscribed: 0, declined: 0, bounced: 0, spam: 0, blocked: 0 }
}

export function leftSummary(rows: readonly LeftRow[], now: Date = new Date()): LeftSummary {
  const kinds = zero()
  const lists = new Map<LeftList, { count: number; unsubscribed: number }>()
  const months: LeftSummary['months'] = []
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    months.push({ key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, label: MONTH[d.getUTCMonth()], counts: zero(), total: 0 })
  }
  let thisWeek = 0
  let weekBefore = 0
  for (const r of rows) {
    const kind = leftKind(r.reason, r.isGlobal)
    kinds[kind] += 1
    const list = leftList(r.source)
    const l = lists.get(list) ?? { count: 0, unsubscribed: 0 }
    l.count += 1
    if (kind === 'unsubscribed') l.unsubscribed += 1
    lists.set(list, l)
    const at = Date.parse(r.createdAt)
    if (!Number.isFinite(at)) continue
    const d = new Date(at)
    const m = months.find((x) => x.key === `${d.getUTCFullYear()}-${d.getUTCMonth()}`)
    if (m) {
      m.counts[kind] += 1
      m.total += 1
    }
    if (kind === 'unsubscribed') {
      const age = now.getTime() - at
      if (age >= 0 && age < 7 * DAY) thisWeek += 1
      else if (age >= 7 * DAY && age < 14 * DAY) weekBefore += 1
    }
  }
  return {
    total: rows.length,
    byKind: LEFT_KINDS.map((kind) => ({ kind, count: kinds[kind] })),
    byList: LEFT_LISTS.flatMap((list) => {
      const l = lists.get(list)
      return l ? [{ list, ...l }] : []
    }),
    months,
    unsubscribedThisWeek: thisWeek,
    unsubscribedWeekBefore: weekBefore,
  }
}

/** The trend sentence under the counts. Plain words, no rate the data cannot back. */
export function leftTrendLine(s: LeftSummary): string {
  const a = s.unsubscribedThisWeek
  const b = s.unsubscribedWeekBefore
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
  if (a === 0 && b === 0) return 'Nobody unsubscribed in the last two weeks.'
  if (a === b) return `${people(a)} unsubscribed this week, the same as the week before.`
  return `${people(a)} unsubscribed this week, ${a < b ? 'down' : 'up'} from ${b} the week before.`
}
