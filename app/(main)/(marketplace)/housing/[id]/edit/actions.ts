'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { listingOwnerId, listSavedListingIds, saveListing, unsaveListing, updateListing } from '@/lib/listings'
import { tellSeekersAboutRoom } from '@/lib/listings/room-alerts'
import {
  toAccessibilityTags,
  toAddressPrecision,
  toAmenities,
  toLaundry,
  toParking,
  toPropertyType,
  upsertHousingDetail,
} from '@/lib/listings/housing'
import { approxCoordsForArea } from '@/lib/marketplace/area-geocode'
import type { HousingFormState } from '@/lib/listings/form-state'
import { housingNumberError } from '@/lib/listings/housing-limits'
import { ROOMMATE_LISTING_TYPES } from '@/lib/listings/types'
import type { HousingType, RoomType } from '@/lib/listings/types'

// Housing EDIT + favorites actions. The create/status/delete actions live in
// app/(main)/marketplace/actions.ts; this file adds the missing update half (audit
// Tier A #4) plus the tiny save/unsave pair the heart toggle calls (#7). Auth via
// getMyProfileId(); the update is owner-checked twice — here (listingOwnerId) and
// row-level inside updateListing's WHERE.

const HOUSING_TYPES: readonly HousingType[] = [
  'rental',
  'roommate',
  'sublet',
  'roommate_wanted',
  'housing_wanted',
]
const ROOM_TYPES: readonly RoomType[] = ['private_room', 'shared_room', 'entire_place']

