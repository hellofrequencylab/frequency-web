// CLIENT PLANS (SCAN-1388). A deal on the pipeline opens a Plan about that client: the project the
// team works once the sale is real. The Plan is an ordinary row of `space_plans` in the deal's own
// Space with `target_kind = 'client'`, so it already has an owner, to-dos with holders and due
// dates, comments, the calendar, Work and Inbox. This file is the one seam that links the two.
//
// PURE HALF FIRST (title, link, href), IO HALF BELOW. No React.
//
// 🔴 THE LINK COLUMNS ARE READ HERE AND NOWHERE ELSE. `deal_id` and `contact_id` arrive with
// migration 20270346570000, and a migration lands on main BEFORE it is applied (docs/DATABASE.md,
// main-first). Adding them to `PLAN_COLS` in lib/calendar/plans.ts would make every Plan read on
// the site fail for the minutes between the deploy and the apply. So the shared select stays as it
// is and only this file names the new columns, fail-safe: before the columns exist the card says
// there is no Client Plan yet and starting one returns a sentence, never a broken calendar.
//
// authz-delegated: service-role IO behind a staff gate. `crm_deals` is written with the admin
// client everywhere (lib/crm/pipeline.ts), and the callers here are the gated server actions in
// app/(main)/admin/crm/client-plan-actions.ts (`authorizeAction(caller, 'admin')`, the same gate as
// every other platform Pipeline write) and `markDealWon`. Every read and write below is keyed off
// the deal id the gate already admitted and scoped to that deal's own `space_id`.

import { createAdminClient } from '@/lib/supabase/admin'
import { SITE_URL } from '@/lib/site'
import { log } from '@/lib/log'
import { CLIENT_STAGE_START } from '@/lib/calendar/plans'
import { dealHref } from '@/lib/crm/deal-href'
import { getRootSpaceId } from '@/lib/crm/import/store'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TITLE = 200

/** What a Client Plan is named: the person first, then what was sold. PURE.
 *  "Awesome Possum: Business Founding Year". A deal that names nobody uses its own title. */
export function clientPlanTitle(deal: { title: string | null; contactName: string | null }): string {
  const clean = (v: string | null) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
  const who = clean(deal.contactName)
  const what = clean(deal.title)
  const title = who && what && who.toLowerCase() !== what.toLowerCase() ? `${who}: ${what}` : who || what || 'Client Plan'
  return title.slice(0, MAX_TITLE)
}

/** Where a Client Plan opens: the Plan drawer on the Space's own calendar. PURE. */
export function clientPlanHref(spaceSlug: string, planId: string): string {
  return `/spaces/${spaceSlug}/settings/calendar?plan=${planId}`
}

/** The deal page a Client Plan links back to. PURE. Absolute, because a Plan link is validated as
 *  an http(s) url (lib/calendar/plans.ts `parsePlanLinks`). The Console Pipeline page is staff-only,
 *  so only the root Space's deals link there; any other Space's deal links to its own CRM page
 *  (dealHref, the one rule). */
export function clientPlanDealLink(
  dealId: string,
  space: { id: string; slug: string },
  rootSpaceId: string | null,
  baseUrl: string = SITE_URL,
): { url: string; label: string } {
  return { url: `${baseUrl.replace(/\/$/, '')}${dealHref(dealId, space, rootSpaceId)}`, label: 'The deal on the Pipeline' }
}

/** The Client Plan a deal already has, as the deal page shows it. */
export interface ClientPlanRef {
  planId: string
  title: string
  href: string
}

interface DealRow {
  id: string
  title: string | null
  contact_name: string | null
  contact_id: string | null
  space_id: string | null
  owner_id: string | null
}

interface PlanRow {
  id: string
  title: string
  space_id: string
}

// The link columns are not in the generated types until they regenerate after the migration is
// applied, so this reaches them through an untyped view of the admin client (ADR-246).
type Untyped = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        is: (col: string, val: null) => { limit: (n: number) => Promise<{ data: unknown[] | null; error: DbError | null }> }
        maybeSingle: () => Promise<{ data: unknown | null; error: DbError | null }>
      }
    }
    insert: (row: Record<string, unknown>) => {
      select: (cols: string) => Promise<{ data: unknown[] | null; error: DbError | null }>
    }
  }
}
type DbError = { message?: string; code?: string }

function db(): Untyped {
  return createAdminClient() as unknown as Untyped
}

function failed(op: string, dealId: string, error: unknown): void {
  const e = (error ?? null) as DbError | null
  log.error(`crm.client_plan.${op}_failed`, {
    deal_id: dealId,
    db_error: e?.message ?? String(error ?? 'unknown'),
    db_code: e?.code ?? null,
  })
}

async function spaceSlug(spaceId: string): Promise<string | null> {
  const { data } = await db().from('spaces').select('slug').eq('id', spaceId).maybeSingle()
  const slug = (data as { slug?: string } | null)?.slug
  return typeof slug === 'string' && slug ? slug : null
}

async function livePlanForDeal(dealId: string): Promise<PlanRow | null> {
  const { data, error } = await db()
    .from('space_plans')
    .select('id, title, space_id')
    .eq('deal_id', dealId)
    .is('archived_at', null)
    .limit(1)
  if (error) {
    failed('read', dealId, error)
    return null
  }
  return ((data ?? [])[0] as PlanRow | undefined) ?? null
}

/**
 * The live Client Plan for a deal, or null when it has none. FAIL-SAFE: any error (the columns not
 * applied yet included) logs one line and reads as "none", so the deal page always renders.
 */
