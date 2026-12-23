import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// authz-delegated: no caller identity exists here. The only caller is lib/comms/relay-recovery.ts:
// the contact form intake, after it has resolved the public Space and saved the inquiry, and the queue
// worker replaying that saved record. Space and contact ids come from those records, never from a request.
// Server only. The referring workflow must first authenticate its source and resolve the
// Space and contact ids from trusted records. Never expose a thread id to a public form.
type Inquiry = {
  spaceId: string
  contactId: string
  source: 'contact_form' | 'concierge' | 'event' | 'marketplace' | 'partner'
  inquiryId: string
  email: string
  question: string
}

/**
 * The same question when the Space's contact allowance is full: a thread with no contact behind it, and no
 * contact made (LIVE-4683). Someone the Space already has is linked to their own record. Null means it did not
 * land and may be tried again with the same inquiry id.
 */
export type GuestInquiry = Omit<Inquiry, 'contactId' | 'source'> & { source: 'contact_form' | 'concierge'; name: string | null }

export async function intakeGuestInquiry(input: GuestInquiry): Promise<string | null> {
  const question = input.question.trim()
  const email = input.email.trim().toLowerCase()
  if (!input.spaceId || !input.inquiryId || !email || !question || question.length > 4000) return null
  try {
    const { data, error } = await createAdminClient().rpc('intake_relay_question_without_contact', {
      p_space_id: input.spaceId,
      p_source: input.source,
      p_inquiry_id: input.inquiryId,
      p_email: email,
      p_name: input.name ?? '',
      p_question: question,
    })
    return error ? null : data
  } catch {
    return null
  }
}

export async function intakeRelayInquiry(input: Inquiry): Promise<string | null> {
  const args = {
    p_space_id: input.spaceId,
    p_contact_id: input.contactId,
    p_source: input.source,
    p_inquiry_id: input.inquiryId,
    p_email: input.email.trim().toLowerCase(),
    p_question: input.question.trim(),
  }
  if (!args.p_space_id || !args.p_contact_id || !args.p_inquiry_id || !args.p_email ||
      !args.p_question || args.p_question.length > 4000) return null
  try {
    // Local migration 20270401090700, pending generated database types.
    const db = createAdminClient() as unknown as {
      rpc(name: 'intake_relay_inquiry', params: typeof args): Promise<{ data: string | null; error: unknown }>
    }
    const { data, error } = await db.rpc('intake_relay_inquiry', args)
    return error ? null : data
  } catch {
    return null
  }
}
