import 'server-only'
import { createHash } from 'node:crypto'
import type { Database, Json } from '@/lib/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { checkActiveAutomationMeter } from '@/lib/spaces/counted-meters'
import { resolveZone } from '@/lib/time/zone'
import { runRecipe } from './recipes'
import { isRoutineId, nextRoutine, type Routine, type RoutineId } from './routines-time'

type Rule = Database['public']['Tables']['flowweb_owner_reviews']['Row']
const KIND = 'flowweb.review'
const TRIGGER = 'flowweb.clock'
const conflict = 'This flow changed. Refresh the page and try again.'
const unavailable = 'Could not load your flows. Try again.'
const rules = () => createAdminClient().from('flowweb_owner_reviews')
const scoped = (spaceId: string, actor: string) => rules().select('*')
  .eq('space_id', spaceId).eq('created_by', actor).eq('action_type', KIND).eq('trigger_event', TRIGGER)

// One deterministic primary key per owner, Space and recipe, including across repeated form posts.
function ruleId(space: string, actor: string, recipe: RoutineId) {
  const hex = createHash('sha256').update(JSON.stringify([KIND, space, actor, recipe])).digest('hex')
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-')
}

export async function authorizeRoutineOwner(spaceId: string, actor: string | null) {
  if (!actor || !spaceId) return null
  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.ownerProfileId !== actor || space.status !== 'active') return null
  const caps = await getSpaceCapabilities(space, actor)
  if (!caps.canEditProfile || !(await spaceAutomationAllowed(space))) return null
  return { spaceId: space.id, actor, zone: resolveZone(space.timeZone) }
}
type Owner = NonNullable<Awaited<ReturnType<typeof authorizeRoutineOwner>>>
function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// An event can disappear or become private at any time. Never retain or replay event names
// or routes. A fresh on-demand preview verifies each listing again against the calendar.
function savedReport(id: RoutineId, report: Routine['report']): Routine['report'] {
  if (!report || id !== 'local-pulse') return report
  const countLine = report.lines[0]
  if (!countLine || !/^Public events starting in the next 14 days: \d{1,3}\.$/.test(countLine)) return null
  return { at: report.at, title: 'Local pulse', lines: [countLine, 'Preview this flow again for current dates and links.'] }
}

function parse(row: Rule): Routine | null {
  const value = row.action_config
  if (row.action_type !== KIND || row.trigger_event !== TRIGGER || !row.created_by || !isObject(value)
    || value.version !== 1 || !isRoutineId(value.id) || row.id !== ruleId(row.space_id, row.created_by, value.id)
    || typeof value.due !== 'string' || !Number.isFinite(Date.parse(value.due)) || new Date(value.due).toISOString() !== value.due
    || typeof value.zone !== 'string') return null
  const r = value.report
  const report = isObject(r) && typeof r.at === 'string' && Number.isFinite(Date.parse(r.at)) && typeof r.title === 'string'
    && Array.isArray(r.lines) && r.lines.every(s => typeof s === 'string')
    ? { title: r.title, at: r.at, lines: r.lines as string[] } : null
  return { id: value.id, revision: row.updated_at, due: value.due, zone: value.zone, enabled: row.enabled,
    report: savedReport(value.id, report), issue: typeof value.issue === 'string' ? value.issue : null }
}

export async function loadRoutines(owner: Owner) {
  const { data, error } = await scoped(owner.spaceId, owner.actor)
  if (error || !data) throw new Error(unavailable)
  if (data.length && !await authorizeRoutineOwner(owner.spaceId, owner.actor)) return []
  return data.map(parse).filter((x): x is Routine => !!x)
}

function config(r: Routine): Json {
  return { version: 1, id: r.id, due: r.due, zone: r.zone, issue: r.issue, report: r.report }
}
async function replace(row: Rule, next: Routine) {
  return updateCurrent(row, { action_config: config(next), enabled: next.enabled })
}

async function updateCurrent(row: Rule, patch: { enabled: boolean; action_config?: Json }) {
  const stamp = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString()
  const { data, error } = await rules().update({ ...patch, updated_at: stamp })
    .eq('space_id', row.space_id).eq('created_by', row.created_by!).eq('id', row.id)
    .eq('action_type', KIND).eq('trigger_event', TRIGGER).eq('updated_at', row.updated_at)
    .eq('enabled', row.enabled).select('*').maybeSingle()
  if (error) throw new Error(unavailable)
  return data
}

