// GRANTS AND SPONSORS, THE READS AND THE ONE WRITE (LIVE-3745).
//
// Year-one goal 4 is a first grant or sponsorship of $25,000 or more. /admin/grants is where each one is
// tracked. A grant or a sponsorship is a Deal on Frequency's own pipeline (crm_deals, lane in `source`);
// the rules are in grants-core.ts, which is pure and tested. This file only reads and saves.
//
// WHERE EACH THING COMES FROM:
//   The grants and sponsorships   crm_deals on Frequency's own Space, source 'grant' or 'sponsorship'.
//   What a Deal has no column for ops_grant_details, one row per Deal.
//   The next step                 the soonest open follow-up on the Deal (crm_tasks), the same ones Today shows.
//   Year one, the target, and     platform_settings `ops_goals`, through lib/ops/goals.ts. Read-only here;
//   the fiscal sponsor line       they are changed on /admin/goals.
//
// FAIL-SOFT. If the Deals cannot be read the page says "not available" and shows no numbers. The details
// table may not exist yet (the page ships before its migration is applied): that is `details: 'off'`, and
// each Deal still shows with the stage its own status gives it. A failed follow-up or settings read only
// blanks that part.
//
// Staff-only (the page and the action gate before calling), server-only, service-role: the crm tables are
// read across the platform's own Space and ops_grant_details is service-role only.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dayInZone } from '@/lib/time/zone'
import { readGoalsSettings } from './goals'
import { perRequest, requestNow } from './request-now'
import { DEFAULT_TARGETS, effectiveTargets, yearOneClock } from './goals-core'
import {
  GRANTS_HREF,
  GRANT_DETAILS_TABLE,
  GRANT_KINDS,
  buildDeadlines,
  buildGrantRows,
  isGrantKind,
  parseDetailsRow,
  summarizeGrants,
  type DealStatus,
  type GrantDeadline,
  type GrantDealIn,
  type GrantDetails,
  type GrantRow,
  type GrantTaskIn,
  type GrantsNumbers,
  type GrantsSummary,
} from './grants-core'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

type Row = Record<string, unknown>
type Res = { data: Row[] | null; error: { message?: string; code?: string } | null }
interface Query extends PromiseLike<Res> {
  select: (cols: string) => Query
  upsert: (row: Row, opts: { onConflict: string }) => Query
  eq: (k: string, v: unknown) => Query
  in: (k: string, v: readonly string[]) => Query
  limit: (n: number) => Query
}
type Db = { from: (table: string) => Query }

const DEAL_LIMIT = 500

const db = (): Db => createAdminClient() as unknown as Db
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const dayOf = (iso: string | null): string | null => {
  if (!iso) return null
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? null : dayInZone(at, HOME_TZ)
}

/** Rows of a read, or a throw: Supabase answers a failed read with `error`, not an exception. */
async function rows(q: Query): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw Object.assign(new Error(error.message ?? 'read failed'), { code: error.code })
  return data ?? []
}

/** Postgres and the API's own codes for "this table does not exist". */
const isMissingTable = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code
  const message = err instanceof Error ? err.message : ''
  return code === '42P01' || code === 'PGRST205' || /could not find the table|relation .* does not exist/i.test(message)
}

export interface GrantsView {
  generatedAt: string
  /** False when the Deals could not be read: show "not available", never empty numbers. */
  available: boolean
  /** Today in the home time zone. */
  today: string
  rows: GrantRow[]
  deadlines: GrantDeadline[]
  /** Null when not available. */
  numbers: GrantsNumbers | null
  summary: GrantsSummary
  /** What "won" was counted over. `unreadable` means the year-one dates did not load, so it is all time. */
  wonOver: { kind: 'year_one'; start: string; end: string } | { kind: 'all_time' } | { kind: 'not_started'; start: string } | { kind: 'unreadable' }
  /** Null when the goals settings could not be read. */
  fiscalSponsor: { live: boolean; note: string } | null
  /** on: details load and save. off: the table is not there yet. error: it did not answer. */
  details: 'on' | 'off' | 'error'
  /** False when the follow-ups could not be read, so no next step is shown. */
  followUps: boolean
}

function unavailable(now: Date, today: string, targetCents: number): GrantsView {
  return {
    generatedAt: now.toISOString(),
    available: false,
    today,
    rows: [],
    deadlines: [],
    numbers: null,
    summary: { wonCents: null, targetCents, pendingCents: null, openCount: null, nextDeadline: null, dueSoonCount: null, available: false, href: GRANTS_HREF },
    wonOver: { kind: 'unreadable' },
    fiscalSponsor: null,
    details: 'error',
    followUps: false,
  }
}

