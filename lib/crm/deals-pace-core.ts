// THE DEALS PACE LINE, THE PURE HALF (LIVE-2722, deals flow plan 2026-12-01 PR 5).
//
// One plain line above Frequency's deals: this week's creator calls booked and held, and the Founding
// Year money since December 1 against the $20,000 goal for December 31 (owner launch gameplan
// 2026-12-01). No React, no Supabase.

/** The December goal, in cents. */
const DEALS_GOAL_CENTS = 20_000_00

/** The money window opens at midnight Pacific on December 1, 2026. */
const DEALS_GOAL_FROM = '2026-12-01T08:00:00.000Z'

export type DealsPace = { booked: number; held: number; paid: number; paidCents: number }

const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "This week: 3 calls booked · 2 held · 1 Founding Year paid · $990 of $20,000 by Dec 31". */
export function dealsPaceLine(p: DealsPace): string {
  return [
    `This week: ${plural(p.booked, 'call booked', 'calls booked')}`,
    `${p.held} held`,
    plural(p.paid, 'Founding Year paid', 'Founding Years paid'),
    `${dollars(p.paidCents)} of ${dollars(DEALS_GOAL_CENTS)} by Dec 31`,
  ].join(' · ')
}

/** The Founding Years paid inside the goal window, from `founding_members.meta.founding_year`. */
export function foundingSince(
  rows: readonly { paid_at?: unknown; paid_cents?: unknown }[],
  from: string = DEALS_GOAL_FROM,
): { paid: number; paidCents: number } {
  let paid = 0
  let paidCents = 0
  for (const r of rows) {
    if (typeof r.paid_at !== 'string' || r.paid_at < from) continue
    paid += 1
    paidCents += typeof r.paid_cents === 'number' ? r.paid_cents : 0
  }
  return { paid, paidCents }
}
