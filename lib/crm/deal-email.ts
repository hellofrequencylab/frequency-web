import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { escapeLike } from '@/lib/search-sanitize'
import { recordPlanActivity } from '@/lib/calendar/plan-activity-store'
import { emailInNotes, type DealEmailDraft, type DealEmailFacts } from '@/lib/ai/deal-email-core'
import { REACH_OUT_TODO_PREFIX, movesForward, pickCreatorStage } from './creator-deal-core'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

// EMAIL THE PERSON ON A DEAL, FROM ITS PROJECT (owner ask 2026-12-02: "draft an email to the person from the
// deal, directly from Project management"). The reads the drawer's composer starts from, and the record a
// sent email leaves behind. The send itself is the Space's one consent-checked conversation path
// (startSpaceConversationAction), never a second one.
//
// authz-delegated: every function takes a Space id the caller's action has already gated (manage + crm),
// and reads the project and its deal with that space_id, so an id from another Space finds nothing.

type Loose = {
  from: (t: string) => {
    select: (c: string) => Q
    update: (row: Record<string, unknown>) => Q
    insert: (row: Record<string, unknown> | Record<string, unknown>[]) => Promise<{ error: unknown }>
  }
}
type Q = {
  eq: (k: string, v: string) => Q
  in: (k: string, v: readonly string[]) => Q
  is: (k: string, v: null) => Q
  like: (k: string, v: string) => Q
  ilike: (k: string, v: string) => Q
  limit: (n: number) => Q
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>
  then: Promise<{ data: Record<string, unknown>[] | null }>['then']
}

const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Who the email goes to and what Vera may read, for one project that carries a deal. */
interface DealEmailStart {
  dealId: string
  contactId: string | null
  /** The best address we hold: the deal's contact, else the first one written in the project notes. */
  email: string | null
  name: string | null
  facts: Omit<DealEmailFacts, 'senderName' | 'spaceName' | 'callLink'>
}

/** Read the project's deal, its contact and its notes. Null when the project has no deal in this Space. */
export async function readDealEmailStart(spaceId: string, planId: string): Promise<DealEmailStart | null> {
  try {
    const { data: plan } = await db().from('space_plans').select('id, title, notes, deal_id').eq('space_id', spaceId).eq('id', planId).maybeSingle()
    const dealId = str(plan?.deal_id)
    if (!plan || !dealId) return null
    const { data: deal } = await db()
      .from('crm_deals')
      .select('id, title, contact_name, contact_id, stage_id, source')
      .eq('space_id', spaceId)
      .eq('id', dealId)
      .maybeSingle()
    if (!deal) return null
    const contactId = str(deal.contact_id)
    const contact = contactId ? (await db().from('contacts').select('email, display_name').eq('id', contactId).maybeSingle()).data : null
    const stageId = str(deal.stage_id)
    const stage = stageId ? (await db().from('crm_stages').select('name').eq('space_id', spaceId).eq('id', stageId).maybeSingle()).data : null
    const notes = str(plan.notes)
    const name = str(contact?.display_name) ?? str(deal.contact_name)
    return {
      dealId,
      contactId,
      email: str(contact?.email)?.toLowerCase() ?? emailInNotes(notes),
      name,
      facts: {
        title: str(deal.title) ?? str(plan.title) ?? 'this deal',
        contactName: name,
        source: str(deal.source),
        stage: str(stage?.name),
        notes,
      },
    }
  } catch {
    return null
  }
}

/**
 * A person sent the deal's email. Log it on the deal's timeline and on the project, link the deal to the
 * contact the send found or made when it had none, and move the deal forward to Contacted (never back),
 * closing its open "Reach out" to-do, the same moves the deals flow makes when Vera's own first note goes
 * (LIVE-2740). The email itself is already on the contact's timeline through the conversation it opened.
 * Best-effort: the email went, so nothing here throws.
 */