export async function changeRoutine(owner: Owner, id: RoutineId, revision: string | null, enable: boolean) {
  const { spaceId, actor, zone } = owner
  const key = ruleId(spaceId, actor, id)
  const response = await scoped(spaceId, actor).eq('id', key).maybeSingle()
  if (response.error) return { error: unavailable }
  const row = response.data
  const previous = row && parse(row)
  if ((row && !previous) || (previous?.revision ?? null) !== revision) return { error: conflict }
  // A pause can only disable an existing active revision. It cannot create a row or
  // enter the activation path, and remains available when the plan is full.
  if (row && previous?.enabled) {
    if (enable !== false) return { error: conflict }
    if (!await authorizeRoutineOwner(spaceId, actor)) return { error: 'Only the Space owner can change this flow.' }
    const paused = await updateCurrent(row, { enabled: false })
    return paused?.enabled === false ? { ok: true } : { error: conflict }
  }
  if (enable !== true) return { error: conflict }
  const allowance = await checkActiveAutomationMeter(spaceId)
  if (!allowance.ok) return { error: allowance.error }
  const current = await authorizeRoutineOwner(spaceId, actor)
  if (!current) return { error: 'Only the Space owner can change this flow.' }
  if (current.zone !== zone) return { error: 'The time zone changed. Refresh before scheduling.' }
  const next: Routine = { id, due: nextRoutine(id, zone, new Date()), enabled: true, zone,
    report: previous?.report ?? null, issue: null, revision: revision ?? '' }
  let saved: Rule | null
  if (row) {
    saved = await replace(row, next)
    if (!saved) return { error: conflict }
  } else {
    const { data, error } = await rules().insert({ id: key, action_type: KIND, trigger_event: TRIGGER,
      space_id: spaceId, created_by: actor, enabled: true, name: 'FlowWeb '+id, action_config: config(next) })
      .select('*').maybeSingle()
    if (error?.code === '23505') return { error: conflict }
    if (error || !data) return { error: 'Could not save this flow. Try again.' }
    saved = data
  }
  // Recount after every activation. Different reviews can race for the same final slot.
  // Only the exact revision written above can be disabled by this compensation.
  const meter = await checkActiveAutomationMeter(spaceId, { excludeReviewId: key })
    .catch(() => ({ ok: false as const, error: unavailable }))
  const stillOwner = await authorizeRoutineOwner(spaceId, actor).catch(() => null)
  if (!meter.ok || !stillOwner || stillOwner.zone !== zone) {
    if (!await updateCurrent(saved, { enabled: false })) return { error: conflict }
    return { error: meter.ok ? 'Access or time zone changed. Refresh before scheduling.' : meter.error }
  }
  return { ok: true }
}

export async function pauseRoutines(owner: Owner) {
  if (!await authorizeRoutineOwner(owner.spaceId, owner.actor)) return false
  const { error } = await rules().update({ enabled: false, updated_at: new Date().toISOString() })
    .eq('space_id', owner.spaceId).eq('created_by', owner.actor).eq('action_type', KIND)
    .eq('trigger_event', TRIGGER).eq('enabled', true)
  return !error
}

// No provider, email, publication or site access. Claim by advancing the clock before reading.
// A second compare-and-set discards results if the user paused or replaced a running flow.
export async function runDueRoutines(limit: number, exhausted: () => boolean, now = new Date()) {
  const stats = { prepared: 0, paused: 0, missed: 0, errors: 0 }
  if (exhausted()) return stats
  const { data, error } = await rules().select('*').eq('action_type', KIND).eq('trigger_event', TRIGGER)
    .eq('enabled', true).lte('action_config->>due', now.toISOString())
    .order('action_config->>due', { ascending: true }).limit(limit)
  if (error || !data) throw new Error(unavailable)
  for (const row of data) {
    if (exhausted()) break
    try {
      const r = parse(row)
      if (!row.created_by || !row.enabled) { stats.missed++; continue }
      // A malformed due row must not occupy the front of every limited batch forever.
      if (!r) {
        if (await updateCurrent(row, { enabled: false })) { stats.paused++; stats.errors++ }
        else stats.missed++
        continue
      }
      if (Date.parse(r.due) > now.getTime()) { stats.missed++; continue }
      const owner = await authorizeRoutineOwner(row.space_id, row.created_by)
      if (!owner || owner.zone !== r.zone) {
        if (await replace(row, { ...r, enabled: false, issue: 'Check the Space permissions and time zone before resuming.' })) stats.paused++
        continue
      }
      const next = { ...r, due: nextRoutine(r.id, owner.zone, now) }
      const claim = await replace(row, { ...next, issue: 'Review started. If no result appears, preview again.' })
      if (!claim) { stats.missed++; continue }
      const result = await runRecipe(row.space_id, r.id).catch(() => null)
      const stillOwner = await authorizeRoutineOwner(row.space_id, row.created_by)
      if (!stillOwner || stillOwner.zone !== owner.zone) {
        if (await replace(claim, { ...next, enabled: false, issue: 'Review paused. Check your Space settings.' })) stats.paused++
        else stats.missed++
        continue
      }
      const saved = await replace(claim, result?.ok
        ? { ...next, report: savedReport(r.id, { title: result.title, lines: result.lines, at: now.toISOString() }), issue: null }
        : { ...next, issue: 'No new review available. Check the source and preview again.' })
      if (!saved) stats.missed++
      else if (result?.ok) stats.prepared++
      else stats.errors++
    } catch { stats.errors++ }
  }
  return stats
}
