import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { GET as doorGet } from '@/app/api/airwaves/media/[id]/[file]/route'
import { GET as payloadGet } from '@/app/api/airwaves/recordings/[id]/route'
import { recordingAccessDecision, restrictedDeliveryVerified } from './entitlement'
import { savedEpisodes } from './saved'
import { assembleShowFeed } from './shows'

// CHECKPOINT 4: restricted playback stays closed until commerce authorization AND private media
// delivery are BOTH verified. A restricted Recording is one with a price or an entitlement key.
//
// MOCKED: the database, the session and the Space permission check. The two halves are switched on
// and off at their one boundary each (lib/airwaves/entitlement.ts): `decision` stands in for
// commerce (Path A), `delivery` for the storage owner's confirmation that the file can only leave by
// the media door. Path A's joint branch now supplies both (the airwaves_listener_grant function and a
// private bucket); here they are still switched by hand, so the "both verified" cases stay
// SIMULATIONS. The real boundary with a faked database answer is in paid-link-rule.test.ts, and the
// function itself runs on PostgreSQL in test/local-db/airwaves_private_playback.py. The first test
// runs the real, unmocked boundary.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seams = vi.hoisted(() => ({ profile: vi.fn(), caps: vi.fn(), visible: vi.fn(), decision: vi.fn(), delivery: vi.fn() }))
const real = vi.hoisted(() => ({ decision: null as unknown as typeof recordingAccessDecision, delivery: null as unknown as typeof restrictedDeliveryVerified }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db.current.client() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: seams.profile }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.visible }))
vi.mock('./entitlement', async (original) => {
  const actual = await original<typeof import('./entitlement')>()
  real.decision = actual.recordingAccessDecision
  real.delivery = actual.restrictedDeliveryVerified
  return { ...actual, recordingAccessDecision: seams.decision, restrictedDeliveryVerified: seams.delivery }
})

const PAID = '33333333-3333-4333-8333-333333333333'
const ENTITLED = '55555555-5555-4555-8555-555555555555'
const FREE = '11111111-1111-4111-8111-111111111111'
const STORED = 'https://storage.example.test/object/public/recordings-media/sample/drift.mp3'
const YES = { allowed: true, expiresAt: null }
const NO = { allowed: false, expiresAt: null }
const SEATS: Record<string, { role: string | null; canEditProfile: boolean }> = {
  'local-member': { role: 'member', canEditProfile: false },
  'studio-editor': { role: 'editor', canEditProfile: true },
}

function row(id: string, change: Record<string, unknown>) {
  return {
    id, space_id: 'studio', show_id: 'show-1', loom_asset_id: 'file-1', media_kind: 'audio', title: 'Supporter Session', slug: null,
    visibility: 'public', published_at: '2026-01-05T00:00:00Z', price: { mode: 'free' }, required_entitlement: null,
    duration_seconds: 600, sort_order: 0, transcript: 'Every word of the session', ...change,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [{ id: 'studio', slug: 'sample-studio', status: 'active', owner_profile_id: 'owner', name: 'Sample Studio' }],
    podcast_shows: [{ id: 'show-1', space_id: 'studio', slug: 'river', title: 'River', status: 'published', feed_visibility: 'public' }],
    recordings: [
      row(PAID, { price: { mode: 'fixed', amountCents: 500 } }),
      row(ENTITLED, { required_entitlement: 'supporters' }),
      row(FREE, { title: 'Morning Drift' }),
    ],
    library_assets: [{
      id: 'file-1', url: STORED, mime: 'audio/mpeg', bytes: 1234, status: 'approved', is_protected: false,
      storage_bucket: 'recordings-media', storage_path: 'sample/drift.mp3',
    }],
  }
  seams.profile.mockResolvedValue('local-member')
  seams.caps.mockImplementation(async (_space: unknown, viewer: string | null) => (viewer && SEATS[viewer]) || { role: null, canEditProfile: false })
  seams.visible.mockResolvedValue({ id: 'studio', name: 'Sample Studio' })
  seams.decision.mockResolvedValue(NO)
  seams.delivery.mockReturnValue(false)
})

const door = (id: string) =>
  doorGet(new Request(`https://frequency.example.test/api/airwaves/media/${id}/audio.mp3`), { params: Promise.resolve({ id, file: 'audio.mp3' }) })
async function payload(id: string) {
  const response = await payloadGet(new Request(`https://frequency.example.test/api/airwaves/recordings/${id}`), { params: Promise.resolve({ id }) })
  return (await response.json()) as Record<string, unknown>
}
async function expectClosed(id: string) {
  const player = await payload(id)
  expect(player).toEqual({ status: 'locked', title: 'Supporter Session', mediaKind: 'audio', reason: 'access' })
  expect(JSON.stringify(player)).not.toContain('Every word')
  const file = await door(id)
  expect(file.status).toBe(404)
  expect(file.headers.get('location')).toBeNull()
  expect(file.headers.get('cache-control')).toBe('no-store')
}

