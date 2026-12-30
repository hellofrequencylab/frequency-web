// THE CRM PIPELINE SHAPES — the row types and the money formatter, with no imports (LIVE-037).
//
// WHY THIS FILE EXISTS. All of this lived in `lib/crm/pipeline.ts`, whose first line is
// `createAdminClient` from lib/supabase/admin, and from there @supabase/supabase-js and a
// crypto-browserify polyfill graph. `app/(main)/admin/crm/pipeline-board.tsx` and
// `app/(main)/admin/crm/pipeline/[id]/deal-detail.tsx` are both `'use client'` and imported ONE
// pure function from it — `formatMoney`, an `Intl.NumberFormat` wrapper — so that whole server graph
// was in the Pipeline board's and the deal detail's browser bundles, and `import 'server-only'`
// could not be added to `lib/crm/pipeline.ts` without failing the build.
//
// Same shape of fix, same reasoning, as `lib/journeys/meeting.ts` and `lib/pillars/slugs.ts`
// (ADR-1074): a formatter and a handful of row shapes parked in a file whose other exports reach the
// database. A bundler follows modules, not intentions.
//
// ⚠️ KEEP THIS FILE DEPENDENCY-FREE. An import here re-opens the door it was written to close.
// `lib/crm/pipeline.ts` re-exports every name below, so every existing server caller — and every
// `import type` — is unchanged; CLIENT code must import from here.
//
// The crm_* tables are not in the generated DB types yet (ADR-246), so these hand-written shapes are
// what the read layer hydrates into and what every surface renders from.

/** A stage's disposition: still in play, closed won, or closed lost. */
export type StageKind = 'open' | 'won' | 'lost'

/** One column on a pipeline board. */
export type CrmStage = { id: string; name: string; sort_order: number; kind: StageKind }

/** The minimal person shape a deal / activity resolves its owner, member, or author into. */
export type PersonLite = { id: string; display_name: string; handle: string | null; avatar_url: string | null; is_system?: boolean | null }

/** One deal, with its owner + member already resolved. */
export type CrmDeal = {
  id: string
  title: string
  contact_name: string | null
  contact_id: string | null
  profile_id: string | null
  stage_id: string | null
  value: number
  currency: string
  status: StageKind
  source: string | null
  expected_close_date: string | null
  owner_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  closed_at: string | null
  owner: PersonLite | null
  member: PersonLite | null
  /** Vera, the system account, holds this lead (SCAN-1391): she drafts the next touch and a person
   *  approves it. True when the deal's owner is the system profile. */
  veraHolds?: boolean
}

/** One item on a deal's timeline: a note or a logged touch (crm_activities), or a task (crm_tasks, HYG-251). */
export type CrmActivity = {
  id: string
  deal_id: string | null
  kind: 'note' | 'call' | 'email' | 'meeting' | 'task'
  body: string
  due_at: string | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  author: PersonLite | null
  /** A task's holder (crm_tasks.assignee_profile_id, SCAN-1379), or null when nobody has it yet. */
  assignee?: PersonLite | null
}

/** One contact in a Space's CRM lane. */
export type CrmContact = {
  id: string
  email: string
  display_name: string | null
  consent_state: string
  created_at: string | null
  /** Imported custom fields, keyed by their stable registry key -> value (from `contacts.meta.custom`).
   *  Only populated by the single-contact `getContact` read; the list read leaves it undefined. */
  custom?: Record<string, string>
}

/** One Space CRM task: a crm_tasks row with no Plan (HYG-251), labeled with what it points at. */
export type SpaceTask = {
  id: string
  title: string
  due_at: string | null
  completed_at: string | null
  deal_id: string | null
  contact_id: string | null
  created_at: string
  /** A short label for what the task points at (deal title or contact name), resolved at read time. */
  linkLabel: string | null
}

// ── Presentation helpers ──────────────────────────────────────────────────────

/** The most one deal can be worth, so a slipped key never turns a pipeline total into nonsense. */
export const MAX_DEAL_VALUE = 1_000_000_000
export const DEAL_VALUE_TOO_BIG = 'The most a deal can be worth is 1,000,000,000.'

// Deal amounts are in major units. Keep whole amounts compact, but never round
// a priced inquiry to a different dollar. Keep currencies separate in totals.
export function formatMoney(value: number, currency = 'USD'): string {
  const amount = value || 0
  const options = Number.isInteger(amount) ? { maximumFractionDigits: 0 } : {}
  if (!/^[A-Z]{3}$/i.test(currency)) return amount.toLocaleString('en-US') + ' (currency unknown)'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    ...options,
  }).format(amount)
}

export function pipelineAmounts(deals: readonly Pick<CrmDeal, 'value' | 'currency'>[]) {
  const totals = new Map<string, number>()
  for (const deal of deals) {
    const unit = (deal.currency || 'USD').toUpperCase()
    totals.set(unit, (totals.get(unit) ?? 0) + (deal.value || 0))
  }
  return [...totals].map(([unit, value]) => formatMoney(value, unit)).join(' · ') || formatMoney(0)
}
