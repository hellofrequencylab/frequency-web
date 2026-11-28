// FRAMEWORKS ON A CLIENT PLAN (SCAN-1389). The IO half of "a playbook with roles": find the
// framework a Space runs when a deal is won, turn its steps into to-dos that each have a holder and
// a due day, and write them onto the deal's Client Plan. The pure half (steps, roles, the shipped
// "New Frequency business" framework) is lib/calendar/playbooks.ts.
//
// 🔴 FAIL-SAFE END TO END. `startFrameworkForDeal` is called from `markDealWon`, on the payment
// path. A framework that cannot be read or written must never fail the sale, so nothing here
// throws: every failure logs one structured line and returns a result the caller can ignore.
//
// 🔴 MAIN-FIRST. `steps`, `role_holders`, `runs_on` and `slug` arrive with migration
// 20270346580000, which lands on main before it is applied. Until then every read below errors,
// logs, and reads as "this Space has no framework", so a Client Plan still opens, just empty.
//
// authz-delegated: service-role IO behind a staff gate, like lib/crm/client-plan.ts beside it. The
// callers are the gated actions in app/(main)/admin/crm/client-plan-actions.ts
// (`authorizeAction(caller, 'admin')`) and `markDealWon`. Every query is keyed off a deal id or a
// Space id the gate already resolved; nothing here takes a Space from the request.

import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { createTask } from '@/lib/crm/tasks'
import { openClientPlanForDeal, type ClientPlanRef } from '@/lib/crm/client-plan'
import {
  FRAMEWORK_SEEDS,
  frameworkTodos,
  parsePlaybookSteps,
  parseRoleHolders,
  type FrameworkSeed,
  type PlaybookStep,
  type RoleHolders,
} from '@/lib/calendar/playbooks'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A framework as the deal page and the won hook read it. */
export interface Framework {
  id: string
  spaceId: string
  title: string
  steps: PlaybookStep[]
  roleHolders: RoleHolders
}

type DbError = { message?: string; code?: string }
type Rows = Promise<{ data: unknown[] | null; error: DbError | null }>

// The framework columns are not in the generated types until they regenerate after the migration
// is applied, so this reaches them through an untyped view of the admin client (ADR-246).
type Untyped = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        eq: (col: string, val: string) => { limit: (n: number) => Rows }
        limit: (n: number) => Rows
      }
    }
    insert: (row: Record<string, unknown>) => { select: (cols: string) => Rows }
    update: (patch: Record<string, unknown>) => {
      eq: (col: string, val: string) => { eq: (col: string, val: string) => Promise<{ error: DbError | null }> }
    }
  }
}

function db(): Untyped {
  return createAdminClient() as unknown as Untyped
}

function failed(op: string, fields: Record<string, unknown>, error: unknown): void {
  const e = (error ?? null) as DbError | null
  log.error(`crm.framework.${op}_failed`, {
    ...fields,
    db_error: e?.message ?? String(error ?? 'unknown'),
    db_code: e?.code ?? null,
  })
}

const FRAMEWORK_COLS = 'id, space_id, title, steps, role_holders'

interface FrameworkRow {
  id: string
  space_id: string
  title: string
  steps: unknown
  role_holders: unknown
}

function mapFramework(r: FrameworkRow): Framework {
  return {
    id: r.id,
    spaceId: r.space_id,
    title: r.title,
    steps: parsePlaybookSteps(r.steps),
    roleHolders: parseRoleHolders(r.role_holders),
  }
}

async function readWonFramework(spaceId: string): Promise<Framework | null> {
  const { data, error } = await db()
    .from('space_plan_playbooks')
    .select(FRAMEWORK_COLS)
    .eq('space_id', spaceId)
    .eq('runs_on', 'deal_won')
    .limit(1)
  if (error) {
    failed('read', { space_id: spaceId }, error)
    return null
  }
  const row = (data ?? [])[0] as FrameworkRow | undefined
  return row ? mapFramework(row) : null
}

/** Write a shipped framework into a Space, once. The (space_id, slug) unique index makes a second
 *  seed a 23505, which reads back the row that won. */
