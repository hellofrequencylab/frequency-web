'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { type ActionResult, fail, ok } from '@/lib/action-result'
import { createClient } from '@/lib/supabase/server'
import { areaOpenToCaller } from '@/lib/marketplace/listing-access'
import { marketplaceVisibility } from '@/lib/marketplace/visibility'
import type { HousingFormState } from '@/lib/listings/form-state'
import { HOUSING_LIMITS, housingNumberError } from '@/lib/listings/housing-limits'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import { createListing, setListingStatus, deleteListing, listingOwnerId } from '@/lib/listings'
import {
  sanitizeSeekerPreferences,
  toAccessibilityTags,
  toAddressPrecision,
  toAmenities,
  toLaundry,
  toParking,
  toPropertyType,
  upsertHousingDetail,
  upsertSeekerProfile,
} from '@/lib/listings/housing'
import { alertHousingMatchesFor } from '@/lib/listings/housing-match-alerts'
import { tellSeekersAboutRoom } from '@/lib/listings/room-alerts'
import { ROOMMATE_LISTING_TYPES } from '@/lib/listings/types'
import type { HousingType, ListingStatus, RoomType } from '@/lib/listings/types'
import { approxCoordsForArea } from '@/lib/marketplace/area-geocode'

// Housing actions (connect-only, ADR-39Y/148). General goods live on /market
// (lib/marketplace.ts); these write the shared `listings` base + the housing
// extension. Auth via getMyProfileId(); writes go through lib/listings (admin
// client behind app-code authz: only the owner edits their own listing).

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
    // createListing caps at 6; mirror it so the count the member sees is what persists.
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : []
  } catch {
    return []
  }
}

