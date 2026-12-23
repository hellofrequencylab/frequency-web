import 'server-only'

import { createHash } from 'node:crypto'
import { conversationPath, followUpSource } from '@/lib/crm/follow-up-source'
import { createClient } from '@/lib/supabase/server'
import { buildTaskInsert } from '@/lib/crm/tasks-core'
import { shiftDayKey } from '@/lib/calendar/date-move'
import { dayInZone } from '@/lib/time/zone'
import { type ActionResult, fail, ok } from '@/lib/action-result'

export { conversationPath }

type DealOption = { id: string; title: string }
type Scope = { spaceId: string; slug: string; contactId: string }
const TRANSIENT = 'We could not confirm this follow-up. Check Today or try again.'

// Server-only. Callers check the CRM and inbox permissions before entering this module.
// Use only the contact attached to the Space thread. Personal messages, email inferred
// matches, conversation contents and internal notes never enter the deal or Today.
export async function openFollowUpDeals(spaceId: string, contactId: string): Promise<DealOption[] | null> {
  try {
    const { data, error } = await (await createClient()).from('crm_deals')
      .select('id, title').eq('space_id', spaceId).eq('contact_id', contactId)
      .eq('status', 'open').is('closed_at', null).order('updated_at', { ascending: false })
    return error ? null : data
  } catch {
    return null
  }
}

type ThreadScope = Scope & { conversationId: string }
export type FollowUpReview = {
  id: string
  dueAt: string | null
  dealId: string | null
  assigneeId: string | null
  status: string
  updatedAt: string
}

// Tasks and deals share a contact, but a contact may have many unrelated conversations.
// Only the first-line reference identifies a thread. Rebuild links from the current slug.
export async function conversationFollowUps(scope: ThreadScope): Promise<FollowUpReview[] | null> {
  try {
    const { data, error } = await (await createClient()).from('crm_tasks')
      .select('id, status, notes, deal_id, assignee_profile_id, due_at, updated_at')
      .eq('space_id', scope.spaceId).eq('contact_id', scope.contactId).is('plan_id', null)
      .order('created_at', { ascending: false })
    // Don't assume a task is missing when the API truncated a large contact's history.
    if (error || !data || data.length >= 1000) return null
    return data.filter(row => followUpSource(row.notes)?.id === scope.conversationId)
      .map(row => ({
        id: row.id, dueAt: row.due_at, dealId: row.deal_id, status: row.status,
        assigneeId: row.assignee_profile_id, updatedAt: row.updated_at,
      }))
  } catch {
    return null
  }
}

