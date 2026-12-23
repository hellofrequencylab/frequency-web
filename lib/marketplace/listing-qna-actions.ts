'use server'

// Server actions for the marketplace listing Q&A feed (listing_comments). Forked down from the events
// social-actions to a lean v1: post a comment, delete a comment. The admin client bypasses RLS, so
// every action re-checks authorization here server-side (same posture as the events feed). The table
// is new, so it is reached through an untyped handle (repo convention).

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId, isPlatformStaff } from '@/lib/auth'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { isBlockedBetween } from '@/lib/blocking'
import { routeLadder } from '@/lib/notifications/ladder-route'
import { log } from '@/lib/log'
import { LISTING_GONE, openConnectListing, type ConnectListing } from './listing-access'
import type { ListingCommentTargetKind } from '@/lib/listings-shared/detail-view'

const MAX_BODY = 2000
const TARGET_KINDS: ListingCommentTargetKind[] = ['market_listing', 'listing', 'product', 'recording']

// The listing table + owner column each single-table target_kind resolves to (for the delete authz gate).
// 'recording' is resolved separately below (two hops: recordings.space_id -> spaces.owner_profile_id).
const OWNER_LOOKUP: Record<Exclude<ListingCommentTargetKind, 'recording'>, { table: string; ownerCol: string }> = {
  market_listing: { table: 'market_listings', ownerCol: 'author_id' },
  listing: { table: 'listings', ownerCol: 'owner_profile_id' },
  product: { table: 'commerce_products', ownerCol: 'owner_profile_id' },
}

function db(): SupabaseClient {
  return createAdminClient()
}

/** True when this profile owns the listing the comment hangs off (so they can moderate its thread). For a
 *  Recording (Airwaves P2), ownership is the owning Space's owner: recordings.space_id -> spaces.owner_profile_id. */
async function isListingOwner(
  admin: SupabaseClient,
  targetKind: ListingCommentTargetKind,
  targetId: string,
  profileId: string,
): Promise<boolean> {
  if (targetKind === 'recording') {
    const { data: rec } = await admin.from('recordings').select('space_id').eq('id', targetId).maybeSingle()
    const spaceId = (rec as { space_id: string | null } | null)?.space_id
    if (!spaceId) return false
    const { data: sp } = await admin.from('spaces').select('owner_profile_id').eq('id', spaceId).maybeSingle()
    return (sp as { owner_profile_id: string | null } | null)?.owner_profile_id === profileId
  }
  const { table, ownerCol } = OWNER_LOOKUP[targetKind]
  const { data } = await admin.from(table).select(ownerCol).eq('id', targetId).maybeSingle()
  return !!data && (data as unknown as Record<string, unknown>)[ownerCol] === profileId
}

type ThreadListing = Pick<ConnectListing, 'ownerId' | 'title' | 'path'> & {
  referenceType: 'housing_listing' | 'classified_listing' | 'product_listing'
}

/** The Market product a question hangs off, answered for by its maker or by its Space's owner. Null when
 *  it cannot be read: the question is already saved, so a failed read only costs the notice. */
async function productThread(admin: SupabaseClient, id: string): Promise<ThreadListing | null> {
  const { data } = await admin.from('commerce_products').select('title, owner_profile_id, owner_space_id').eq('id', id).maybeSingle()
  const row = data as { title: string | null; owner_profile_id: string | null; owner_space_id: string | null } | null
  if (!row) return null
  let ownerId = row.owner_profile_id
  if (!ownerId && row.owner_space_id) {
    const { data: space } = await admin.from('spaces').select('owner_profile_id').eq('id', row.owner_space_id).maybeSingle()
    ownerId = (space as { owner_profile_id: string | null } | null)?.owner_profile_id ?? null
  }
  return { ownerId, title: row.title ?? 'your listing', path: `/market/${id}`, referenceType: 'product_listing' }
}

/** Tell the people a new line is for: a question rings the lister, the lister's answer rings everyone
 *  who asked. Best-effort: the line is already saved, so a failed notice is logged and never shown. */
