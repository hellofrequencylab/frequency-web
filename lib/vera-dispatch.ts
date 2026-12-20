// Dispatches from Vera — the next assignment at the end of an On Air session
// (ADR-229, docs/ON-AIR.md). Distinct from broadcast Dispatches (`dispatches`,
// /nearby): a Vera Dispatch is personal, one per member per day, and CACHED —
// generated once, replayed from the table, never live on revisit.
//
// Two-layer design:
//   * The WHAT is deterministic — resolveAssignment() picks the single
//     highest-leverage next thing from systems that already exist (Journey step
//     due, challenge near completion, weekly rhythm gap, depth mark, default).
//     No AI is needed to be correct.
//   * The VOICE is Vera's — P2: AI phrasing over the deterministic payload,
//     budget-gated (aiAvailable + featureOverBudget, the creator-tips pattern)
//     and validated by cleanDispatchCopy; the P1 templates remain the always-on
//     fallback, so the screen never blanks. The cache row shape is unchanged —
//     whatever copy is minted (voiced or template) is what replays forever.

import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import { aiAvailable, featureOverBudget } from '@/lib/ai/usage'
import { completeText } from '@/lib/ai/complete'
import { withVoice } from '@/lib/ai/voice'
import { dispatchDay } from '@/lib/on-air/dispatch-day'
import { cleanDispatchCopy, unstatedActivityWords } from '@/lib/on-air/dispatch-copy'

function db(): SupabaseClient {
  return createAdminClient()
}

interface VeraDispatch {
  day: string
  kind: string
  copy: string
  actionHref: string | null
  actionLabel: string
}

interface Assignment {
  kind: string
  copy: string
  actionHref: string | null
  actionLabel: string
  payload: Record<string, unknown>
}

// The day key `vera_dispatches` is minted and de-duplicated under lives in its own leaf module
// (lib/on-air/dispatch-day.ts) so the Zap menu's hot route can import it without pulling this
// module's AI dependencies behind it. That file carries the full rationale for why the key is the
// COMMUNITY's day and not each member's, and the one-time transition note for the day it flips.

/** Pick the single highest-leverage next thing. Priority order is deliberate:
 *  the next Journey lesson first (the program spine), then a challenge within reach,
 *  then the circle rhythm, then the practice depth mark, then the steady default. */
