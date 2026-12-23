'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { recheckMembershipReview } from '@/lib/billing/membership-billing-review'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'

// The review key is the row's dedupe_key: a JSON list of the Space, the member and the two
// subscription ids. It is only ever matched against the pending rows, never run or stored.
const schema = z.object({ review: z.string().min(1).max(1000) })

/** Recheck one duplicate-membership case from /admin/payments. Janitors only. It reads the billing
 *  provider and updates the review row; it never refunds or cancels anything. */
export async function recheckMembershipReviewAction(form: FormData): Promise<void> {
  await requireAdmin('janitor')
  const raw = form.get('review')
  let input: z.infer<typeof schema>
  try {
    input = parseInput(schema, { review: typeof raw === 'string' ? raw : '' })
  } catch {
    // A missing or oversized key matches no pending case, so there is nothing to recheck.
    return
  }
  await recheckMembershipReview(input.review)
  revalidatePath('/admin/payments')
}
