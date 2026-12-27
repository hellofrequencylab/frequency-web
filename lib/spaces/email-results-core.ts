// EMAIL RESULTS, PURE HALF (EMAIL-153, plan 3.5, screens D8h / P8h / S6). Every sent email in one table that
// leads with what it brought (RSVPs, bookings, joins, purchases), then clicks and replies. Automatic
// (sequence) emails are one row. No I/O, so the rules are tested on their own.

export interface ResultsCampaign {
  id: string
  subject: string
  sentAt: string | null
  recipientCount: number
}

export interface ResultsOutcome {
  campaignId: string | null
  rsvps: number
  bookings: number
  joins: number
  purchases: number
}

export interface ResultsRow {
  key: string
  subject: string
  sentAt: string | null
  recipients: number | null
  brought: number
  broughtLine: string
  clicked: number | null
  replied: number | null
  href: string
}

const n = (k: number, one: string, many = `${one}s`) => (k ? `${k} ${k === 1 ? one : many}` : '')

export function broughtLine(o: Omit<ResultsOutcome, 'campaignId'>): string {
  return [n(o.rsvps, 'RSVP'), n(o.bookings, 'booking'), n(o.joins, 'join'), n(o.purchases, 'purchase')].filter(Boolean).join(', ')
}

/** Rows: sent campaigns newest first, then one row for automatic emails when they brought anything. Pure. */
export function buildResultsRows(
  slug: string,
  campaigns: readonly ResultsCampaign[],
  outcomes: readonly ResultsOutcome[],
  clicks: ReadonlyMap<string, number>,
  replies: ReadonlyMap<string, number> | null,
): ResultsRow[] {
  const byCampaign = new Map(outcomes.map((o) => [o.campaignId, o]))
  const zero = { rsvps: 0, bookings: 0, joins: 0, purchases: 0 }
  const rows: ResultsRow[] = [...campaigns]
    .sort((a, b) => Date.parse(b.sentAt ?? '') - Date.parse(a.sentAt ?? ''))
    .map((c) => {
      const o = byCampaign.get(c.id) ?? zero
      return {
        key: c.id,
        subject: c.subject || 'Untitled email',
        sentAt: c.sentAt,
        recipients: c.recipientCount,
        brought: o.rsvps + o.bookings + o.joins + o.purchases,
        broughtLine: broughtLine(o),
        clicked: clicks.get(c.id) ?? 0,
        replied: replies ? replies.get(c.id) ?? 0 : null,
        href: `/spaces/${slug}/settings/email?view=all#campaign-${c.id}`,
      }
    })
  const auto = byCampaign.get(null)
  if (auto) {
    rows.push({
      key: 'automatic',
      subject: 'Automatic emails',
      sentAt: null,
      recipients: null,
      brought: auto.rsvps + auto.bookings + auto.joins + auto.purchases,
      broughtLine: broughtLine(auto),
      clicked: null,
      replied: null,
      href: `/spaces/${slug}/settings/automation`,
    })
  }
  return rows
}

/** The three totals the page leads with. Pure. */
export function resultsTotals(rows: readonly ResultsRow[]): { brought: number; clicked: number; replied: number | null } {
  const replied = rows.some((r) => r.replied !== null) ? rows.reduce((s, r) => s + (r.replied ?? 0), 0) : null
  return { brought: rows.reduce((s, r) => s + r.brought, 0), clicked: rows.reduce((s, r) => s + (r.clicked ?? 0), 0), replied }
}