async function readGrants(now: Date): Promise<GrantsView> {
  const today = dayInZone(now, HOME_TZ)
  const settings = await readGoalsSettings().catch((err: unknown) => {
    console.error('[grants] goals settings unreadable:', err instanceof Error ? err.message : err)
    return null
  })
  const targetCents = settings ? effectiveTargets(settings).grant : DEFAULT_TARGETS.grant

  let deals: GrantDealIn[]
  try {
    const rootId = await loadRootSpaceId()
    if (!rootId) throw new Error('no root Space')
    const read = await rows(
      db().from('crm_deals').select('id, title, source, status, value, expected_close_date, closed_at, updated_at').eq('space_id', rootId).in('source', GRANT_KINDS).limit(DEAL_LIMIT),
    )
    deals = read.flatMap((d): GrantDealIn[] => {
      const id = str(d.id)
      if (!id || !isGrantKind(d.source)) return []
      const status: DealStatus = d.status === 'won' || d.status === 'lost' ? d.status : 'open'
      return [{
        id,
        title: str(d.title) ?? 'Untitled',
        kind: d.source,
        status,
        valueDollars: Number(d.value) || 0,
        deadline: str(d.expected_close_date)?.slice(0, 10) ?? null,
        closedOn: status === 'open' ? null : dayOf(str(d.closed_at) ?? str(d.updated_at)),
      }]
    })
  } catch (err) {
    console.error('[grants] deals unreadable:', err instanceof Error ? err.message : err)
    return unavailable(now, today, targetCents)
  }

  const ids = deals.map((d) => d.id)
  const details = new Map<string, GrantDetails>()
  let detailsState: GrantsView['details'] = 'on'
  let tasks: GrantTaskIn[] = []
  let followUps = true
  if (ids.length > 0) {
    const [detailRows, taskRows] = await Promise.all([
      rows(db().from(GRANT_DETAILS_TABLE).select('*').in('deal_id', ids)).catch((err: unknown) => {
        detailsState = isMissingTable(err) ? 'off' : 'error'
        if (detailsState === 'error') console.error('[grants] details unreadable:', err instanceof Error ? err.message : err)
        return [] as Row[]
      }),
      rows(db().from('crm_tasks').select('deal_id, title, due_at').in('status', OPEN_TASK_STATUSES).in('deal_id', ids)).catch((err: unknown) => {
        followUps = false
        console.error('[grants] follow-ups unreadable:', err instanceof Error ? err.message : err)
        return [] as Row[]
      }),
    ])
    for (const r of detailRows) {
      const id = str(r.deal_id)
      if (id) details.set(id, parseDetailsRow(r))
    }
    tasks = taskRows.flatMap((t): GrantTaskIn[] => {
      const dealId = str(t.deal_id)
      return dealId ? [{ dealId, title: str(t.title) ?? 'Follow up', dueOn: dayOf(str(t.due_at)) }] : []
    })
  } else {
    // Nothing to look up, but the page still needs to know whether details can be saved.
    await rows(db().from(GRANT_DETAILS_TABLE).select('deal_id').limit(1)).catch((err: unknown) => {
      detailsState = isMissingTable(err) ? 'off' : 'error'
    })
  }

  const clock = yearOneClock(settings?.yearOneStarts ?? null, now)
  const wonOver: GrantsView['wonOver'] = !settings
    ? { kind: 'unreadable' }
    : clock.state === 'running' || clock.state === 'over'
      ? { kind: 'year_one', start: clock.startsOn!, end: clock.endsOn! }
      : clock.state === 'upcoming'
        ? { kind: 'not_started', start: clock.startsOn! }
        : { kind: 'all_time' }

  const built = buildGrantRows({ deals, details, tasks, today })
  const deadlines = buildDeadlines(built, today)
  const numbers = summarizeGrants(built, deadlines, wonOver.kind === 'year_one' ? { start: wonOver.start, end: wonOver.end } : null)

  return {
    generatedAt: now.toISOString(),
    available: true,
    today,
    rows: built,
    deadlines,
    numbers,
    summary: {
      wonCents: numbers.wonCents,
      targetCents,
      pendingCents: numbers.pendingCents,
      openCount: numbers.openCount,
      nextDeadline: numbers.nextDeadline,
      dueSoonCount: numbers.dueSoonCount,
      available: true,
      href: GRANTS_HREF,
    },
    wonOver,
    fiscalSponsor: settings ? { live: settings.grant.fiscalSponsorLive, note: settings.grant.note } : null,
    details: detailsState,
    followUps,
  }
}

/** One grants read per request (LIVE-3747): the Grants card and the grant goal ask in the same page load. */
const grantsAt = perRequest(readGrants)

/** Everything /admin/grants shows. Server-only; the caller has gated on staff. Never throws. */
export async function loadGrants(opts: { now?: Date } = {}): Promise<GrantsView> {
  return grantsAt(opts.now ?? requestNow())
}

/** The numbers a dashboard card and the grant goal need, and where the full page is. Never throws. */
export async function loadGrantsSummary(opts: { now?: Date } = {}): Promise<GrantsSummary> {
  return (await loadGrants(opts)).summary
}

/** Save what a Deal has no column for. `off` when the table is not there yet. Never throws. The caller
 *  has gated on staff, parsed the form and checked the Deal is a grant or a sponsorship. */
export async function saveGrantDetails(dealId: string, details: GrantDetails, by: string | null): Promise<'saved' | 'off' | 'failed'> {
  try {
    await rows(
      db()
        .from(GRANT_DETAILS_TABLE)
        .upsert(
          {
            deal_id: dealId,
            stage: details.stage,
            funder: details.funder || null,
            awarded_cents: details.awardedCents,
            decision_expected: details.decisionExpected,
            reports: details.reports,
            restricted: details.restricted,
            entity: details.entity,
            links: details.links,
            note: details.note || null,
            updated_by: by,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'deal_id' },
        )
        .select('deal_id'),
    )
    return 'saved'
  } catch (err) {
    if (isMissingTable(err)) return 'off'
    console.error('[grants] details save failed:', err instanceof Error ? err.message : err)
    return 'failed'
  }
}
