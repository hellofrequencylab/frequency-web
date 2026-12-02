import type { AdaptedCalendar } from './adapters'
import type { PlannerPlan } from './types'

// CO-HOSTING, as pure functions over the adapted calendar (P7). The
// handshake itself lives in lib/calendar/plan-shares.ts and its three server doors; this is what the
// calendar shows between a press and the page coming back with the truth, and the words the Details
// block and the rail print. Nothing here writes, and nothing here reads a clock.

/** What a guest answers an invite with. */
export type InviteAnswer = 'accepted' | 'declined'

/** The calendar as THIS Space sees it once it has answered an invite. A yes marks this Space as a
 *  co-host. A no takes the Plan, its dates and its to-dos off THIS Space's calendar and nothing else:
 *  the host's Plan, and every other Space on it, is untouched, because the Plan was never ours to
 *  delete (the prototype deleted it outright; that is the defect this replaces). */
export function answerInvite(data: AdaptedCalendar, planId: string, ownSpaceId: string, answer: InviteAnswer): AdaptedCalendar {
  if (answer === 'accepted') {
    return {
      ...data,
      plans: data.plans.map((p) =>
        p.id === planId ? { ...p, spaces: p.spaces.map((s) => (s.id === ownSpaceId ? { ...s, status: 'accepted' as const } : s)) } : p,
      ),
    }
  }
  return {
    ...data,
    plans: data.plans.filter((p) => p.id !== planId),
    items: data.items.filter((i) => i.plan !== planId),
    tasks: data.tasks.filter((t) => t.plan !== planId),
  }
}

/** The Plan with one more Space invited to co-host it. */
export function addInvited(data: AdaptedCalendar, planId: string, space: { id: string; name: string }, shareId: string): AdaptedCalendar {
  return {
    ...data,
    spaceNames: { ...data.spaceNames, [space.id]: space.name },
    plans: data.plans.map((p) =>
      p.id === planId && !p.spaces.some((s) => s.id === space.id)
        ? { ...p, spaces: [...p.spaces, { id: space.id, role: 'Co-host' as const, status: 'pending' as const, shareId }] }
        : p,
    ),
  }
}

/** The Plan with an invite taken back: that Space leaves its list and the Plan stays. */
export function dropInvited(data: AdaptedCalendar, planId: string, spaceId: string): AdaptedCalendar {
  return {
    ...data,
    plans: data.plans.map((p) => (p.id === planId ? { ...p, spaces: p.spaces.filter((s) => s.id !== spaceId) } : p)),
  }
}

type CohostLabel = 'Host' | 'Co-host' | 'Invited'

interface CohostRow {
  id: string
  name: string
  label: CohostLabel
  /** The Space looking at the calendar. */
  you: boolean
  /** The share an invited Space's row can be taken back through. */
  shareId: string | null
}

/** The Spaces on a Plan as the Details block lists them: the host first, then those working it, then
 *  those still invited. */
export function cohostRows(plan: PlannerPlan, ownSpaceId: string, ownName: string, names: Readonly<Record<string, string>>): CohostRow[] {
  const rank: Record<CohostLabel, number> = { Host: 0, 'Co-host': 1, Invited: 2 }
  return plan.spaces
    .map((s): CohostRow => ({
      id: s.id,
      name: s.id === ownSpaceId ? ownName : (names[s.id] ?? 'Another Space'),
      label: s.role === 'Host' ? 'Host' : s.status === 'pending' ? 'Invited' : 'Co-host',
      you: s.id === ownSpaceId,
      shareId: s.shareId ?? null,
    }))
    .sort((a, b) => rank[a.label] - rank[b.label])
}

/** The Spaces this one may still invite to a Plan: its collaborators, minus any already on it. */
export function inviteChoices(collaborators: readonly { id: string; name: string }[], plan: PlannerPlan): { id: string; name: string }[] {
  const taken = new Set(plan.spaces.map((s) => s.id))
  return collaborators.filter((c) => !taken.has(c.id)).sort((a, b) => a.name.localeCompare(b.name))
}

/** True when this Space hosts the Plan, which is the only Space that may invite or take an invite back. */
export function hostsPlan(plan: PlannerPlan, ownSpaceId: string): boolean {
  return plan.spaces.some((s) => s.id === ownSpaceId && s.role === 'Host')
}