async function seedFramework(spaceId: string, seed: FrameworkSeed, actorProfileId: string | null): Promise<Framework | null> {
  const { data, error } = await db()
    .from('space_plan_playbooks')
    .insert({
      space_id: spaceId,
      slug: seed.slug,
      title: seed.title,
      notes: seed.notes,
      event_type: 'client',
      task_titles: seed.steps.map((s) => s.title),
      steps: seed.steps,
      role_holders: {},
      runs_on: 'deal_won',
      created_by: actorProfileId,
    })
    .select(FRAMEWORK_COLS)
  if (error || !data?.[0]) {
    if (error?.code === '23505') return readWonFramework(spaceId)
    failed('seed', { space_id: spaceId, slug: seed.slug }, error)
    return null
  }
  return mapFramework(data[0] as FrameworkRow)
}

/**
 * The framework a Space runs when a deal is won, or null when it has none.
 *
 * Frequency's own Space (the root Space, where the platform Pipeline's deals live) gets
 * "New Frequency business" written in the first time it is asked for. Every other Space has a
 * framework only once its team makes one; none is invented for them.
 */
export async function getWonFramework(spaceId: string, actorProfileId: string | null = null): Promise<Framework | null> {
  if (typeof spaceId !== 'string' || !UUID_RE.test(spaceId)) return null
  try {
    const existing = await readWonFramework(spaceId)
    if (existing) return existing
    const rootId = await loadRootSpaceId()
    if (!rootId || rootId !== spaceId) return null
    return await seedFramework(spaceId, FRAMEWORK_SEEDS[0]!, actorProfileId)
  } catch (err) {
    failed('get', { space_id: spaceId }, err)
    return null
  }
}

/** Say who sits in each role of a framework. Scoped to the Space the gate resolved. */
export async function saveFrameworkRoleHolders(input: {
  frameworkId: string
  spaceId: string
  roleHolders: unknown
}): Promise<{ data: RoleHolders } | { error: string }> {
  if (!UUID_RE.test(input.frameworkId) || !UUID_RE.test(input.spaceId)) return { error: 'That framework no longer exists.' }
  const holders = parseRoleHolders(input.roleHolders)
  try {
    const { error } = await db()
      .from('space_plan_playbooks')
      .update({ role_holders: holders })
      .eq('id', input.frameworkId)
      .eq('space_id', input.spaceId)
    if (error) {
      failed('save_roles', { framework_id: input.frameworkId }, error)
      return { error: 'The roles could not be saved. Try again.' }
    }
    return { data: holders }
  } catch (err) {
    failed('save_roles', { framework_id: input.frameworkId }, err)
    return { error: 'The roles could not be saved. Try again.' }
  }
}

async function planHasTodos(planId: string): Promise<boolean> {
  const { data, error } = await db().from('crm_tasks').select('id').eq('plan_id', planId).limit(1)
  // A failed read counts as "has to-dos": writing a second copy of twelve to-dos is worse than
  // writing none, and the card's button can run the framework again.
  if (error) {
    failed('todos_read', { plan_id: planId }, error)
    return true
  }
  return (data ?? []).length > 0
}

/** The day a framework's offsets count from, as yyyy-mm-dd in UTC. */
function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Open a deal's Client Plan and fill it from the Space's framework.
 *
 * Used by the deal page's "Start a Client Plan" and by `markDealWon`. IDEMPOTENT twice over: a deal
 * has one live Client Plan (lib/crm/client-plan.ts), and a Plan that already has to-dos is left
 * alone, so winning a deal whose Plan was started by hand does not double its checklist.
 *
 * Each step goes to the person in its role, or to the deal's holder when nobody sits there yet, and
 * is due the start day plus its offset. The due DAY is stored and the offset is not: a Plan's
 * stored offsets re-anchor to its Production date (lib/calendar/relative-schedule.ts), and a client
 * project has no Production date to follow.
 */
export async function startFrameworkForDeal(input: {
  dealId: string
  actorProfileId: string
  /** The day the offsets count from. Defaults to today (the day the deal was won). */
  startDate?: Date
}): Promise<
  | { data: ClientPlanRef & { created: boolean; spaceId: string; framework: string | null; todosAdded: number } }
  | { error: string }