async function resolveAssignment(profileId: string): Promise<Assignment> {
  const admin = db()

  // 1. Next lesson in an enrolled Journey — the program spine (v2; ADR-253).
  try {
    const { getMemberJourneyProgress } = await import('@/lib/journeys/progress')
    const progress = await getMemberJourneyProgress(profileId)
    for (const p of progress) {
      if (p.nextLesson) {
        return {
          kind: 'journey_step',
          copy: `Next on ${p.title}: ${p.nextLesson.title}. Pick it up where you left off.`,
          actionHref: p.nextLesson.href,
          actionLabel: 'Continue',
          payload: { planId: p.planId, lessonId: p.nextLesson.id },
        }
      }
    }
  } catch {
    // journey read is best-effort; fall through
  }

  // 2. A season challenge more than half done — finish what's close.
  try {
    const { data: rows } = await admin
      .from('challenge_progress')
      .select('current, challenge:season_challenges!inner(name, target, is_active)')
      .eq('profile_id', profileId)
      .is('completed_at', null)
    const near = ((rows ?? []) as unknown as {
      current: number
      challenge: { name: string; target: number; is_active: boolean } | null
    }[])
      .filter((r) => r.challenge?.is_active && r.current > 0 && r.current / r.challenge.target >= 0.5)
      .sort((a, b) => b.current / b.challenge!.target - a.current / a.challenge!.target)[0]
    if (near?.challenge) {
      const left = near.challenge.target - near.current
      return {
        kind: 'challenge_close',
        copy: `${near.challenge.name} is ${left} ${left === 1 ? 'step' : 'steps'} from done. Close it out this week.`,
        actionHref: '/crew',
        actionLabel: 'Open My Quest',
        payload: { left },
      }
    }
  } catch {
    // fall through
  }

  // 3. The circle rhythm — no event attendance this week.
  try {
    const { data: streak } = await admin
      .from('streaks')
      .select('last_activity_at')
      .eq('profile_id', profileId)
      .eq('streak_type', 'attendance')
      .maybeSingle()
    const last = (streak as { last_activity_at: string | null } | null)?.last_activity_at
    const days = last ? (Date.now() - new Date(last).getTime()) / 86_400_000 : Infinity
    if (days > 5) {
      return {
        kind: 'show_up',
        copy: 'The screen part is done. Find one gathering this week and be in the room.',
        actionHref: '/events',
        actionLabel: 'Find a gathering',
        payload: {},
      }
    }
  } catch {
    // fall through
  }

  // 4. A depth mark within reach on their most-practiced thing. Rebuilt on
  //    practice_logs (count completed logs per practice) after the rewards-v3
  //    teardown dropped practice_streaks — the old read always errored, so this
  //    dispatch never fired.
  try {
    const { data: logRows } = await admin
      .from('practice_logs')
      .select('practice_id')
      .eq('profile_id', profileId)
      .eq('completed', true)
      .not('practice_id', 'is', null)
    const counts = new Map<string, number>()
    for (const r of ((logRows as { practice_id: string | null }[] | null) ?? [])) {
      if (r.practice_id) counts.set(r.practice_id, (counts.get(r.practice_id) ?? 0) + 1)
    }
    let topId: string | null = null
    let topCount = 0
    for (const [pid, n] of counts) if (n > topCount) { topId = pid; topCount = n }
    if (topId) {
      const next = [10, 25, 50, 100].find((m) => m > topCount)
      const left = next ? next - topCount : null
      if (next && left !== null && left <= 5) {
        const { data: prac } = await admin
          .from('practices')
          .select('title')
          .eq('id', topId)
          .maybeSingle()
        const title = (prac as { title: string } | null)?.title
        if (title) {
          return {
            kind: 'depth_mark',
            // "N Deep" is a retired award name (docs/NAMING.md, ADR-305): say the count plainly.
            copy: `${left} more ${left === 1 ? 'log' : 'logs'} and ${title} reaches ${next} logs. Keep digging.`,
            actionHref: '/on-air',
            actionLabel: 'Go again tomorrow',
            payload: { mark: next, left },
          }
        }
      }
    }
  } catch {
    // fall through
  }

  // 5. The steady default.
  return {
    kind: 'steady',
    copy: 'Same time tomorrow. Bring one practice. The streak does the rest.',
    actionHref: '/on-air',
    actionLabel: 'See you then',
    payload: {},
  }
}

// --- the voice layer (P2) ----------------------------------------------------

const FEATURE = 'vera-dispatch'

// The voiced line's validator (length, emoji, em dashes, and no activity the fact did not name,
// LIVE-674) lives in the import-free leaf lib/on-air/dispatch-copy.ts; re-exported for callers.
export { cleanDispatchCopy, unstatedActivityWords }

/** Vera phrases the deterministic assignment. Budget-gated; null = use the
 *  template. The facts are handed over verbatim and the model may only rephrase. */
async function voiceCopy(assignment: Assignment, profileId: string): Promise<string | null> {
  try {
    if (!(await aiAvailable())) return null
    if (await featureOverBudget(FEATURE)) return null

    const system = withVoice(
      'You are Vera writing a Dispatch: the one-line next assignment a member sees after finishing a practice session. Rephrase the FACT below in one or two short sentences, 140 characters max. Keep every name and number exactly as given. Add nothing new, no greeting, no sign-off, no questions, no emojis. Never name a kind of practice (a sit, a walk, a run, yoga, breathing, a journal, a stretch) unless the FACT names it: this line is shown after whatever the member practiced today. Direct, warm, brisk, like a trusted operator on the radio. Output only the sentence(s).',
    )
    const res = await completeText({
      accounting: { feature: FEATURE, profileId },
      system,
      messages: [
        {
          role: 'user',
          content: `Kind: ${assignment.kind}\nFact: ${assignment.copy}`,
        },
      ],
      tier: 'haiku',
      maxTokens: 120,
      cacheSystem: true,
    })

    return cleanDispatchCopy(res.text, assignment.copy)
  } catch {
    return null // the template fallback stands
  }
}

