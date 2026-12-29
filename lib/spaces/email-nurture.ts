import 'server-only'

// FREQUENCY'S SUBSCRIBER SERIES IN THE EMAIL APP (EMAIL-203). The persona and /subscribe series (nurture_*) are
// Frequency's own emails, so on the root Space they sit in the app's Sequences next to the Space's own, open on a
// kit screen, and each email opens in the one writer. Only for someone who may edit them (canEditNurture). Reads go
// through lib/nurture/store.ts; every write is an existing nurture action (marketing gate on the server).

import { listSequencesWithStats, getSequenceWithStats, getNurtureStepRow } from '@/lib/nurture/store'
import { canEditNurture } from '@/lib/nurture/access'
import { isPersonaId, getPersona } from '@/lib/onboarding/personas'
import { SUBSCRIBE_NURTURE_KEY } from '@/lib/nurture/subscribe'
import { isPlatformSpace } from '@/lib/spaces/platform-email'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
import { blocksFromText, editorBlocks, type EditorBlock } from '@/lib/spaces/email-editor-core'
import { sequenceStatus } from '@/lib/spaces/email-sequences-core'
import type { SequenceRow } from '@/lib/spaces/email-sequences'
import { NURTURE_ID_PREFIX, type NurtureView } from '@/lib/spaces/email-nurture-core'

/** Who a series goes to, in words. */
function whoWords(persona: string): string {
  if (persona === SUBSCRIBE_NURTURE_KEY) return 'When someone confirms their email on /subscribe'
  return isPersonaId(persona) ? `When someone signs up as ${getPersona(persona).label}` : 'When someone signs up'
}

/** The series as Sequences rows, for the root Space and an editor of them. Empty otherwise or when unreadable. */
export async function loadNurtureRows(spaceId: string): Promise<SequenceRow[]> {
  if (!(await isPlatformSpace(spaceId).catch(() => false)) || !(await canEditNurture())) return []
  const all = await listSequencesWithStats().catch(() => [])
  return all.map((s) => ({
    id: `${NURTURE_ID_PREFIX}${s.sequence.id}`,
    name: s.sequence.name || 'Subscriber series',
    starts: whoWords(s.sequence.persona),
    status: sequenceStatus(s.sequence.enabled, s.activeEnrollments, s.activeEnrollments + s.completedEnrollments),
    inIt: s.activeEnrollments,
    clicked: 0,
    replied: 0,
  }))
}

/** One series for its screen, or null (not the root Space, not an editor, or not found). */
export async function loadNurtureView(spaceId: string, id: string): Promise<NurtureView | null> {
  if (!(await isPlatformSpace(spaceId).catch(() => false)) || !(await canEditNurture())) return null
  const s = await getSequenceWithStats(id)
  if (!s) return null
  return {
    id: s.sequence.id,
    name: s.sequence.name || 'Subscriber series',
    who: whoWords(s.sequence.persona),
    enabled: s.sequence.enabled,
    status: sequenceStatus(s.sequence.enabled, s.activeEnrollments, s.activeEnrollments + s.completedEnrollments),
    inIt: s.activeEnrollments,
    done: s.completedEnrollments,
    steps: s.steps.map((st) => ({ id: st.id, order: st.order, delayHours: st.delayHours, subject: st.subject, body: st.body, enabled: st.enabled, designed: !!st.blockJson })),
  }
}

/** One series email as the writer opens it, or null. */
export async function loadNurtureStepForEditor(
  spaceId: string,
  sequenceId: string,
  stepId: string,
): Promise<{ id: string; subject: string; blocks: EditorBlock[]; bench: EditorBlock[] } | null> {
  if (!(await isPlatformSpace(spaceId).catch(() => false)) || !(await canEditNurture())) return null
  const step = await getNurtureStepRow(stepId)
  if (!step || step.sequenceId !== sequenceId) return null
  const doc = step.blockJson ? upgradeLayout(step.blockJson) : null
  return { id: step.id, subject: step.subject, blocks: doc ? editorBlocks(doc) : blocksFromText(step.body), bench: doc?.bench ?? [] }
}
