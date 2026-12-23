import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'

const reviewDb = (): SupabaseClient => createAdminClient()

export async function captureMembershipConflict(space: string, member: string, linked: string, incoming: string) {
  if (!linked || !incoming || linked === incoming) return
  const { error } = await reviewDb().from('membership_billing_reviews').insert([{
    dedupe_key: JSON.stringify([space, member, linked, incoming]),
    space_id: space, member_profile_id: member, linked_subscription: linked, other_subscription: incoming,
  }])
  if (error && error.code !== '23505') throw Error('Could not record competing memberships. Retry reconciliation.')
}

type Review = {
  dedupe_key: string
  space_id: string
  member_profile_id: string
  linked_subscription: string
  other_subscription: string
  created_at: string
}

export async function pendingMembershipReviews(): Promise<Review[] | null> {
  try {
    const { data, error } = await reviewDb().from('membership_billing_reviews')
      .select('dedupe_key, space_id, member_profile_id, linked_subscription, other_subscription, created_at')
      .is('resolved_at', null).order('created_at').limit(50)
    return error ? null : data
  } catch { return null }
}

type Retrieved = { id: string; status: string; metadata: Record<string, string> }

// Never close from a browser assertion or a transient payment failure.
export async function verifiedClosure(review: Review, read: (id: string) => Promise<Retrieved>) {
  const ids = [review.linked_subscription, review.other_subscription]
  if (!ids[0] || !ids[1] || ids[0] === ids[1]) return false
  const subs = await Promise.all(ids.map(id => read(id)))
  return subs.every((s,i) => s.id === ids[i] && s.metadata.kind === 'space_membership'
    && s.metadata.space_id === review.space_id && s.metadata.member_id === review.member_profile_id)
    && ['active','trialing','canceled'].includes(subs[0].status) && subs[1].status === 'canceled'
}

export async function recheckMembershipReview(key: string) {
  const row = (await pendingMembershipReviews())?.find(r => r.dedupe_key === key)
  if (!row) return
  const { stripe } = await import('./stripe')
  if (!stripe || !await verifiedClosure(row, id => stripe.subscriptions.retrieve(id))) return
  const { error } = await reviewDb().from('membership_billing_reviews')
    .update({ resolved_at: new Date().toISOString() }).eq('dedupe_key', key).is('resolved_at', null)
  if (error) throw Error('Could not save the review. Please retry.')
}
