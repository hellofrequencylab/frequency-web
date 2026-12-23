'use server'

import { revalidatePath } from 'next/cache'
import { getMyProfileId, isPlatformStaff } from '@/lib/auth'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { draftListingCopy, type ListingCopy } from '@/lib/ai/listing-copy'
import { safeWritingQuestions } from '@/lib/ai/writing-coach'
import { approxCoordsForArea } from '@/lib/marketplace/area-geocode'
import { areaOpenToCaller } from '@/lib/marketplace/listing-access'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import {
  createListing, updateListing, setListingStatus, deleteListing, listingAuthorId, getListing,
  setClassifiedSaved, listSavedClassifiedIds,
  type ListingInput, type ListingPatch, type ListingStatus,
} from '@/lib/marketplace'

// Local Marketplace actions (ADR-148). Building/managing a listing is free for any
// member (own listings only); there is no payment — "contact" hands off to DMs.

async function assertOwner(id: string): Promise<string | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  const author = await listingAuthorId(id)
  return author && author === profileId ? profileId : null
}

// Delete is the one action platform staff (admin/janitor) may take on ANOTHER member's
// listing — moderation. Every other action stays owner-only.
async function assertOwnerOrStaff(id: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  if (!profileId) return false
  if ((await listingAuthorId(id)) === profileId) return true
  return await isPlatformStaff()
}

/** The approximate point for a neighborhood and city, so a post shows up under Near me. Never blocks a save. */
async function areaPoint(neighborhood?: string | null, city?: string | null) {
  const area = [neighborhood, city].map((s) => s?.trim()).filter(Boolean).join(', ')
  const at = area ? await approxCoordsForArea(area).catch(() => null) : null
  return at ? { latitude: at.lat, longitude: at.lng } : null
}

export async function createListingAction(input: ListingInput): Promise<ActionResult<{ id: string }>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to post a listing.')
  if (!input.title?.trim()) return fail('Give your listing a title.')
  // The page is walled while an operator holds the board back; the action it posts to is too.
  if (!(await areaOpenToCaller('market'))) return fail('Classifieds is not open yet.')
  const placed = input.latitude != null ? input : { ...input, ...(await areaPoint(input.neighborhood, input.city)) }
  // THE GOVERNED WRITE (ADR-988, ADR-1249): the member wrote the listing and tapped Post, so one
  // call proposes, claims and commits through the same writer, and the audit row is written. The
  // board's gate is scoped (signed in is the whole of it), which the layer records and leaves here.
  const governed = await proposeAndConfirmCreate({
    entity: 'listing',
    draft: {
      title: input.title.trim(),
      description: input.description ?? '',
      kind: input.kind ?? '',
      category: input.category ?? '',
      priceNote: input.priceNote ?? '',
      neighborhood: input.neighborhood ?? '',
      city: input.city ?? '',
      circleId: input.circleId ?? '',
    },
    rationale: 'Classifieds spark: the member wrote the listing and tapped Post.',
    commit: async () => {
      const listing = await createListing(profileId, placed)
      if (!listing) throw new Error('Could not post the listing. Try again.')
      return listing
    },
  })
  if ('error' in governed) return fail(governed.error)
  revalidatePath('/classifieds')
  return ok({ id: governed.data.id })
}

/** How each listing kind is described to Vera. Plain, and never "for sale": the board takes no
 *  payment, so the copy must not imply a checkout (docs/NAMING.md, Classifieds is connect-only). */
const KIND_FRAMING: Record<string, string> = {
  offer: 'something a neighbour is offering to another neighbour on a community board (no checkout, they arrange it between themselves)',
  free: 'something a neighbour is giving away for free on a community board',
  lend: 'something a neighbour is lending out on a community board, to be borrowed and returned',
  request: 'a neighbour asking whether anyone nearby has a thing they need, on a community board',
}

/**
 * Draft the headline + details for a Classifieds listing with Vera (the Spark's first door, ADR-986).
 * Posting is free for any signed-in member, so the gate here is exactly that: signed in.
 *
 * NEVER throws and never blocks: draftListingCopy falls back to a deterministic draft when Vera is off
 * or over budget, and a signed-out caller gets empty copy (the Spark then leaves its fields alone).
 */
export async function draftBoardListingCopyAction(input: {
  kind?: string | null
  seed?: string | null
}): Promise<ListingCopy> {
  const profileId = await getMyProfileId()
  if (!profileId) return { title: '', description: '' }
  const advice = await draftListingCopy({
    // A Classifieds listing is not a commerce row at all. `kind` only picks the default framing, which
    // `framing` overrides with the truth for this board.
    kind: 'physical',
    framing: KIND_FRAMING[String(input.kind ?? 'offer')] ?? KIND_FRAMING.offer,
    seed: input.seed ?? null,
    profileId,
  })
  return { title: '', description: '', questions: safeWritingQuestions(advice) }
}

export async function updateListingAction(id: string, patch: ListingPatch): Promise<ActionResult> {
  if (!(await assertOwner(id))) return fail('Not allowed.')
  try {
    // A new city or neighborhood moves the point with it, or Near me keeps sorting by the old place.
    let next = patch
    if ((patch.city !== undefined || patch.neighborhood !== undefined) && patch.latitude === undefined) {
      const now = await getListing(id)
      next = {
        ...patch,
        ...(await areaPoint(
          patch.neighborhood !== undefined ? patch.neighborhood : now?.neighborhood,
          patch.city !== undefined ? patch.city : now?.city,
        )),
      }
    }
    await updateListing(id, next)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not update the listing.')
  }
  revalidatePath('/classifieds')
  revalidatePath(`/classifieds/${id}`)
  return ok()
}

export async function setListingStatusAction(id: string, status: ListingStatus): Promise<ActionResult> {
  if (!(await assertOwner(id))) return fail('Not allowed.')
  try {
    await setListingStatus(id, status)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not update the listing status.')
  }
  revalidatePath('/classifieds')
  revalidatePath(`/classifieds/${id}`)
  return ok()
}

export async function deleteListingAction(id: string): Promise<ActionResult> {
  if (!(await assertOwnerOrStaff(id))) return fail('Not allowed.')
  try {
    await deleteListing(id)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not delete the listing.')
  }
  revalidatePath('/classifieds')
  revalidatePath(`/classifieds/${id}`)
  return ok()
}

/** Save or unsave a listing for the caller. Throws on a failed write so the button flips back. */
export async function setClassifiedSavedAction(id: string, saved: boolean): Promise<void> {
  const profileId = await getMyProfileId()
  if (!profileId) return
  await setClassifiedSaved(profileId, id, saved)
  revalidatePath('/classifieds')
}

/** Has the caller saved this listing? The public page is cached for everyone, so its button asks. */
export async function isClassifiedSavedAction(id: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  return !!profileId && (await listSavedClassifiedIds(profileId, [id])).has(id)
}
