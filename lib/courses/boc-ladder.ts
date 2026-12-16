// THE COURSE AND THE YEAR AS ONE LADDER (owner 2026-12-16, "How can we clearly present this as a modern upsell
// funnel?", plan https://claude.ai/artifact/SKWMApgxWzLFCkxYUfYYzH). While a Founding Year includes the course, the
// course page leads with the Year and shows the honest anchor: a year of Business at its regular yearly price plus the
// course, struck, against the Founding Year price, with the saving spelled out. The course alone is the second
// button. After buying the course alone, the thank-you offers the Year for the difference, since the course price
// already counts toward it (lib/courses/boc-credit.ts). Every number is read from the catalog modules, never typed.
// PURE.

import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { formatCents } from '@/lib/pricing/display'
import { BOC_CREDIT_CENTS, bocCreditOpen, creditedYearCents } from './boc-credit'
import { bocBonusStage } from './boc-offer'

/** What the ladder shows right now, or null once the Founding Year no longer includes the course. */
export function bocLadder(nowMs: number = Date.now()): {
  yearPrice: string
  anchor: string
  saving: string
  addYear: string | null
} | null {
  if (bocBonusStage(nowMs) === null) return null
  const year = FOUNDING_YEAR.priceCents.business
  const anchor = FOUNDING_YEAR.renewalCents.business + BOC_CREDIT_CENTS
  return {
    yearPrice: formatCents(year),
    anchor: formatCents(anchor),
    saving: formatCents(anchor - year),
    addYear: bocCreditOpen(nowMs) ? formatCents(creditedYearCents(year)) : null,
  }
}