export async function recordDealEmailSent(input: {
  spaceId: string
  planId: string
  dealId: string
  actorProfileId: string
  contactId: string | null
  to: string
  subject: string
}): Promise<void> {
  const { spaceId, dealId } = input
  const stamp = new Date().toISOString()
  try {
    await db().from('crm_activities').insert({
      deal_id: dealId,
      space_id: spaceId,
      kind: 'email',
      body: `Emailed ${input.to}: ${input.subject}`.slice(0, 4000),
      due_at: null,
      created_by: input.actorProfileId,
    })
  } catch {
    /* the timeline line is a convenience */
  }
  try {
    const { data: deal } = await db().from('crm_deals').select('stage_id, contact_id, status').eq('space_id', spaceId).eq('id', dealId).maybeSingle()
    if (deal && deal.status === 'open') {
      const row: Record<string, unknown> = {}
      if (!str(deal.contact_id) && input.contactId) row.contact_id = input.contactId
      const { data: stages } = await db().from('crm_stages').select('id, name, kind, sort_order').eq('space_id', spaceId)
      const list = (stages ?? []) as { id: string; name: string; kind: string; sort_order: number | null }[]
      const target = pickCreatorStage(list, 'contacted')
      if (target && movesForward(list, str(deal.stage_id), target)) row.stage_id = target.id
      if (Object.keys(row).length) {
        row.updated_at = stamp
        await db().from('crm_deals').update(row).eq('id', dealId).eq('space_id', spaceId)
      }
      await db()
        .from('crm_tasks')
        .update({ status: 'done', completed_at: stamp, updated_at: stamp })
        .eq('space_id', spaceId)
        .eq('deal_id', dealId)
        .in('status', OPEN_TASK_STATUSES)
        .like('title', `${REACH_OUT_TODO_PREFIX}%`)
    }
  } catch {
    /* the stage is a convenience too */
  }
  // The note went, so the waiting draft is spent; the next open writes the follow-up from the new stage.
  await storeDealDraft(spaceId, dealId, null)
  await recordPlanActivity({
    planId: input.planId,
    actorProfileId: input.actorProfileId,
    actorSpaceId: spaceId,
    kind: 'field',
    summary: `Emailed ${input.to}: ${input.subject}`.slice(0, 300),
  })
}

/** The sender's first name for Vera's sign-off, else "The team". */
export async function dealEmailSenderName(profileId: string): Promise<string> {
  try {
    const { data } = await db().from('profiles').select('display_name').eq('id', profileId).maybeSingle()
    return str(data?.display_name) ?? 'The team'
  } catch {
    return 'The team'
  }
}

/** This Space's contact for an address (the one a send just found or made), else null. */
export async function spaceContactIdByEmail(spaceId: string, email: string): Promise<string | null> {
  try {
    const { data } = await db().from('contacts').select('id').eq('space_id', spaceId).ilike('email', escapeLike(email)).limit(1).maybeSingle()
    return str(data?.id)
  } catch {
    return null
  }
}

/** Vera's waiting note on a deal (LIVE-2778), else null. Never throws: before the column exists it is null. */
export async function readStoredDealDraft(spaceId: string, dealId: string): Promise<{ subject: string; body: string } | null> {
  try {
    const { data } = await db().from('crm_deals').select('vera_draft').eq('space_id', spaceId).eq('id', dealId).maybeSingle()
    const d = data?.vera_draft as { subject?: unknown; body?: unknown } | null | undefined
    const subject = str(d?.subject)
    const body = str(d?.body)
    return subject && body ? { subject, body } : null
  } catch {
    return null
  }
}

/** Keep (or with null, clear) Vera's waiting note on a deal. Best-effort: the draft is a convenience. */
export async function storeDealDraft(spaceId: string, dealId: string, draft: DealEmailDraft | null): Promise<void> {
  try {
    await db()
      .from('crm_deals')
      .update({ vera_draft: draft ? { subject: draft.subject, body: draft.body } : null, vera_draft_at: draft ? new Date().toISOString() : null })
      .eq('id', dealId)
      .eq('space_id', spaceId)
  } catch {
    /* the column may not exist yet; the drawer drafts on open instead */
  }
}