function posNum(v: FormDataEntryValue | null): number | null {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** A checkbox toggle: present in the form (checked) → true, else false. */
function checkbox(formData: FormData, key: string): boolean {
  return formData.get(key) !== null
}

/** Parse the client gallery's hidden JSON field into a clean string[] of paths. */
function parseImages(v: FormDataEntryValue | null): string[] {
  if (typeof v !== 'string' || !v) return []
  try {
    const parsed: unknown = JSON.parse(v)
    // updateListing caps at 6; mirror it so the count the member sees is what persists.
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : []
  } catch {
    return []
  }
}

/** Update a housing listing (base row + housing extension). Validation mirrors
 *  createHousingListingAction field for field, so create and edit can never drift. */
export async function updateHousingListingAction(listingId: string, _prev: HousingFormState, formData: FormData): Promise<HousingFormState> {
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=/housing/${listingId}/edit`)
  if ((await listingOwnerId(listingId)) !== profileId) return { error: 'Only the person who listed this can change it.' }

  const title = String(formData.get('title') ?? '').trim()
  if (!title) return { error: 'Give your listing a title.' }

  const listingType = String(formData.get('listing_type') ?? 'rental') as HousingType
  if (!HOUSING_TYPES.includes(listingType)) return { error: 'Choose what kind of listing this is.' }
  const tooBig = housingNumberError(formData)
  if (tooBig) return { error: tooBig }

  const roomTypeRaw = String(formData.get('room_type') ?? '')
  const roomType = (ROOM_TYPES as readonly string[]).includes(roomTypeRaw) ? (roomTypeRaw as RoomType) : null

  const rentDollars = posNum(formData.get('rent'))
  const depositDollars = posNum(formData.get('deposit'))
  const bathroomsRaw = Number(formData.get('bathrooms'))
  const bathrooms = Number.isFinite(bathroomsRaw) && bathroomsRaw > 0 ? bathroomsRaw : null
  // lease_months allows 0 (month-to-month), so accept >= 0, empty → null.
  const leaseRaw = formData.get('lease_months')
  const leaseNum = Number(leaseRaw)
  const leaseMonths = leaseRaw !== null && leaseRaw !== '' && Number.isFinite(leaseNum) && leaseNum >= 0 ? Math.round(leaseNum) : null

  // City is required on edit for the same reason it is required on create (ADR-1262): the
  // manifest declares it, the board places listings by it, and this action's contract is that it
  // mirrors createHousingListingAction field for field. A save that would blank it is refused.
  const city = String(formData.get('city') ?? '').trim() || null
  if (!city) return { error: 'Add the city or town.' }
  const neighborhood = (formData.get('neighborhood') as string) || null

  // Re-geocode on edit exactly as create does (ADR-863): without this, changing the city left
  // the OLD coordinates, so geo_fit and proximity reads scored against the wrong place forever.
  // Best-effort; a miss leaves coordinates untouched rather than blocking the save.
  let coords: { latitude: number; longitude: number } | null = null
  try {
    const c = await approxCoordsForArea([neighborhood, city].filter(Boolean).join(', '))
    if (c) coords = { latitude: c.lat, longitude: c.lng }
  } catch {
    coords = null
  }

  const updated = await updateListing(listingId, profileId, {
    title,
    description: (formData.get('description') as string) || null,
    city,
    neighborhood,
    priceNote: rentDollars ? `$${rentDollars}/mo` : null,
    images: parseImages(formData.get('images')),
    ...(coords ?? {}),
  })
  if (!updated) return { error: 'That did not save. Try again in a moment.' }

  const detailsSaved = await upsertHousingDetail(listingId, {
    listingType,
    rentCents: rentDollars ? Math.round(rentDollars * 100) : null,
    depositCents: depositDollars ? Math.round(depositDollars * 100) : null,
    bedrooms: posNum(formData.get('bedrooms')),
    bathrooms,
    roomType,
    leaseMonths,
    availableFrom: (formData.get('available_from') as string) || null,
    furnished: checkbox(formData, 'furnished'),
    utilitiesIncluded: checkbox(formData, 'utilities_included'),
    petsOk: checkbox(formData, 'pets_ok'),
    householdSize: posNum(formData.get('household_size')),
    propertyType: toPropertyType(formData.get('property_type')),
    sqft: posNum(formData.get('sqft')),
    amenities: toAmenities(formData.getAll('amenities').map(String)),
    smokingOk: checkbox(formData, 'smoking_ok'),
    cannabisOk: checkbox(formData, 'cannabis_ok'),
    // Tier B (ADR-867). Enums re-whitelisted server-side; money arrives in dollars.
    // address_line is kept only under 'exact' precision (upsertHousingDetail enforces
    // it again, so a coarser choice never stores a stale street address).
    parking: toParking(formData.get('parking')),
    laundry: toLaundry(formData.get('laundry')),
    bathroomsShared: checkbox(formData, 'bathrooms_shared'),
    moveInCostsCents: (() => {
      const dollars = posNum(formData.get('move_in_costs'))
      return dollars ? Math.round(dollars * 100) : null
    })(),
    minStayMonths: posNum(formData.get('min_stay_months')),
    maxOccupants: posNum(formData.get('max_occupants')),
    accessibility: toAccessibilityTags(formData.getAll('accessibility').map(String)),
    addressPrecision: toAddressPrecision(formData.get('address_precision')),
    addressLine: (formData.get('address_line') as string) || null,
  }).then(() => true, () => false)

  if (detailsSaved && ROOMMATE_LISTING_TYPES.includes(listingType)) await tellSeekersAboutRoom(profileId, { id: listingId, city })
  revalidatePath('/housing')
  revalidatePath(`/housing/${listingId}`)
  // The base listing exists already. Retrying must edit that same ID, never repost it.
  if (!detailsSaved) redirect(`/housing/${listingId}/edit?save=partial`)
  redirect(`/housing/${listingId}`)
}

// ── Favorites (the heart toggle) ─────────────────────────────────────────────
// Signed-out callers are handled in the button (it links to /sign-in), so these
// quietly no-op without a profile rather than throwing at a race.

export async function saveListingAction(listingId: string): Promise<void> {
  const profileId = await getMyProfileId()
  if (!profileId) return
  await saveListing(profileId, listingId)
  revalidatePath('/housing')
}

export async function unsaveListingAction(listingId: string): Promise<void> {
  const profileId = await getMyProfileId()
  if (!profileId) return
  await unsaveListing(profileId, listingId)
  revalidatePath('/housing')
}

/** Has the caller saved this home? The public listing page is cached for everyone, so its heart asks. */
export async function isListingSavedAction(listingId: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  return !!profileId && (await listSavedListingIds(profileId, [listingId])).has(listingId)
}
