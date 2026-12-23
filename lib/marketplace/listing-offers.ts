'use server'

// Contact + Offer for the marketplace listing detail page. The Contact dialog opens (or reuses) a 1:1
// DM to the seller and drops the buyer's message in; when the buyer names a price it ALSO records a row
// in listing_offers (the right-rail "Highest offer" reads the MAX of open offers). No payment happens
// in-app — this is message + optional offer only.
//
// Same posture as ./listing-qna-actions.ts: the service-role admin client bypasses RLS, so every write
// re-checks authorization here (viewer signed in, and a buyer cannot contact/offer on their own listing).
// The listing_offers table is new, so it is reached through the untyped admin handle (repo convention).
//
// Voice (CONTENT-VOICE §10): plain, no narrated feelings, no em/en dashes. Money is USD only.

import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatPriceCents } from '@/lib/commerce/types'
import { getMyProfileId } from '@/lib/auth'
import { findOrCreateDirectConversation } from '@/lib/messages/direct-conversation'
import { notifyDirectMessage } from '@/lib/messages/dm-notify'
import { isBlockedBetween } from '@/lib/blocking'
import { LISTING_GONE, openConnectListing } from './listing-access'

export type OfferTargetKind = 'market_listing' | 'listing' | 'product'

const TARGET_KINDS: OfferTargetKind[] = ['market_listing', 'listing', 'product']
const MAX_MESSAGE = 4000

// The listing table + owner column each target_kind resolves to (to find the SELLER + the self-listing guard).
const SELLER_LOOKUP: Record<OfferTargetKind, { table: string; ownerCol: string }> = {
  market_listing: { table: 'market_listings', ownerCol: 'author_id' },
  listing: { table: 'listings', ownerCol: 'owner_profile_id' },
  product: { table: 'commerce_products', ownerCol: 'owner_profile_id' },
}

// listing_offers is new, so it is reached through an UNTYPED admin handle until lib/database.types.ts is
// regenerated (repo convention — same as ./listing-comments.ts). The service-role client bypasses RLS.
function db(): SupabaseClient {
  return createAdminClient()
}

// Cents to a plain USD label, e.g. 29900 -> "$299", 29950 -> "$299.50". Whole dollars drop the cents.
// The offer line in the thread reads through the ONE house formatter (lib/commerce/types.ts
// formatPriceCents, imported above); a private copy of it used to sit here, and it can no longer
// drift from the dialog that showed the buyer the same number.

/** Resolve the seller's profile id for a target row, or null if the row / column is missing. */
async function resolveSellerId(
  admin: SupabaseClient,
  targetKind: OfferTargetKind,
  targetId: string,
): Promise<string | null> {
  const { table, ownerCol } = SELLER_LOOKUP[targetKind]
  // A Space Shop product carries no owner_profile_id: the Space owns it, so the message goes to the
  // Space's owner (LIVE-3305). Without this, every "Message to buy" Space listing was a dead end.
  const cols = targetKind === 'product' ? `${ownerCol}, owner_space_id` : ownerCol
  const { data } = await admin.from(table).select(cols).eq('id', targetId).maybeSingle()
  if (!data) return null
  const row = data as unknown as Record<string, unknown>
  const seller = row[ownerCol]
  if (typeof seller === 'string') return seller
  if (targetKind === 'product' && typeof row.owner_space_id === 'string') {
    const { data: space } = await admin.from('spaces').select('owner_profile_id').eq('id', row.owner_space_id).maybeSingle()
    const owner = (space as { owner_profile_id?: unknown } | null)?.owner_profile_id
    return typeof owner === 'string' ? owner : null
  }
  return null
}

/** A stable row id for one attempt at one listing by one member. Sending the same attempt again (a
 *  second tap, a retry after a lost reply, a retry after the offer half failed) lands on the same
 *  primary key, so the database itself refuses the copy. */