> {
  const opened = await openClientPlanForDeal({ dealId: input.dealId, actorProfileId: input.actorProfileId })
  if ('error' in opened) return opened
  const plan = opened.data
  try {
    const framework = await getWonFramework(plan.spaceId, input.actorProfileId)
    if (!framework || framework.steps.length === 0) return { data: { ...plan, framework: null, todosAdded: 0 } }
    if (await planHasTodos(plan.planId)) return { data: { ...plan, framework: framework.title, todosAdded: 0 } }

    const { data: dealData } = await db().from('crm_deals').select('owner_id').eq('id', input.dealId).limit(1)
    const dealHolder = ((dealData ?? [])[0] as { owner_id?: string | null } | undefined)?.owner_id ?? null
    const todos = frameworkTodos({
      steps: framework.steps,
      roleHolders: framework.roleHolders,
      fallbackHolder: dealHolder ?? input.actorProfileId,
      startDay: dayKey(input.startDate ?? new Date()),
    })
    let added = 0
    for (const todo of todos) {
      const res = await createTask(
        {
          createdBy: input.actorProfileId,
          title: todo.title,
          planId: plan.planId,
          assigneeProfileId: todo.assigneeProfileId,
          // Noon UTC, the same hour the Plan's own anchored to-dos resolve to, so the day reads the
          // same in every US time zone.
          dueAt: todo.dueDay ? `${todo.dueDay}T12:00:00.000Z` : null,
        },
        plan.spaceId,
      )
      if (res) added += 1
    }
    if (added < todos.length) {
      failed('apply', { plan_id: plan.planId, wanted: todos.length, added }, 'some to-dos were not written')
    }
    if (added > 0) {
      const { error } = await db()
        .from('space_plans')
        .update({ playbook_id: framework.id })
        .eq('id', plan.planId)
        .eq('space_id', plan.spaceId)
      if (error) failed('link', { plan_id: plan.planId }, error)
    }
    return { data: { ...plan, framework: framework.title, todosAdded: added } }
  } catch (err) {
    failed('start', { deal_id: input.dealId }, err)
    return { data: { ...plan, framework: null, todosAdded: 0 } }
  }
}

/**
 * What a won deal starts: its Client Plan, filled from the Space's framework (SCAN-1389). Called
 * from `markDealWon` (lib/crm/deal-won.ts), by a person pressing Won or by a payment. A payment has
 * nobody at the keyboard, so the Plan is started in the name of whoever holds the deal. A deal that
 * nobody holds and nobody pressed starts nothing, and says so in the log; the deal page still
 * offers "Start a Client Plan". Never throws.
 */
export async function startFrameworkForWonDeal(dealId: string, by: string | null = null): Promise<void> {
  if (typeof dealId !== 'string' || !UUID_RE.test(dealId)) return
  try {
    let actor = typeof by === 'string' && UUID_RE.test(by) ? by : null
    if (!actor) {
      const { data } = await db().from('crm_deals').select('owner_id').eq('id', dealId).limit(1)
      actor = ((data ?? [])[0] as { owner_id?: string | null } | undefined)?.owner_id ?? null
    }
    if (!actor) {
      failed('won_no_holder', { deal_id: dealId }, 'a won deal with no holder started no Client Plan')
      return
    }
    const res = await startFrameworkForDeal({ dealId, actorProfileId: actor })
    if ('error' in res) failed('won_start', { deal_id: dealId }, res.error)
  } catch (err) {
    failed('won_start', { deal_id: dealId }, err)
  }
}

/** The Space a deal sits in, or null. The gate's way from a deal id to the Space whose framework
 *  and team apply; never taken from the request. */
export async function dealSpaceId(dealId: string): Promise<string | null> {
  if (typeof dealId !== 'string' || !UUID_RE.test(dealId)) return null
  try {
    const { data, error } = await db().from('crm_deals').select('space_id').eq('id', dealId).limit(1)
    if (error) {
      failed('deal_space', { deal_id: dealId }, error)
      return null
    }
    return ((data ?? [])[0] as { space_id?: string | null } | undefined)?.space_id ?? null
  } catch (err) {
    failed('deal_space', { deal_id: dealId }, err)
    return null
  }
}
