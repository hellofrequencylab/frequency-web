'use server'

// /admin/decisions, the writes (LIVE-3746): log a decision, change one, and reverse one. Site Admin and
// up, the same gate as the page, and each action checks it again: a hidden form is not a gate. Every input
// goes through parseInput with the zod schemas in lib/ops/decisions-core.ts before anything is read or written, and
// every change is written to the admin audit log with what it was and what it became.
//
// There is no delete action on purpose. A decision that turned out wrong is reversed, and the log keeps
// both the decision and the reversal.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { parseDollars } from '@/lib/ops/budget-core'
import { reverseDecision, saveDecision } from '@/lib/ops/decisions'
import { DECISIONS_HREF, MAX_DECISION_LINKS, decisionFormSchema, reversalSchema, type DecisionInput, type ReversalInput } from '@/lib/ops/decisions-core'
import { parseInput } from '@/lib/validation'

const text = (v: FormDataEntryValue | null): string => (typeof v === 'string' ? v : '')

type Saved = 'yes' | 'reversed' | 'check' | 'two' | 'off' | 'gone' | 'locked' | 'no'

function back(saved: Saved, anchor = 'decisions-log'): never {
  revalidatePath(DECISIONS_HREF)
  redirect(`${DECISIONS_HREF}?saved=${saved}#${anchor}`)
}

// A signer who is not on the Team (SEC-069) reads as 'check': the form only offers Team names, so a
// stranger's id means the form was not used as shown.
const outcome = (reason: 'off' | 'failed' | 'gone' | 'locked' | 'signer'): Saved =>
  reason === 'failed' ? 'no' : reason === 'signer' ? 'check' : reason

export async function saveDecisionAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  let input: DecisionInput
  try {
    input = parseInput(decisionFormSchema, {
      id: text(formData.get('id')) || null,
      title: text(formData.get('title')),
      decision: text(formData.get('decision')),
      why: text(formData.get('why')),
      level: Number(text(formData.get('level'))),
      area: text(formData.get('area')),
      status: text(formData.get('status')),
      decidedBy: formData.getAll('decided_by').map(text).filter(Boolean),
      decidedOn: text(formData.get('decided_on')),
      amountCents: parseDollars(text(formData.get('amount'))),
      reviewOn: text(formData.get('review_on')),
      links: Array.from({ length: MAX_DECISION_LINKS }, (_, i) => ({ label: text(formData.get(`link_label_${i}`)), url: text(formData.get(`link_url_${i}`)) })),
    })
  } catch (err) {
    // Say the one thing a person most often misses: a level 2 decision needs both names.
    const two = err instanceof Error && err.message.includes('A level 2 decision is made by two people')
    back(two ? 'two' : 'check', 'decisions-add')
  }
  const result = await saveDecision(input, admin.profileId)
  if (!result.ok) back(outcome(result.reason))
  await logAdminAction({ actorId: admin.profileId, action: input.id ? 'ops.decision.update' : 'ops.decision.add', targetType: 'ops_decision', targetId: result.changed.id, detail: result.changed })
  back('yes', input.status === 'proposed' ? 'decisions-waiting' : 'decisions-log')
}

export async function reverseDecisionAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin('admin')
  let input: ReversalInput
  try {
    input = parseInput(reversalSchema, {
      id: text(formData.get('id')),
      reversedOn: text(formData.get('reversed_on')),
      note: text(formData.get('note')),
    })
  } catch {
    back('check')
  }
  const result = await reverseDecision(input, admin.profileId)
  if (!result.ok) back(outcome(result.reason))
  await logAdminAction({ actorId: admin.profileId, action: 'ops.decision.reverse', targetType: 'ops_decision', targetId: result.changed.id, detail: result.changed })
  back('reversed')
}
