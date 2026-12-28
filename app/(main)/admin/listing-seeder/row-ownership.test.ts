import { describe, it, expect, vi, beforeEach } from 'vitest'

// THE LISTING SEEDER — the PER-ROW ownership rule, and an applied seed keeps its photos (SEC-065).
//
// Aikido AI code audit 2026-12-28: every per-row action read the intake by id alone, so any staff
// operator holding another operator's intake id could read, edit, publish or delete it, and a
// delete of a PUBLISHED seed removed the photos its live listing shows. The rule locked here is
// the event and business seeders' rule: the caller's OWN row, or ANY row for a platform admin
// (web_role admin / janitor). Network-free: auth, staff gate, the admin client, publish and
// next/cache are mocked.

const OWNER = 'op-1111-owner'
const STRANGER = 'op-2222-stranger'
const ROW_ID = 'intake-3333-row'
const PHOTO = `https://x.supabase.co/storage/v1/object/public/library-media/listing-intake/${ROW_ID}/a.jpg`

let caller = { id: OWNER, webRole: 'none' as 'none' | 'admin' | 'janitor' }
let rowStatus: 'review' | 'applied' = 'review'

vi.mock('@/lib/staff', () => ({ requireStaffCap: async () => ({ profileId: caller.id, role: 'owner' }) }))
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => caller.id,
  getCallerProfile: async () => ({ id: caller.id, webRole: caller.webRole }),
}))

const updates: Record<string, unknown>[] = []
const deletes: string[] = []
const removed: string[][] = []

function rowData(): Record<string, unknown> {
  return {
    id: ROW_ID,
    kind: 'classifieds',
    inputs: { pastedText: 'A bike for sale', images: [PHOTO] },
    draft: { kind: 'classifieds', title: 'A bike', description: null, images: [] },
    ledger: {},
    status: rowStatus,
    applied_listing_id: rowStatus === 'applied' ? 'listing-1' : null,
    created_by: OWNER,
    error: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  }
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () => ({ data: id === ROW_ID ? rowData() : null, error: null }),
        }),
      }),
      update: (v: Record<string, unknown>) => ({
        eq: async () => {
          updates.push(v)
          return { error: null }
        },
      }),
      delete: () => ({
        eq: (_c: string, id: string) => ({
          neq: (_c2: string, notStatus: string) => ({
            select: async () => {
              if (rowStatus === notStatus) return { data: [], error: null }
              deletes.push(id)
              return { data: [{ id }], error: null }
            },
          }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          removed.push(paths)
          return { error: null }
        },
      }),
    },
  }),
}))

const publishListingIntake = vi.fn(async () => ({ ok: true as const, kind: 'classifieds' as const, listingId: 'listing-1', claimToken: null }))
vi.mock('@/lib/listing-seeder/publish', () => ({
  publishListingIntake: (...args: unknown[]) => publishListingIntake(...(args as [])),
}))
vi.mock('@/lib/listing-seeder/extract', () => ({ extractListing: async () => null }))
vi.mock('@/lib/listing-seeder/dedupe', () => ({ findSimilarSeededListings: async () => [] }))
vi.mock('@/lib/library/ingest', () => ({ ingestImageBytes: (b: Uint8Array) => ({ bytes: b }) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const actions = await import('./actions')

beforeEach(() => {
  caller = { id: OWNER, webRole: 'none' }
  rowStatus = 'review'
  updates.length = 0
  deletes.length = 0
  removed.length = 0
  publishListingIntake.mockClear()
})

describe('listing seeder — the caller may act on their own row', () => {
  it('reads, edits and publishes it', async () => {
    expect((await actions.getListingIntakeReview(ROW_ID))?.id).toBe(ROW_ID)
    expect((await actions.updateListingDraft(ROW_ID, { title: 'A red bike' })).ok).toBe(true)
    expect((await actions.publishListingIntakeAction(ROW_ID)).ok).toBe(true)
    expect(publishListingIntake).toHaveBeenCalledTimes(1)
  })

  it('deletes an unpublished seed and its staged photos', async () => {
    expect((await actions.deleteListingIntake(ROW_ID)).ok).toBe(true)
    expect(deletes).toEqual([ROW_ID])
    expect(removed.flat()).toEqual([`listing-intake/${ROW_ID}/a.jpg`])
  })
})

describe("listing seeder — another operator's row is refused", () => {
  beforeEach(() => {
    caller = { id: STRANGER, webRole: 'none' }
  })

  it('will not read, edit, publish, delete or touch its photos', async () => {
    expect(await actions.getListingIntakeReview(ROW_ID)).toBeNull()
    expect(await actions.checkListingDuplicatesAction(ROW_ID)).toEqual([])
    expect((await actions.updateListingDraft(ROW_ID, { title: 'Hijacked' })).ok).toBe(false)
    expect((await actions.publishListingIntakeAction(ROW_ID)).ok).toBe(false)
    expect((await actions.deleteListingIntake(ROW_ID)).ok).toBe(false)
    expect((await actions.removeListingImage(ROW_ID, PHOTO)).ok).toBe(false)
    expect((await actions.setPrimaryListingImage(ROW_ID, PHOTO)).ok).toBe(false)
    expect(publishListingIntake).not.toHaveBeenCalled()
    expect(updates).toEqual([])
    expect(deletes).toEqual([])
    expect(removed).toEqual([])
  })
})

describe("listing seeder — a platform admin may act on another operator's row", () => {
  it('reads and publishes it as an admin or a janitor', async () => {
    caller = { id: STRANGER, webRole: 'admin' }
    expect((await actions.getListingIntakeReview(ROW_ID))?.id).toBe(ROW_ID)
    expect((await actions.publishListingIntakeAction(ROW_ID)).ok).toBe(true)
    caller = { id: STRANGER, webRole: 'janitor' }
    expect((await actions.getListingIntakeReview(ROW_ID))?.id).toBe(ROW_ID)
  })
})

describe('listing seeder — a published seed keeps the photos its listing shows', () => {
  beforeEach(() => {
    rowStatus = 'applied'
  })

  it('refuses to delete an applied seed and removes no photo', async () => {
    expect((await actions.deleteListingIntake(ROW_ID)).ok).toBe(false)
    expect(deletes).toEqual([])
    expect(removed).toEqual([])
  })

  it('drops a photo from an applied seed without deleting the stored file', async () => {
    expect((await actions.removeListingImage(ROW_ID, PHOTO)).ok).toBe(true)
    expect(removed).toEqual([])
  })
})
