import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { listIncomingPlanShareRows, listPlanPencilDays, listSpacePlans, planHasPublishedEntry } from '@/lib/calendar/plans-store'
import { resolveShareSubjects } from '@/lib/calendar/plan-share-subjects'
import { incomingFromRow } from '@/lib/calendar/plan-shares'
import { listTasksWithShared } from '@/lib/calendar/shared-tasks'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { buildNeedsYou, type NeedsYouInput, type NeedsYouModel, type NeedsYouPerson, type NeedsYouSpace, type NeedsYouSpaceInput, type NeedsYouWho } from './needs-you-core'

// WHAT NEEDS YOU, the read half (SCAN-1399). One loader for every Today: one Space (the Space console)
// or every Space the viewer runs (the Console). The pure grouping, wording and counting is
// lib/work/needs-you-core.ts, re-exported here so a server caller has one import.
//
// The reads are the ones the calendar already makes, through the same stores: the Plans, the to-dos
// (this Space's own and those of Plans shared with it), the co-host offers waiting on an answer, the
// Pencil dates, and which Productions already went public. Each fails safe to empty with its own log
// line (the stores log; this file logs the two reads it makes itself).
//
// authz-delegated: the caller proves the viewer may manage every Space it passes (the Space page runs
// resolveSpaceManageAccess first; the `all` scope reads only the Spaces listOperatedSpaces returns for
// the signed-in viewer's own profile id, plus the root Space behind the Console's staff gate).

export * from './needs-you-core'

/** More than this and Today would be a report, not a to-do list. */
const MAX_SPACES = 25

type ScopedSpace = NeedsYouSpace & { timeZone?: string | null }

export type NeedsYouScope = { space: ScopedSpace } | { all: true; includeRoot?: boolean }

async function readDealTitles(spaceId: string, ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  try {
    // On the session: crm_deals carries per-Space policies, so the viewer reads only deals they may see.
    const db = (await createClient()) as unknown as {
      from: (t: string) => {
        select: (c: string) => { eq: (c: string, v: string) => { in: (c: string, v: string[]) => Promise<{ data: { id: string; title: string | null }[] | null; error: { message: string } | null }> } }
      }
    }
    const { data, error } = await db.from('crm_deals').select('id, title').eq('space_id', spaceId).in('id', [...ids].slice(0, 200))
    if (error) {
      log.warn('work.needs_you.deal_titles_failed', { db_error: error.message })
      return {}
    }
    return Object.fromEntries((data ?? []).filter((d) => d.title).map((d) => [d.id, d.title as string]))
  } catch (err) {
    log.warn('work.needs_you.deal_titles_failed', { error: err instanceof Error ? err.message : String(err) })
    return {}
  }
}

/** Everything one Space feeds the model. */
async function readSpace(space: ScopedSpace, now: Date): Promise<{ input: NeedsYouSpaceInput; team: NeedsYouPerson[] }> {
  const [plans, tasks, shareRows, pencilDays, team] = await Promise.all([
    listSpacePlans(space.id),
    listTasksWithShared(space.id).catch(() => []),
    listIncomingPlanShareRows(space.id),
    listPlanPencilDays(space.id, space.timeZone ?? ''),
    getSpaceTeam(space.id),
  ])
  const pending = shareRows.filter((r) => r.status === 'pending')
  const subjects = pending.length ? await resolveShareSubjects(pending.map((r) => r.plan_id)) : new Map()
  const productions = plans.filter((p) => p.stage === 'production').slice(0, 25)
  const dealIds = [...new Set(tasks.flatMap((t) => (t.status === 'open' && !t.planId && t.dealId ? [t.dealId] : [])))]
  const [published, dealTitles] = await Promise.all([
    Promise.all(productions.map(async (p) => ((await planHasPublishedEntry(space.id, p.id)) ? p.id : null))),
    readDealTitles(space.id, dealIds),
  ])
  return {
    input: {
      space: { id: space.id, slug: space.slug, name: space.name },
      today: dayKeyIn(space.timeZone, now),
      plans,
      tasks,
      incoming: pending.map((r) => incomingFromRow(r, subjects.get(r.plan_id))),
      pencilDays,
      publishedPlanIds: published.filter((id): id is string => !!id),
      dealTitles,
    },
    team: team.map((m) => ({ id: m.profileId, name: m.name, avatarUrl: m.avatarUrl })),
  }
}

/** The Spaces the `all` scope covers: the Frequency root Space (only when asked, behind the Console's
 *  staff gate), then every Space the viewer owns or is an admin of. */
async function scopeSpaces(viewerId: string, includeRoot: boolean): Promise<{ spaces: ScopedSpace[]; rootId: string | null }> {
  const [operated, rootId] = await Promise.all([listOperatedSpaces(viewerId), includeRoot ? loadRootSpaceId() : Promise.resolve(null)])
  const spaces: ScopedSpace[] = []
  if (rootId) {
    const root = await getSpaceById(rootId)
    if (root) spaces.push({ id: root.id, slug: root.slug, name: root.brandName ?? root.name, timeZone: root.timeZone })
  }
  for (const s of operated) if (!spaces.some((x) => x.id === s.id)) spaces.push({ id: s.id, slug: s.slug, name: s.name })
  return { spaces: spaces.slice(0, MAX_SPACES), rootId }
}

/**
 * Load and build what needs the viewer. `who` is Mine (the viewer's to-dos) or Everyone (every to-do
 * someone has); the decisions and the to-dos nobody has show either way.
 */
export async function loadNeedsYou(opts: {
  viewerId: string
  scope: NeedsYouScope
  who?: NeedsYouWho
  viewer?: NeedsYouPerson | null
  now?: Date
}): Promise<NeedsYouModel & { spaces: NeedsYouSpace[] }> {
  const now = opts.now ?? new Date()
  const { spaces, rootId } =
    'space' in opts.scope ? { spaces: [opts.scope.space], rootId: await loadRootSpaceId() } : await scopeSpaces(opts.viewerId, opts.scope.includeRoot ?? false)
  const read = await Promise.all(spaces.map((s) => readSpace(s, now)))
  const people: Record<string, NeedsYouPerson> = {}
  for (const r of read) for (const p of r.team) people[p.id] ??= p
  if (opts.viewer) people[opts.viewer.id] = opts.viewer
  const input: NeedsYouInput = { spaces: read.map((r) => r.input), people, rootSpaceId: rootId }
  return { ...buildNeedsYou(input, opts.viewerId, opts.who ?? 'mine'), spaces: read.map((r) => r.input.space) }
}