/** Today's Dispatch — generated once per (member, day), then read from the cache
 *  forever (replays never re-generate; the insert losing a race reads the winner). */
export async function getOrCreateDispatch(profileId: string): Promise<VeraDispatch> {
  const admin = db()
  const day = dispatchDay()

  const { data: existing } = await admin
    .from('vera_dispatches')
    .select('day, kind, copy, action_href, payload')
    .eq('profile_id', profileId)
    .eq('day', day)
    .maybeSingle()
  if (existing) return fromRow(existing as DispatchRow)

  const assignment = await resolveAssignment(profileId)
  const voiced = await voiceCopy(assignment, profileId)
  if (voiced) assignment.copy = voiced
  const { error } = await admin.from('vera_dispatches').insert({
    profile_id: profileId,
    day,
    kind: assignment.kind,
    copy: assignment.copy,
    action_href: assignment.actionHref,
    payload: { ...assignment.payload, actionLabel: assignment.actionLabel, voiced: !!voiced },
  })
  if (error) {
    // Unique race: someone else generated it this instant — read the winner.
    const { data: winner } = await admin
      .from('vera_dispatches')
      .select('day, kind, copy, action_href, payload')
      .eq('profile_id', profileId)
      .eq('day', day)
      .maybeSingle()
    if (winner) return fromRow(winner as DispatchRow)
  }
  return {
    day,
    kind: assignment.kind,
    copy: assignment.copy,
    actionHref: assignment.actionHref,
    actionLabel: assignment.actionLabel,
  }
}

/** Keep the first assignment of the day without overwriting a concurrent or cached Dispatch.
 * The daily fallback supplies its own activity, so the opener belongs to history only. */
export async function saveSessionDispatch(
  profileId: string,
  dispatch: Pick<VeraDispatch, 'copy' | 'actionHref' | 'actionLabel'>,
  opener: string,
): Promise<void> {
  const prefix = `${opener} `
  const hasPrefix = dispatch.copy.startsWith(prefix)
  const { error } = await db().from('vera_dispatches').upsert({
    profile_id: profileId,
    day: dispatchDay(),
    kind: 'session',
    copy: hasPrefix ? dispatch.copy.slice(prefix.length) : dispatch.copy,
    action_href: dispatch.actionHref,
    payload: { actionLabel: dispatch.actionLabel, sessionOpener: hasPrefix ? opener : null, voiced: false },
  }, { onConflict: 'profile_id,day', ignoreDuplicates: true })
  if (error) throw error
}

interface DispatchRow {
  day: string
  kind: string
  copy: string
  action_href: string | null
  payload: { actionLabel?: string; sessionOpener?: string | null } | null
}

function fromRow(r: DispatchRow): VeraDispatch {
  return {
    day: r.day,
    kind: r.kind,
    copy: r.copy,
    actionHref: r.action_href,
    actionLabel: r.payload?.actionLabel ?? 'Open',
  }
}

/** Past Dispatches, newest first — the scroll-back archive (no live Vera). */
export async function listDispatches(profileId: string, limit = 14, before?: string): Promise<VeraDispatch[]> {
  let query = db()
    .from('vera_dispatches')
    .select('day, kind, copy, action_href, payload')
    .eq('profile_id', profileId)
    .order('day', { ascending: false })
  if (before) query = query.lt('day', before)
  const { data, error } = await query.limit(limit)
  if (error || !data) throw new Error('Dispatch archive unavailable')
  return (data as DispatchRow[]).map((row) => {
    const item = fromRow(row)
    const opener = row.kind === 'session' && row.payload?.sessionOpener
    return opener ? { ...item, copy: `${opener} ${item.copy}` } : item
  })
}
