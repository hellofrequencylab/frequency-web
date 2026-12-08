// Enroll a captured lead into their persona's nurture sequence (ADR-131). Called
// fire-safe from captureLead — must never throw into the capture path. Idempotent via
// the unique (sequence_id, contact_id) constraint: a re-captured lead won't double
// enroll. Server-only. Answers whether the person is in the series now (LIVE-3201: a confirm with a persona that
// has no live series falls back to the /subscribe series instead of reaching nobody).

import { createAdminClient } from '@/lib/supabase/admin'
import { getSequenceByPersona } from '@/lib/nurture/store'
import { firstStep, runAtFrom } from '@/lib/nurture/schedule'

export async function enrollInNurture(input: {
  contactId: string
  email: string
  persona: string
}): Promise<boolean> {
  try {
    const seq = await getSequenceByPersona(input.persona)
    if (!seq || !seq.sequence.enabled) return false // no enabled sequence for this persona
    const start = firstStep(seq.steps)
    if (!start) return false // sequence has no sendable steps yet

    const db = createAdminClient()
    const { error } = await db
      .from('nurture_enrollments')
      .upsert(
        {
          sequence_id: seq.sequence.id,
          contact_id: input.contactId,
          email: input.email,
          persona: input.persona,
          status: 'active',
          next_step_order: start.order,
          next_run_at: runAtFrom(Date.now(), start.delayHours),
        },
        { onConflict: 'sequence_id,contact_id', ignoreDuplicates: true },
      )
    if (error) {
      console.error('[nurture] enroll failed:', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[nurture] enroll failed:', err)
    return false
  }
}
