import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'

// The generated schema follows the local migration at release.
function store(): SupabaseClient {
  return createAdminClient()
}

type Question = { spaceId: string; contactId: string; inquiryId: string; email: string; question: string }
export async function keepInquiry(input: Question): Promise<boolean> {
  try {
    const { error } = await store().from('relay_pending_inquiries').insert({
      space_id: input.spaceId, contact_id: input.contactId, inquiry_id: input.inquiryId,
      email: input.email, question: input.question,
    })
    // A duplicate belongs to the first request. Only its writer may remove it.
    if (error?.code === '23505') return false
    if (!error) return true
  } catch { /* Preserve the owner notice and both original assignment paths. */ }
  console.error('[relay] Could not confirm inquiry receipt', { spaceId: input.spaceId })
  return false
}

export async function releaseInquiry(input: Question): Promise<void> {
  try {
    const { error } = await store().from('relay_pending_inquiries').delete()
      .eq('space_id', input.spaceId).eq('contact_id', input.contactId).eq('inquiry_id', input.inquiryId)
    if (!error) return
  } catch { /* A replay retains the same contact, Space and submission key. */ }
  console.error('[relay] Inquiry receipt awaiting reconciliation', { spaceId: input.spaceId })
}

// Called only after cron authentication. Disabled pilots are held by the same
// worker as regular queued questions. No visitor-facing side effects run here.
export async function restoreInquiries(): Promise<boolean> {
  if (!process.env.CONCIERGE_SPACE_IDS?.trim()) return true
  try {
    const { error } = await store().rpc('recover_relay_inquiries')
    return !error
  } catch {
    return false
  }
}