async function notifyListingThread(
  admin: SupabaseClient,
  input: { targetKind: 'market_listing' | 'listing' | 'product'; targetId: string; listing: ThreadListing; authorId: string; body: string },
): Promise<void> {
  const { listing, authorId } = input
  try {
    let recipients: string[] = []
    if (listing.ownerId && listing.ownerId !== authorId) recipients = [listing.ownerId]
    else if (listing.ownerId === authorId) {
      const { data } = await admin
        .from('listing_comments')
        .select('profile_id')
        .eq('target_kind', input.targetKind)
        .eq('target_id', input.targetId)
        .neq('profile_id', authorId)
        .limit(50)
      recipients = [...new Set(((data ?? []) as { profile_id: string }[]).map((r) => r.profile_id))]
    }
    if (recipients.length === 0) return
    const { data: author } = await admin.from('profiles').select('display_name').eq('id', authorId).maybeSingle()
    const name = (author as { display_name: string | null } | null)?.display_name?.trim() || 'A member'
    const text = input.body.length > 140 ? `${input.body.slice(0, 139).trimEnd()}…` : input.body
    for (const profileId of recipients) {
      await routeLadder('item.comment', { profileId }, {
        actorId: authorId,
        title: `${name} wrote about ${listing.title}`,
        about: listing.title,
        body: text,
        url: listing.path,
        tag: `listing:${input.targetId}`,
        referenceType: listing.referenceType,
        referenceId: input.targetId,
      })
    }
  } catch (err) {
    log.warn('marketplace.listing_thread_notice_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/** Post a Q&A comment (text + optional already-uploaded image URL) on a listing. `revalidate` is the
 *  detail-page path the caller wants refreshed (each vertical lives at a different route). */
export async function postListingComment(
  targetKind: ListingCommentTargetKind,
  targetId: string,
  revalidate: string,
  body: string,
  imageUrl: string | null,
): Promise<ActionResult<void>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to ask a question.')
  if (!TARGET_KINDS.includes(targetKind)) return fail('That listing type is not supported.')

  // A photo is an optional attachment to a written question; body is required (the DB CHECK enforces
  // a non-empty body), so an image alone is not a comment.
  const trimmed = (body ?? '').trim().slice(0, MAX_BODY)
  const image = imageUrl?.trim() || null
  if (!trimmed) return fail('Write a question or note first.')

  const admin = db()
  // A classified or a home takes questions only while it is live and its area is open to this member,
  // and never across a block. Products and recordings keep their own rules.
  let listing: ConnectListing | null = null
  if (targetKind === 'market_listing' || targetKind === 'listing') {
    try {
      listing = await openConnectListing(admin, targetKind, targetId)
    } catch (err) {
      console.error('[postListingComment]', err instanceof Error ? err.message : err)
      return fail('Could not post your comment. Please try again.')
    }
    if (!listing) return fail(LISTING_GONE)
    if (listing.ownerId && listing.ownerId !== profileId && (await isBlockedBetween(profileId, listing.ownerId))) {
      return fail('You cannot write to this lister.')
    }
  }

  const { error } = await admin.from('listing_comments').insert({
    target_kind: targetKind,
    target_id: targetId,
    profile_id: profileId,
    body: trimmed,
    image_url: image,
  })
  if (error) {
    console.error('[postListingComment]', error.message)
    return fail('Could not post your comment. Please try again.')
  }

  if (listing) {
    await notifyListingThread(admin, {
      targetKind: targetKind as 'market_listing' | 'listing',
      targetId,
      listing: { ...listing, referenceType: listing.area === 'housing' ? 'housing_listing' : 'classified_listing' },
      authorId: profileId,
      body: trimmed,
    })
  } else if (targetKind === 'product') {
    const product = await productThread(admin, targetId).catch(() => null)
    // A blocked member's question never rings the seller.
    if (product && !(product.ownerId && product.ownerId !== profileId && (await isBlockedBetween(profileId, product.ownerId)))) {
      await notifyListingThread(admin, { targetKind: 'product', targetId, listing: product, authorId: profileId, body: trimmed })
    }
  }
  if (revalidate) revalidatePath(revalidate)
  return ok()
}

/** Delete a comment. The author, the listing owner, or platform staff may remove it. */
export async function deleteListingComment(
  commentId: string,
  revalidate: string,
): Promise<{ ok: true } | { error: string }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Sign in to remove this.' }

  const admin = db()
  const { data: row, error: readError } = await admin
    .from('listing_comments')
    .select('id, target_kind, target_id, profile_id')
    .eq('id', commentId)
    .maybeSingle()
  if (readError) return { error: 'That did not come off. Try again.' }
  // Already gone is what was asked for.
  if (!row) return { ok: true }

  const comment = row as { target_kind: ListingCommentTargetKind; target_id: string; profile_id: string }
  const canDelete =
    comment.profile_id === profileId ||
    (await isPlatformStaff()) ||
    (await isListingOwner(admin, comment.target_kind, comment.target_id, profileId))
  if (!canDelete) return { error: 'You can only remove your own comments.' }

  const { error } = await admin.from('listing_comments').delete().eq('id', commentId)
  if (error) return { error: 'That did not come off. Try again.' }
  if (revalidate) revalidatePath(revalidate)
  return { ok: true }
}