export async function getClientPlanForDeal(dealId: string): Promise<ClientPlanRef | null> {
  if (typeof dealId !== 'string' || !UUID_RE.test(dealId)) return null
  try {
    const plan = await livePlanForDeal(dealId)
    if (!plan) return null
    const slug = await spaceSlug(plan.space_id)
    if (!slug) return null
    return { planId: plan.id, title: plan.title, href: clientPlanHref(slug, plan.id) }
  } catch (err) {
    failed('read', dealId, err)
    return null
  }
}

/**
 * Open the Client Plan for a deal: hand back the one it has, or start it.
 *
 * IDEMPOTENT. A deal has one live Client Plan (the partial unique index on `space_plans.deal_id`),
 * so a second press, or two people pressing at once, lands on the same Plan: the insert that loses
 * the race gets 23505 and re-reads the winner's row.
 *
 * The Plan is created in the DEAL'S OWN Space at the client stage Setup (SCAN-1405), owned by whoever
 * holds the deal (falling back to the person who pressed the button), and carries a link back to the
 * deal.
 *
 * FAIL-SAFE BEFORE THE STAGE MIGRATION (20270346700000): until it is applied, the stage check refuses
 * 'client_setup' with 23514. The insert is then tried once more without a stage, so the column's own
 * default applies, and that row reads as Setup anyway (`clientStageOf` in lib/calendar/plans.ts). The
 * button keeps working in the minutes between the deploy and the apply.
 */
export async function openClientPlanForDeal(input: {
  dealId: string
  actorProfileId: string
}): Promise<{ data: ClientPlanRef & { created: boolean; spaceId: string } } | { error: string }> {
  const { dealId, actorProfileId } = input
  if (typeof dealId !== 'string' || !UUID_RE.test(dealId)) return { error: 'That deal no longer exists.' }
  if (typeof actorProfileId !== 'string' || !UUID_RE.test(actorProfileId)) return { error: 'Sign in to start a Client Plan.' }
  try {
    const { data: dealData, error: dealErr } = await db()
      .from('crm_deals')
      .select('id, title, contact_name, contact_id, space_id, owner_id')
      .eq('id', dealId)
      .maybeSingle()
    if (dealErr) failed('deal_read', dealId, dealErr)
    const deal = dealData as DealRow | null
    if (!deal) return { error: 'That deal no longer exists.' }
    if (!deal.space_id) return { error: 'This deal is not in a Space yet, so it has nowhere to keep a Plan.' }
    const slug = await spaceSlug(deal.space_id)
    if (!slug) return { error: 'The Space this deal belongs to could not be found.' }

    const existing = await livePlanForDeal(dealId)
    if (existing) {
      return {
        data: { planId: existing.id, title: existing.title, href: clientPlanHref(slug, existing.id), created: false, spaceId: deal.space_id },
      }
    }

    const title = clientPlanTitle({ title: deal.title, contactName: deal.contact_name })
    const row = {
      space_id: deal.space_id,
      title,
      target_kind: 'client',
      links: [clientPlanDealLink(dealId, { id: deal.space_id, slug }, await getRootSpaceId())],
      deal_id: dealId,
      contact_id: deal.contact_id,
      owner_profile_id: deal.owner_id ?? actorProfileId,
      created_by: actorProfileId,
    }
    let { data: inserted, error: insertErr } = await db()
      .from('space_plans')
      .insert({ ...row, stage: CLIENT_STAGE_START })
      .select('id, title, space_id')
    if (insertErr?.code === '23514') {
      // The client stages are not applied yet: log it (so the lag is visible) and start the Plan on
      // the column default, which reads as Setup.
      failed('insert_client_stage', dealId, insertErr)
      ;({ data: inserted, error: insertErr } = await db().from('space_plans').insert(row).select('id, title, space_id'))
    }
    if (insertErr || !inserted?.[0]) {
      // 23505: someone else started it between our read and our write. Theirs is the Plan.
      if (insertErr?.code === '23505') {
        const winner = await livePlanForDeal(dealId)
        if (winner) {
          return {
            data: { planId: winner.id, title: winner.title, href: clientPlanHref(slug, winner.id), created: false, spaceId: deal.space_id },
          }
        }
      }
      failed('insert', dealId, insertErr)
      return { error: 'The Client Plan could not be started. Try again.' }
    }
    const plan = inserted[0] as PlanRow
    return { data: { planId: plan.id, title: plan.title, href: clientPlanHref(slug, plan.id), created: true, spaceId: deal.space_id } }
  } catch (err) {
    failed('open', dealId, err)
    return { error: 'The Client Plan could not be started. Try again.' }
  }
}

/**
 * DEALS ARE PROJECTS (owner 2026-12-01: "Deals are just a thing you can do with Projects"). Which of a
 * Space's live projects carry a deal, as project id to deal id. The Projects page uses it to show a deal
 * once, on its project, and to open a deal link on its project. Keyed by the Space id the page's own gate
 * resolved. FAIL-SAFE: an error logs one line and reads as "no project has a deal".
 */
export async function dealIdsByPlan(spaceId: string, opts: { includeArchived?: boolean } = {}): Promise<Record<string, string>> {
  try {
    let q = createAdminClient().from('space_plans').select('id, deal_id').eq('space_id', spaceId)
    // The Projects page counts a Deferred (archived) project as its deal's project too, so a deal put
    // away with its project does not come back as a loose deal card (and a tap on that card used to
    // start one more project for the same deal).
    if (!opts.includeArchived) q = q.is('archived_at', null)
    const { data, error } = await q.not('deal_id', 'is', null)
    if (error) {
      failed('plan_deals', spaceId, error)
      return {}
    }
    const out: Record<string, string> = {}
    for (const r of data ?? []) if (r.deal_id) out[r.id] = r.deal_id
    return out
  } catch (err) {
    failed('plan_deals', spaceId, err)
    return {}
  }
}