// A custom name-based UUID uses the existing primary key to serialize concurrent inserts,
// even across processes. The next deliberate follow-up gets a new key after completion.
// Never upsert: two managers choosing different owners must not overwrite each other.
function followUpKey(scope: ThreadScope, deal: string | null, previous: string | null) {
  const bytes = createHash('sha256').update(JSON.stringify([
    'space-thread-followup-v1', scope.spaceId, scope.contactId, scope.conversationId, deal, previous,
  ])).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x80
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function retryResult(task: FollowUpReview, owner: string): ActionResult<{ existing: boolean }> {
  if (task.status === 'done') return fail('This follow-up was completed. Refresh before scheduling another.')
  if (task.assigneeId !== owner) return fail('A teammate already has this follow-up. Refresh to see who is handling it.')
  return ok({ existing: true })
}

export async function saveConversationFollowUp(
  scope: ThreadScope & { viewerProfileId: string; ref: string; assigneeId?: string; timeZone?: string | null },
  input: { dealId: string | null; days: number; previousId?: string | null },
): Promise<ActionResult<{ existing: boolean }>> {
  const { slug, spaceId, contactId, conversationId, viewerProfileId, ref } = scope
  const owner = scope.assigneeId ?? viewerProfileId
  if (![1, 2, 7].includes(input.days)) return fail('Choose a follow-up date.')
  if (input.dealId !== null && (typeof input.dealId !== 'string' || !input.dealId)) return fail('Choose an open deal.')
  const { dealId } = input
  try {
    const db = await createClient()
    const contact = await db.from('contacts').select('id').eq('space_id', spaceId).eq('id', contactId).maybeSingle()
    if (contact.error) return fail(TRANSIENT)
    if (!contact.data) return fail('This contact is no longer in your Space.')
    if (dealId) {
      const deal = await db.from('crm_deals').select('id')
        .eq('space_id', spaceId).eq('contact_id', contactId).eq('id', dealId)
        .eq('status', 'open').is('closed_at', null).maybeSingle()
      if (deal.error) return fail(TRANSIENT)
      if (!deal.data) return fail('Choose an open deal for this contact in your Space.')
    }
    const history = await conversationFollowUps(scope)
    if (!history) return fail(TRANSIENT)
    const linked = history.filter(task => task.dealId === dealId)
    const active = linked.find(task => task.status !== 'done')
    if (active) return retryResult(active, owner)
    const previous = linked[0]?.id ?? null
    if (input.previousId !== undefined && previous !== input.previousId) {
      return fail('This thread changed. Refresh to review its latest follow-up.')
    }
    const id = followUpKey(scope, dealId, previous)
    const row = buildTaskInsert({
      contactId, createdBy: viewerProfileId, assigneeProfileId: owner,
      title: 'Follow up on conversation #' + ref, notes: conversationPath(slug, conversationId),
      // A day on the Space's own calendar, stored the way every other to-do is. The plain time of the press
      // landed on the next day once it was past 4pm in California.
      dueAt: `${shiftDayKey(dayInZone(new Date(), scope.timeZone), input.days)}T12:00:00.000Z`,
    }, spaceId)
    if (!row) return fail(TRANSIENT)
    const { error } = await db.from('crm_tasks').insert({ ...row, id, deal_id: dealId })
    if (!error) return ok({ existing: false })
    if (error.code !== '23505') return fail(TRANSIENT)
    const saved = (await conversationFollowUps(scope))?.find(t => t.id === id && t.dealId === dealId)
    return saved ? retryResult(saved, owner) : fail(TRANSIENT)
  } catch {
    return fail(TRANSIENT)
  }
}

// Only the existing, reviewed record can be closed. Recheck contact, Space, conversation,
// project boundary, timestamp and current owner to reject stale or reassigned work.
export async function finishConversationFollowUp(
  scope: ThreadScope & { viewerProfileId: string },
  input: { taskId: string; updatedAt: string },
): Promise<ActionResult> {
  const current = (await conversationFollowUps(scope))?.find(t => t.id === input.taskId)
  if (!current || current.assigneeId !== scope.viewerProfileId) return fail('Refresh to check the assigned follow-up.')
  if (current.status === 'done') return ok()
  if (current.updatedAt !== input.updatedAt || !['open', 'doing'].includes(current.status)) {
    return fail('This follow-up has changed. Refresh before marking it done.')
  }
  try {
    const now = new Date().toISOString()
    const { data, error } = await (await createClient()).from('crm_tasks')
      .update({ status: 'done', completed_at: now, updated_at: now })
      .eq('space_id', scope.spaceId).eq('contact_id', scope.contactId).eq('id', current.id)
      .eq('status', current.status).eq('updated_at', current.updatedAt)
      .eq('assignee_profile_id', scope.viewerProfileId).is('plan_id', null).select('id').maybeSingle()
    return error || !data ? fail('Could not confirm completion. Refresh and try again.') : ok()
  } catch {
    return fail(TRANSIENT)
  }
}

// Task notes are editable. Never render them as URLs. Re-resolve just the referenced threads
// for this same Space and same contact, then construct new, internal URLs from those rows.
export async function dealFollowUpThreads({ spaceId, slug, contactId, dealId }: Scope & { dealId: string }) {
  try {
    const db = await createClient()
    const { data, error } = await db.from('crm_tasks').select('notes')
      .eq('space_id', spaceId).eq('contact_id', contactId).eq('deal_id', dealId)
      .order('created_at', { ascending: false })
    if (!data || error) return []
    const ids = new Set<string>()
    for (const { notes } of data) {
      const id = followUpSource(notes)?.id
      if (id) ids.add(id)
      if (ids.size === 20) break
    }
    if (!ids.size) return []
    const result = await db.from('comms_conversations').select('id, ref')
      .eq('space_id', spaceId).eq('contact_id', contactId).in('id', [...ids])
      .order('last_activity_at', { ascending: false })
    if (result.error || !result.data) return []
    return result.data.map(({ id, ref }) => ({ href: conversationPath(slug, id), ref }))
  } catch {
    return []
  }
}