export async function createHousingListingAction(_prev: HousingFormState, formData: FormData): Promise<HousingFormState> {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/housing/new')
  // The page is walled while an operator holds Housing back; the action it posts to is too.
  if (!(await areaOpenToCaller('housing'))) redirect('/feed')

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

  // CITY IS REQUIRED (ADR-1262). The Housing manifest has declared `city` required since it was
  // written (lib/studio/entities/housing.ts) — it is one of the eight questions the Spark asks,
  // and without it the area geocode below has nothing to place — while this form left it optional.
  // That one disagreement is the whole reason this road sat in UNROUTED. The form asks for it now;
  // this is the server half of the same rule, ahead of the layer, so a hand-posted body cannot
  // walk past the input's `required`.
  const city = String(formData.get('city') ?? '').trim() || null
  if (!city) return { error: 'Add the city or town.' }
  const neighborhood = (formData.get('neighborhood') as string) || null

  // Best-effort area geocode (ADR-861): the housing form captures no coordinates, so
  // without this every listing's geocell stays NULL and the match blend's geo term is
  // permanently "unknown". Coarse neighborhood/city level only (never an address),
  // memoized per area, and NEVER blocks the create — a miss just means no geo signal.
  let latitude: number | null = null
  let longitude: number | null = null
  const area = [neighborhood, city].filter(Boolean).join(', ')
  if (area) {
    const coords = await approxCoordsForArea(area).catch(() => null)
    if (coords) {
      latitude = coords.lat
      longitude = coords.lng
    }
  }

  const description = (formData.get('description') as string) || null
  const images = parseImages(formData.get('images'))
  const availableFrom = (formData.get('available_from') as string) || null

  // THE GOVERNED WRITE (ADR-988, ADR-1249, ADR-1262). The member filled the listing in and tapped
  // Post, so one call proposes, claims and commits through the same writer, and the audit row the
  // autonomy ladder is read from gets written. Housing's gate is `scoped` (CREATE_GATES in
  // lib/ai/vera/create-tools.ts): signed in with a profile is the whole of it, and that check is
  // the redirect at the top of this action, so the layer records the gate rather than becoming a
  // second one. The draft is keyed by the manifest's own field paths; the writer, its input and
  // the housing extension row below are unchanged.
  const governed = await proposeAndConfirmCreate({
    entity: 'housing',
    draft: {
      title,
      listingType,
      roomType: roomType ?? '',
      rentDollars: rentDollars ?? '',
      availableFrom: availableFrom ?? '',
      images,
      description: description ?? '',
      city,
      neighborhood: neighborhood ?? '',
    },
    rationale: 'Housing form: the member filled the listing in and tapped Post.',
    commit: async () => {
      const created = await createListing(profileId, {
        vertical: 'housing',
        title,
        description,
        city,
        neighborhood,
        latitude,
        longitude,
        priceNote: rentDollars ? `$${rentDollars}/mo` : null,
        images,
      })
      if (!created) throw new Error('Could not post the listing. Try again.')
      return created
    },
  })
  if ('error' in governed) return { error: governed.error }
  const listing = governed.data

  const detailsSaved = await upsertHousingDetail(listing.id, {
    listingType,
    rentCents: rentDollars ? Math.round(rentDollars * 100) : null,
    depositCents: depositDollars ? Math.round(depositDollars * 100) : null,
    bedrooms: posNum(formData.get('bedrooms')),
    bathrooms,
    roomType,
    leaseMonths,
    availableFrom,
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

  if (detailsSaved && ROOMMATE_LISTING_TYPES.includes(listingType)) await tellSeekersAboutRoom(profileId, { id: listing.id, city })
  revalidatePath('/housing')
  // The base listing exists already. Retrying must edit that same ID, never repost it.
  if (!detailsSaved) redirect(`/housing/${listing.id}/edit?save=partial`)
  redirect(`/housing/${listing.id}`)
}

async function ownHousingListing(id: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  return !!profileId && (await listingOwnerId(id)) === profileId
}

const LISTING_STATUSES: readonly ListingStatus[] = ['active', 'claimed', 'closed']

/** The lister closes, fills or reopens their own home. A failed write says so. */
export async function setHousingStatusAction(id: string, status: ListingStatus): Promise<ActionResult> {
  if (!LISTING_STATUSES.includes(status) || !(await ownHousingListing(id))) return fail('Not allowed.')
  try {
    await setListingStatus(id, status)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not update the listing. Try again.')
  }
  revalidatePath('/housing')
  revalidatePath(`/housing/${id}`)
  return ok()
}

export async function deleteHousingListingAction(id: string): Promise<ActionResult> {
  if (!(await ownHousingListing(id))) return fail('Not allowed.')
  try {
    await deleteListing(id)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not delete the listing. Try again.')
  }
  revalidatePath('/housing')
  revalidatePath(`/housing/${id}`)
  return ok()
}

/** Save the caller's roommate seeker profile (what they're looking for). The matching
 *  itself runs server-side via a consent-gated RPC; this is the seeker half. */
export async function saveSeekerProfileAction(_prev: HousingFormState, formData: FormData): Promise<HousingFormState> {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/housing/roommates')
  if (!(await areaOpenToCaller('housing'))) redirect('/feed')

  const dollarsToCents = (k: string): number | null => {
    const n = Number(formData.get(k))
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null
  }

  const coord = (k: string): number | null => {
    const raw = formData.get(k)
    if (raw === null || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  }

  // Radius arrives in miles from the slider; store metres. Clamp to a sane band.
  const radiusMiles = Number(formData.get('radius_miles'))
  const radiusM =
    Number.isFinite(radiusMiles) && radiusMiles > 0
      ? Math.round(Math.min(Math.max(radiusMiles, 1), 100) * 1609.344)
      : 25000

  const str = (k: string): string | null => {
    const v = formData.get(k)
    return typeof v === 'string' ? v : null
  }
  // Lifestyle block → the lean preferences jsonb the roommate match blends on. Validated +
  // Fair-Housing gated in the pure sanitizer (gender_pref kept only for shared living).
  const preferences = sanitizeSeekerPreferences({
    cleanliness: str('cleanliness'),
    social_level: str('social_level'),
    schedule: str('schedule'),
    diet: str('diet'),
    pets: str('pets'),
    smoking: str('smoking'),
    cannabis: str('cannabis'),
    arrangement: str('arrangement'),
    gender_pref: str('gender_pref'),
    age_min: str('age_min'),
    age_max: str('age_max'),
  })

  const active = formData.get('active') !== null
  const budgetMinCents = dollarsToCents('budget_min')
  const budgetMaxCents = dollarsToCents('budget_max')
  if (Math.max(budgetMinCents ?? 0, budgetMaxCents ?? 0) > HOUSING_LIMITS.rent.max * 100)
    return { error: 'A budget can be up to $1,000,000 a month.' }
  if (budgetMinCents != null && budgetMaxCents != null && budgetMinCents > budgetMaxCents)
    return { error: 'Your lowest budget is higher than your highest. Swap them and save again.' }
  const saved = await upsertSeekerProfile(profileId, {
    active,
    budgetMinCents,
    budgetMaxCents,
    searchCity: (formData.get('city') as string)?.trim() || null,
    moveInFrom: (formData.get('move_in') as string) || null,
    searchLat: coord('search_lat'),
    searchLng: coord('search_lng'),
    searchRadiusM: radiusM,
    preferences,
  }).then(() => true, () => false)
  if (!saved) return { error: 'That did not save. Try again in a moment.' }
  // The alerts seam (ADR-1278): this save is the moment a NEW match can first exist, so ask the
  // two consent-gated RPCs, as this member, who now lines up with them and tell the counterparts
  // once each. Runs on the caller's authed client (the RPCs resolve auth.uid()); best-effort, the
  // save above is already committed. An inactive search enters no pool and raises no alert.
  if (active && (await marketplaceVisibility()).housing) {
    const supabase = await createClient()
    await alertHousingMatchesFor(profileId, supabase as unknown as Parameters<typeof alertHousingMatchesFor>[1])
  }
  revalidatePath('/housing/roommates')
  return { saved: active ? 'Saved. Your matches below are up to date.' : 'Saved. You are hidden from other people until you turn looking back on.' }
}