describe('restricted playback today', () => {
  it('is refused by both real boundaries: commerce has no answer and delivery is not verified', async () => {
    expect(await real.decision({ recordingId: PAID, spaceId: 'studio', price: { mode: 'free' } as never, requiredEntitlement: null, viewerProfileId: 'local-member' }))
      .toEqual({ allowed: false, expiresAt: null })
    expect(real.delivery()).toBe(false)
  })

  it.each([
    ['neither half is verified', NO, false],
    ['commerce says yes but delivery is not verified', YES, false],
    ['delivery is verified but commerce says no', NO, true],
  ] as const)('stays closed for a member, a buyer, a visitor and a podcast app when %s', async (_label, decision, delivery) => {
    seams.decision.mockResolvedValue(decision)
    seams.delivery.mockReturnValue(delivery)
    for (const viewer of ['local-member', 'passer-by', null]) {
      seams.profile.mockResolvedValue(viewer)
      for (const id of [PAID, ENTITLED]) {
        if (viewer) await expectClosed(id)
        else expect((await door(id)).status).toBe(404)
      }
    }
    expect(db.current.signed).toEqual([])
  })

  it('never lists a restricted episode on the feed, the show page or a saved list, whatever the two halves say', async () => {
    seams.decision.mockResolvedValue(YES)
    seams.delivery.mockReturnValue(true)
    expect((await assembleShowFeed('studio', 'river'))?.episodes.map((item) => item.recording.id)).toEqual([FREE])
    expect((await savedEpisodes('local-member', [PAID, ENTITLED, FREE]))?.map((item) => item.id)).toEqual([FREE])
  })

  it('leaves a free recording playing: the two halves are never asked', async () => {
    expect((await payload(FREE)).status).toBe('ok')
    expect((await door(FREE)).status).toBe(302)
    expect(seams.decision).not.toHaveBeenCalled()
    expect(seams.delivery).not.toHaveBeenCalled()
  })

  it('lets an editor of the Space preview their own restricted recording, by a signed link only', async () => {
    seams.profile.mockResolvedValue('studio-editor')
    expect((await payload(PAID)).status).toBe('ok')
    expect((await door(PAID)).headers.get('location')).toContain('/sign/recordings-media/sample/drift.mp3')
    db.current.failSigning = true
    const refused = await door(PAID)
    expect(refused.status).toBe(404)
    expect(refused.headers.get('location')).toBeNull()
    expect(seams.decision).not.toHaveBeenCalled()
  })
})

describe('SIMULATION: restricted playback once both halves are verified', () => {
  beforeEach(() => { seams.delivery.mockReturnValue(true) })

  it('opens for the buyer, and a refund, an expiry and a removed grant each close the same address on the next request', async () => {
    seams.decision.mockResolvedValue(YES)
    expect((await payload(PAID)).status).toBe('ok')
    const first = await door(PAID)
    expect(first.status).toBe(302)
    expect(first.headers.get('location')).not.toContain('/object/public/')

    for (const revoked of [
      NO, // refunded, or the grant was removed
      { allowed: true, expiresAt: '2020-01-01T00:00:00Z' }, // the term ran out
      { allowed: true, expiresAt: 'not a date' },
    ]) {
      seams.decision.mockResolvedValue(revoked)
      await expectClosed(PAID)
    }
    seams.decision.mockRejectedValue(new Error('commerce is down'))
    await expectClosed(PAID)

    seams.decision.mockReset().mockResolvedValue(YES)
    expect((await door(PAID)).status).toBe(302)
  })

  it('asks commerce about this listener and this recording on every request, and keeps no answer', async () => {
    seams.decision.mockResolvedValue(YES)
    await door(PAID)
    await door(PAID)
    await door(ENTITLED)
    expect(seams.decision).toHaveBeenCalledTimes(3)
    expect(seams.decision).toHaveBeenLastCalledWith(expect.objectContaining({ recordingId: ENTITLED, spaceId: 'studio', viewerProfileId: 'local-member', requiredEntitlement: 'supporters' }))
    seams.profile.mockResolvedValue('passer-by')
    seams.decision.mockResolvedValue(NO)
    await expectClosed(PAID)
  })

  it('never answers a signed-out request, so a podcast app cannot play a restricted file', async () => {
    seams.decision.mockResolvedValue(YES)
    seams.profile.mockResolvedValue(null)
    expect((await door(PAID)).status).toBe(404)
    expect(seams.decision).not.toHaveBeenCalled()
  })

  it('refuses rather than hand a buyer the permanent stored address when a link cannot be signed', async () => {
    seams.decision.mockResolvedValue(YES)
    db.current.failSigning = true
    expect((await door(PAID)).status).toBe(404)
    db.current.failSigning = false
    db.current.tables.library_assets[0].storage_path = null
    const refused = await door(PAID)
    expect(refused.status).toBe(404)
    expect(await refused.text()).not.toContain('storage.example.test')
    // A free recording keeps the old fallback.
    expect((await door(FREE)).headers.get('location')).toBe(STORED)
  })
})