function attemptRowId(part: 'message' | 'offer', viewerId: string, targetKind: string, targetId: string, attemptId: string): string {
  const h = createHash('sha256').update([part, viewerId, targetKind, targetId, attemptId].join('|')).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const DUPLICATE_KEY = '23505'

/**
 * Contact the seller from a listing detail page: open/reuse a 1:1 DM, post the buyer's message, and
 * (when `offerCents > 0`) record an offer. Returns the conversation id so the client can link to it.
 * Fail-safe: any throw is caught and reported as a { error } the dialog surfaces.
 */
export async function submitListingContact(input: {
  targetKind: OfferTargetKind
  targetId: string
  message: string
  offerCents?: number | null
  revalidate: string
  /** One id per draft, kept by the dialog across retries, so a retry never sends the message twice. */
  attemptId?: string
}): Promise<{ ok: true; conversationId: string } | { error: string }> {
  try {
    if (!TARGET_KINDS.includes(input.targetKind)) return { error: 'That listing type is not supported.' }

    const viewerId = await getMyProfileId()
    if (!viewerId) return { error: 'Sign in to contact the seller.' }

    const message = (input.message ?? '').trim().slice(0, MAX_MESSAGE)
    if (!message) return { error: 'Write a message first.' }

    // A named price is optional; when present it must be a positive whole-cent amount (DB CHECK amount_cents > 0).
    const offerCents =
      input.offerCents != null && Number.isFinite(input.offerCents) && input.offerCents > 0
        ? Math.round(input.offerCents)
        : null

    const admin = db()
    const attemptId = (input.attemptId ?? '').trim().slice(0, 100) || null

    // Classifieds and Housing answer only for a live listing in an area this member can open. A product
    // belongs to the Marketplace, whose own sale rules apply.
    if (input.targetKind !== 'product' && !(await openConnectListing(admin, input.targetKind, input.targetId))) {
      return { error: LISTING_GONE }
    }
    const sellerId = await resolveSellerId(admin, input.targetKind, input.targetId)
    if (!sellerId) return { error: LISTING_GONE }
    if (sellerId === viewerId) return { error: 'This is your own listing.' }

    // Block gate (EMAIL-056, parity with sendMessage, the service enquiry and message the host):
    // findOrCreateDirectConversation leaves this policy to its caller, and this caller skipped it, so
    // a member the seller blocked could still reach them through Contact the seller.
    if (await isBlockedBetween(viewerId, sellerId)) return { error: 'You cannot message this seller.' }

    // Open or reuse the buyer↔seller 1:1 thread. The marketplace enquiry does NOT gate on friendship,
    // so it uses findOrCreateDirectConversation (not startConversation).
    let conversationId = await findOrCreateDirectConversation(admin, viewerId, sellerId)

    // Body = the buyer's message, with the named price prepended as a plain line when they made an offer.
    const body = offerCents ? `Offer: ${formatPriceCents(offerCents)}.\n\n${message}` : message

    // Match the messages-insert shape used by sendMessage (app/(main)/messages/actions.ts): conversation_id,
    // sender_id, body.
    const messageId = attemptId ? attemptRowId('message', viewerId, input.targetKind, input.targetId, attemptId) : null
    const { error: msgError } = await admin.from('messages').insert({
      ...(messageId ? { id: messageId } : {}),
      conversation_id: conversationId,
      sender_id: viewerId,
      body,
    })
    const alreadySent = !!messageId && msgError?.code === DUPLICATE_KEY
    if (msgError && !alreadySent) return { error: 'Could not send your message. Please try again.' }
    if (alreadySent) {
      // Two taps at once may each have opened a thread: answer with the one that holds the message.
      const { data: sent } = await admin.from('messages').select('conversation_id').eq('id', messageId).maybeSingle()
      conversationId = (sent as { conversation_id: string } | null)?.conversation_id ?? conversationId
    } else {
      await notifyDirectMessage(admin, { conversationId, senderId: viewerId, recipientId: sellerId, messageId, body })
    }

    // Mark the sender read up to now, mirroring sendMessage (keeps their own outgoing note from unreading them).
    await admin
      .from('conversation_participants')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('profile_id', viewerId)

    if (offerCents) {
      const { error: offerError } = await admin.from('listing_offers').insert({
        ...(attemptId ? { id: attemptRowId('offer', viewerId, input.targetKind, input.targetId, attemptId) } : {}),
        target_kind: input.targetKind,
        target_id: input.targetId,
        profile_id: viewerId,
        amount_cents: offerCents,
        message,
      })
      if (offerError && !(attemptId && offerError.code === DUPLICATE_KEY)) {
        // The message already landed; report the offer failure but do not lose the conversation.
        console.error('[submitListingContact] offer insert', offerError.message)
        return { error: 'Your message was sent, but the offer did not save. Send it again to add the offer. Your message will not be sent twice.' }
      }
    }

    if (input.revalidate) revalidatePath(input.revalidate)
    revalidatePath(`/messages/${conversationId}`)
    return { ok: true, conversationId }
  } catch (err) {
    console.error('[submitListingContact]', err instanceof Error ? err.message : err)
    return { error: 'Something went wrong. Please try again.' }
  }
}

/**
 * Highest OPEN offer (max amount_cents) on a target, or null if there are none. Plain server READ through
 * the admin client — NOT a form action — so the page/view-model can compute the right-rail number
 * server-side without leaking any per-buyer row. Fail-safe to null (a pre-migration table reads as empty).
 */
export async function getHighestOfferCents(
  targetKind: OfferTargetKind,
  targetId: string,
): Promise<number | null> {
  const { data, error } = await db()
    .from('listing_offers')
    .select('amount_cents')
    .eq('target_kind', targetKind)
    .eq('target_id', targetId)
    .eq('status', 'open')
    .order('amount_cents', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  const cents = (data as { amount_cents: number | null }).amount_cents
  return typeof cents === 'number' && cents > 0 ? cents : null
}
