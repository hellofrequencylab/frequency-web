'use server'

// TEAM ONBOARDING (LIVE-3785): "Was this clear?" on a task. A no, with a note, lands in the same store the
// admin Help gaps tab reads (ai_help_queries, deflected), so a confusing task shows up on the to-write list
// beside the questions Vera could not answer. Nothing is emailed and nothing else is written.

import { getCallerProfile } from '@/lib/auth'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { getPlan } from '@/lib/journey-plans'
import { loadJourneyEntryFacts } from '@/lib/journeys/entry-door'
import { canEnterJourney } from '@/lib/journeys/entry-gate'
import { logHelpQuery } from '@/lib/ai/usage'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'
import { readTaskSettings, unclearTaskQuestion } from '@/lib/team/onboarding/lesson-task'

export async function reportUnclearTaskAction(slug: string, itemId: string, note: string): Promise<ActionResult<void>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Sign in first.')
  const said = typeof note === 'string' ? note.trim() : ''
  if (!said) return fail('Say what was unclear, in a line or two.')

  const loaded = await getPlan(slug)
  if (!loaded || loaded.plan.category !== TEAM_ONBOARDING_CATEGORY) return fail('Task not found.')
  // The same door as the lesson itself: the enrolled teammate, or someone who runs the Space.
  const entry = await loadJourneyEntryFacts(caller.id, loaded.plan)
  if (!canEnterJourney(entry)) return fail('Task not found.')
  const item = loaded.items.find((it) => it.id === itemId)
  const task = readTaskSettings(item?.settings)
  if (!item || !task) return fail('Task not found.')

  await logHelpQuery({
    question: unclearTaskQuestion(task.key, item.title ?? '', said),
    confidence: 0,
    answered: false,
    deflected: true,
    topCategory: 'team-onboarding',
    topSlug: task.key,
    profileId: caller.id,
  })
  return ok()
}

// THE REBUILT FOCUS VIEW (JRN-037): "Was this clear?" sits in the StepBar after every step, not only on a
// team task. A task keeps its own report above (its key files it under the task); any other step lands in
// the same Help gaps list under the Journey's slug, with the step's title, so the author sees which step lost
// people. The same door as the lesson: the enrolled member, the author, or someone who runs the Space.
export async function reportUnclearStepAction(slug: string, itemId: string, note: string): Promise<ActionResult<void>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Sign in first.')
  const said = typeof note === 'string' ? note.trim().slice(0, 400) : ''
  if (!said) return fail('Say what was unclear, in a line or two.')

  const loaded = await getPlan(slug)
  if (!loaded) return fail('Step not found.')
  const item = loaded.items.find((it) => it.id === itemId)
  if (!item) return fail('Step not found.')
  if (readTaskSettings(item.settings)) return reportUnclearTaskAction(slug, itemId, said)
  const entry = await loadJourneyEntryFacts(caller.id, loaded.plan)
  if (!canEnterJourney(entry)) return fail('Step not found.')

  await logHelpQuery({
    question: `Unclear Journey step "${item.title ?? 'Untitled'}" in ${loaded.plan.title}: ${said}`,
    confidence: 0,
    answered: false,
    deflected: true,
    topCategory: 'journey-step',
    topSlug: slug,
    profileId: caller.id,
  })
  return ok()
}
