// PLAYBOOKS (ADR-1386 P5). A Plan template: to-do titles, notes, event defaults.
// Pure: copying a playbook onto a Plan is one function.

export interface PlanPlaybook {
  id: string
  spaceId: string
  title: string
  eventType: string
  taskTitles: string[]
  notes: string | null
}

export function copyPlaybookToPlan(playbook: PlanPlaybook): {
  title: string
  notes: string | null
  taskTitles: string[]
} {
  return {
    title: playbook.title,
    notes: playbook.notes,
    taskTitles: playbook.taskTitles.filter((t) => t.trim()).slice(0, 40),
  }
}

/** One carried to-do: its words, and the offset that re-anchors it to the NEW date (ADR-1386 P5). */
interface CarriedTask {
  title: string
  dueOffsetDays: number | null
}

/**
 * Run it again: copy a finished Plan onto a new date, clearing completion.
 *
 * THE OFFSET IS CARRIED, THE RESOLVED DUE DATE IS NOT. "Confirm the sound engineer, 14 days before"
 * is a fact about the plan and survives; "due 8 October" was a fact about the last time it ran and
 * would be nonsense on the new date. The copies resolve against whatever date the new Plan gets.
 */
export function runItAgain(opts: {
  title: string
  notes: string | null
  tasks: readonly CarriedTask[]
}): { title: string; notes: string | null; tasks: CarriedTask[] } {
  const base = opts.title.replace(/\s+\(again\)$/i, '').trim() || 'Plan'
  return {
    title: `${base} (again)`,
    notes: opts.notes,
    tasks: (opts.tasks ?? [])
      .map((t) => ({ title: t.title.trim(), dueOffsetDays: t.dueOffsetDays ?? null }))
      .filter((t) => t.title.length > 0),
  }
}

// ── FRAMEWORKS: A PLAYBOOK WITH ROLES (SCAN-1389) ───────────────────────────────────────────────
//
// A playbook used to be a list of to-do TITLES, so every copied to-do started with no holder and no
// date. A framework is the same playbook with two more facts per step: the ROLE that does it and
// how many days after the start it is due. "New Frequency business" is the first one: the steps we
// run for every new Business Space, each assigned to Sales, Setup or Success.
//
// A role is a seat, not a person. Who sits in it is the framework's `roleHolders` (per Space), so
// the steps stay the same when the team changes and one edit reassigns every future client.
//
// Pure. The rows live in `space_plan_playbooks.steps` / `.role_holders` (lib/crm/frameworks.ts).

export const FRAMEWORK_ROLES = ['sales', 'setup', 'success'] as const
export type FrameworkRole = (typeof FRAMEWORK_ROLES)[number]

/** The word each role shows as, and the one line that says what the seat is for. */
export const FRAMEWORK_ROLE_META: Record<FrameworkRole, { label: string; blurb: string }> = {
  sales: { label: 'Sales', blurb: 'Closes the deal and hands the client over.' },
  setup: { label: 'Setup', blurb: 'Gets their Space built and ready to take money.' },
  success: { label: 'Success', blurb: 'Gets them to a first event and checks in after.' },
}

export function frameworkRole(value: unknown): FrameworkRole | null {
  return FRAMEWORK_ROLES.includes(value as FrameworkRole) ? (value as FrameworkRole) : null
}

/** One step of a framework: the to-do, the role that does it, the day it is due after the start. */
export interface PlaybookStep {
  title: string
  /** The role that holds this to-do, or null for "whoever starts the Plan". */
  role: FrameworkRole | null
  /** Days after the start date this is due (0 = the same day), or null for no due date. */
  offsetDays: number | null
}

export type RoleHolders = Partial<Record<FrameworkRole, string>>

const STEP_TITLE_MAX = 200
const STEPS_MAX = 40
const STEP_OFFSET_MAX = 400
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The steps a playbook keeps, from whatever the jsonb column or a form handed in. A step with no
 *  words is dropped; an unknown role or a made-up offset becomes null rather than a guess. */
