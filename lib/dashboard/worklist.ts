import { buildTodayCards, type TodayCard } from '@/lib/ai/vera/today'
import type { WorklistRow } from './scores'

// Kept apart from scores.ts: most pages reach the score reads, and this is the only one that drafts with Vera,
// so only the surfaces that show the worklist carry the AI SDK.

/** Map a Today card to a worklist row (the same ranked set Today shows, projected for the cockpit). */
function toWorklistRow(card: TodayCard): WorklistRow {
  return {
    contactId: card.contactId,
    name: card.name,
    context: card.context,
    whyNow: card.whyNow,
    playbookName: card.playbookName,
    autonomyTier: card.autonomyTier,
  }
}

/**
 * The who-needs-attention worklist for a scope, reusing buildTodayCards so it agrees with Vera Today
 * by construction (same ranker, same scoping). Pass a `spaceId` for the Space scope, or omit it for
 * the platform scope. FAIL-SAFE: buildTodayCards never throws (empty list on any error). Returns the
 * rows plus the count still owed on the Later shelf (the "how many more" tail).
 */
export async function getWorklist(opts: { spaceId?: string | null } = {}): Promise<{
  rows: WorklistRow[]
  laterCount: number
}> {
  const { cards, laterCount } = await buildTodayCards(opts)
  return { rows: cards.map(toWorklistRow), laterCount }
}
