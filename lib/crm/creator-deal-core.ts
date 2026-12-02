import { HOME_TZ } from '@/lib/time/home-zone'

// CREATOR DEALS, THE PURE HALF (LIVE-2690, deals flow plan 2026-12-01).
//
// A creator deal on Frequency's own pipeline has one goal: a booked free 10-minute walkthrough (the creator call). Its stages are
// Lead, Contacted, Call booked, Call held, Won, Lost (owner card 2026-12-01 23:52Z renamed Qualified to
// Call booked and Proposal to Call held). The deal moves itself at the moments the system can see,
// and every move leaves one to-do with a person and a time, so it shows in Today and on the calendar.
// No React, no Supabase.

type Stage = { id: string; name: string; kind: string; sort_order: number | null }

/** The creator-flow stages, each with the older name it replaced (a pipeline not yet renamed still
 *  works) and its place in the default six, as a last fallback. */
const CREATOR_STAGES = {
  contacted: { names: ['contacted'], position: 2 },
  booked: { names: ['call booked', 'qualified'], position: 3 },
  held: { names: ['call held', 'proposal'], position: 4 },
} as const

export type CreatorStage = keyof typeof CREATOR_STAGES

/** The open stage that stands for `which` on this pipeline: by name first, then by the older name,
 *  then by its place in the default six. Null when the pipeline has none of these. */
export function pickCreatorStage(stages: readonly Stage[], which: CreatorStage): Stage | null {
  const want = CREATOR_STAGES[which]
  const open = stages.filter((s) => s.kind === 'open')
  for (const name of want.names) {
    const hit = open.find((s) => s.name.trim().toLowerCase() === name)
    if (hit) return hit
  }
  return open.find((s) => s.sort_order === want.position) ?? null
}

/** A deal only moves FORWARD on its own: a booking never drags a deal back from Call held. A deal with
 *  no stage, or one whose stage is not on this pipeline, takes the move. */
export function movesForward(stages: readonly Stage[], currentStageId: string | null, target: Stage): boolean {
  if (!currentStageId) return true
  if (currentStageId === target.id) return false
  const current = stages.find((s) => s.id === currentStageId)
  if (!current) return true
  if (current.kind !== 'open') return false
  return (current.sort_order ?? 0) < (target.sort_order ?? 0)
}

/** The call to-do's title. Its prefix is how a reschedule finds the open one to move. */
export const CREATOR_CALL_TODO_PREFIX = 'Creator call with '

export function creatorCallTodoTitle(name: string | null, email: string): string {
  const who = (name ?? '').trim() || email
  return `${CREATOR_CALL_TODO_PREFIX}${who}`.slice(0, 200)
}

/** The claim's reach-out to-do (LIVE-2691). Its prefix is how a second claim finds the open one. */
export const REACH_OUT_TODO_PREFIX = 'Reach out to '

export function reachOutTodoTitle(name: string | null, email: string, eventTitle: string): string {
  const who = (name ?? '').trim() || email
  return `${REACH_OUT_TODO_PREFIX}${who} (claimed ${eventTitle})`.slice(0, 200)
}

/** Due one hour after the claim: the team email asks for a touch "within the hour". */
export function reachOutDueAt(now: Date): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString()
}

/** The call's outcome, pressed on the deal page (LIVE-2720). */
export type CreatorCallOutcome = 'held' | 'no_show'

/** The one to-do each outcome leaves. Held: send the offer today. No-show: rebook tomorrow morning. */
export function outcomeTodoTitle(outcome: CreatorCallOutcome, name: string): string {
  const who = name.trim() || 'them'
  return (outcome === 'held' ? `Send ${who} the Founding Year link` : `Rebook ${who}`).slice(0, 200)
}

/** 9 AM Pacific on the day after `now`, as an ISO instant. Pacific is the launch market (DB time is
 *  UTC); the offset is read for that day, so it holds across daylight saving. */
export function nextMorningPacific(now: Date): string {
  const zone = HOME_TZ
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const [y, m, d] = ymd.split('-').map(Number)
  const guess = new Date(Date.UTC(y, m - 1, d + 1, 17, 0, 0))
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', hour12: false }).format(guess)) % 24
  return new Date(guess.getTime() + (9 - hour) * 60 * 60 * 1000).toISOString()
}

/** True for the stage a booked creator call sits in (Call booked, or its old name). */
export function isCallBookedStage(name: string | null | undefined): boolean {
  return (CREATOR_STAGES.booked.names as readonly string[]).includes((name ?? '').trim().toLowerCase())
}