export function parsePlaybookSteps(raw: unknown): PlaybookStep[] {
  if (!Array.isArray(raw)) return []
  const out: PlaybookStep[] = []
  for (const item of raw) {
    if (out.length >= STEPS_MAX) break
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const title = typeof rec.title === 'string' ? rec.title.replace(/\s+/g, ' ').trim().slice(0, STEP_TITLE_MAX) : ''
    if (!title) continue
    const offset = rec.offsetDays
    out.push({
      title,
      role: frameworkRole(rec.role),
      offsetDays:
        typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 && offset <= STEP_OFFSET_MAX ? offset : null,
    })
  }
  return out
}

/** Who sits in each role, from the jsonb column or a form. Only a known role with a real profile id
 *  is kept, so a stale or hand-typed value never becomes an assignee. */
export function parseRoleHolders(raw: unknown): RoleHolders {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: RoleHolders = {}
  for (const role of FRAMEWORK_ROLES) {
    const v = (raw as Record<string, unknown>)[role]
    if (typeof v === 'string' && UUID_RE.test(v)) out[role] = v
  }
  return out
}

/** A to-do ready to be written onto a Plan: its words, its holder and its due day. */
export interface FrameworkTodo {
  title: string
  role: FrameworkRole | null
  assigneeProfileId: string | null
  /** yyyy-mm-dd, or null when the step has no offset or the start day is unknown. */
  dueDay: string | null
}

function addDays(dayKey: string, days: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey)
  if (!m) return null
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days))
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10)
}

/**
 * Turn a framework's steps into the to-dos one client gets.
 *
 * Each step goes to the person in its role. A role nobody sits in yet, and a step with no role,
 * fall to `fallbackHolder` (the deal's holder), so a to-do never starts unassigned: an unassigned
 * to-do shows in nobody's Inbox, which is the gap this exists to close. The due day is the start
 * day plus the step's offset.
 */
export function frameworkTodos(opts: {
  steps: readonly PlaybookStep[]
  roleHolders: RoleHolders
  fallbackHolder: string | null
  startDay: string | null
}): FrameworkTodo[] {
  return opts.steps.map((step) => ({
    title: step.title,
    role: step.role,
    assigneeProfileId: (step.role ? opts.roleHolders[step.role] : undefined) ?? opts.fallbackHolder ?? null,
    dueDay: opts.startDay && step.offsetDays !== null ? addDays(opts.startDay, step.offsetDays) : null,
  }))
}

/** A framework the code ships, written into a Space's playbooks the first time it is needed. */
export interface FrameworkSeed {
  slug: string
  title: string
  notes: string
  steps: PlaybookStep[]
}

/**
 * NEW FREQUENCY BUSINESS (owner ruling 2026-11-28: the first framework). What we do for every new
 * Business Space, from the sale to the 30-day check-in: setup, Spotlight, first event. Offsets are
 * days after the deal is won.
 */
export const NEW_FREQUENCY_BUSINESS: FrameworkSeed = {
  slug: 'new-frequency-business',
  title: 'New Frequency business',
  notes: 'Onboarding for a new Business Space: get it set up, get Spotlight live, get to a first event.',
  steps: [
    { title: 'Send the welcome and confirm what they bought', role: 'sales', offsetDays: 0 },
    { title: 'Book the kickoff call', role: 'sales', offsetDays: 1 },
    { title: 'Hand over to Setup with notes from the sale', role: 'sales', offsetDays: 2 },
    { title: 'Create or claim their Space and make them the owner', role: 'setup', offsetDays: 3 },
    { title: 'Set up Spotlight: photo, bio and links', role: 'setup', offsetDays: 5 },
    { title: 'Pick a theme and publish their Space site', role: 'setup', offsetDays: 7 },
    { title: 'Connect payouts so they can take money', role: 'setup', offsetDays: 7 },
    { title: 'Import their contacts', role: 'setup', offsetDays: 9 },
    { title: 'Plan their first event with them', role: 'success', offsetDays: 10 },
    { title: 'Publish the first event', role: 'success', offsetDays: 14 },
    { title: 'Check in after the first event', role: 'success', offsetDays: 21 },
    { title: '30-day review: what is working and the next step', role: 'success', offsetDays: 30 },
  ],
}

/** Every framework the code ships, by slug. */
export const FRAMEWORK_SEEDS: readonly FrameworkSeed[] = [NEW_FREQUENCY_BUSINESS]
