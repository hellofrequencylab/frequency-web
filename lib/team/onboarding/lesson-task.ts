// TEAM ONBOARDING, the task on a lesson: reading settings.onboarding off a Journey lesson and turning it into
// the links the task card shows. Pure, no IO, safe on client and server.
//
// The settings are written by scripts/sync-team-onboarding.mts from lib/team/onboarding/tasks.ts: one study
// block per lesson, its sections each one task. They sit in
// the database beside words a person edits, so they are read defensively: a lesson with no task, or with a
// malformed one, reads as null and renders as a plain lesson. A link is only ever an in-app path.

import { TEAM_ONBOARDING_CATEGORY, type TaskDef } from './contract'

/** One section of a study block: one task's facts (lib/team/onboarding/tasks.ts). */
export interface SectionSettings {
  key: string
  title: string
  feature: string
  tourHref: string
  sandboxHref?: string
  build: string
  play?: string
  /** The proof key in ./proofs.ts, on a section whose result Frequency can see. */
  proof?: string
}

/** What a study block's lesson carries on journey_plan_items.settings.onboarding (since 2026-12-17). */
export interface TaskSettings {
  key: string
  check: TaskDef['check']
  version: number
  sections: SectionSettings[]
}

// Onboarding never quizzes (owner 2026-12-16). A lesson still marked 'quiz' from before reads as a tick.
const CHECKS: readonly string[] = ['auto', 'self', 'quiz']

/** An in-app path, or '' when the value is anything else (an outside URL never becomes a button). */
function inAppPath(v: unknown): string {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : ''
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function readSection(raw: unknown): SectionSettings | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const key = text(r.key)
  if (!key) return null
  const sandboxHref = inAppPath(r.sandboxHref)
  return {
    key,
    title: text(r.title) || key,
    feature: text(r.feature),
    tourHref: inAppPath(r.tourHref),
    ...(sandboxHref ? { sandboxHref } : {}),
    build: text(r.build),
    ...(text(r.play) ? { play: text(r.play) } : {}),
    ...(text(r.proof) ? { proof: text(r.proof) } : {}),
  }
}

/** Parse a lesson's `settings.onboarding`, or null when the lesson is not a study block (a retired one-task
 *  lesson from before 2026-12-17 has no sections and reads as a plain lesson). */
export function readTaskSettings(settings: unknown): TaskSettings | null {
  const raw = (settings as { onboarding?: unknown } | null | undefined)?.onboarding
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.key !== 'string' || !r.key || typeof r.check !== 'string' || !CHECKS.includes(r.check) || !Array.isArray(r.sections)) return null
  const sections = r.sections.map(readSection).filter((x): x is SectionSettings => !!x)
  if (!sections.length) return null
  return {
    key: r.key,
    check: (r.check === 'quiz' ? 'self' : r.check) as TaskDef['check'],
    version: typeof r.version === 'number' ? r.version : 1,
    sections,
  }
}

/** Who the links are filled for. Either can be missing: no handle yet, no sandbox made yet. */
interface TaskPerson {
  handle: string | null
  sandboxSlug: string | null
}

interface TaskLinks {
  /** The real screen, filled in. Null when the task has no screen, or its screen is in a sandbox not made yet. */
  tour: string | null
  /** The tour screen is itself inside the person's sandbox (every Track C task), so one button covers both. */
  tourInSandbox: boolean
  /** The same screen inside the sandbox. Null with no sandbox, or when the tour already is the sandbox. */
  sandbox: string | null
  /** The task points at the sandbox and the person has not made one. */
  needsSandbox: boolean
}

function fill(href: string, who: TaskPerson): string | null {
  if (!href) return null
  if (href.includes('{sandbox}') && !who.sandboxSlug) return null
  if (href.includes('{handle}') && !who.handle) return null
  return href.replaceAll('{sandbox}', who.sandboxSlug ?? '').replaceAll('{handle}', who.handle ?? '')
}

/** The task card's links for one person: {sandbox} and {handle} filled, anything unfillable left out. */
export function taskLinks(task: Pick<SectionSettings, 'tourHref' | 'sandboxHref'>, who: TaskPerson): TaskLinks {
  const tourInSandbox = task.tourHref.includes('{sandbox}')
  const pointsAtSandbox = tourInSandbox || !!task.sandboxHref
  return {
    tour: fill(task.tourHref, who),
    tourInSandbox,
    sandbox: tourInSandbox ? null : fill(task.sandboxHref ?? '', who),
    needsSandbox: pointsAtSandbox && !who.sandboxSlug,
  }
}

/**
 * Whether someone who is not the author may open a PRIVATE Journey's lessons. The engine's rule is "a private
 * Journey is its author's draft", which is right for every Journey but these: an onboarding track is private
 * so it is never listed or sold, yet the teammate enrolled in it has to be able to take it, and the people who
 * run the Space it lives on have to be able to walk it. Nothing else about the door changes.
 */
export function privateTrackOpenTo(plan: { category?: string | null }, entry: { enrolled: boolean; canManage: boolean }): boolean {
  return plan.category === TEAM_ONBOARDING_CATEGORY && (entry.enrolled || entry.canManage)
}

/** How an unclear task reads on the Help gaps list: which task, then the teammate's own words. */
export function unclearTaskQuestion(key: string, lessonTitle: string, note: string): string {
  const name = lessonTitle.replace(new RegExp(`^${key.replace('.', '\\.')}\\s*·\\s*`), '').trim()
  return `Team onboarding ${key}${name ? ` (${name})` : ''}: ${note.trim().replace(/\s+/g, ' ')}`.slice(0, 500)
}
