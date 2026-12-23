import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { GET as feedGet } from '@/app/podcasts/[spaceSlug]/[showSlug]/rss.xml/route'
import { GET as doorGet } from './route'

// MOCKED: the database, the session, the Space permission check and the entitlement decision are
// stand-ins. The feed route, the feed builder, the playback rule and the door are the real code.
// A podcast app is a request with no profile. The refund and expiry cases fake the entitlement
// result at lib/airwaves/entitlement.ts, the boundary commerce will fill.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seams = vi.hoisted(() => ({ profile: vi.fn(), caps: vi.fn(), visible: vi.fn(), decision: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: seams.profile }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.visible }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://frequency.example.test' }))
vi.mock('@/lib/airwaves/entitlement', async (original) => ({
  ...(await original<typeof import('@/lib/airwaves/entitlement')>()),
  recordingAccessDecision: seams.decision,
  // The delivery half is supplied as verified, so these keep proving the commerce half. What happens
  // while delivery is NOT verified (today) is proven in lib/airwaves/restricted-playback.test.ts.
  restrictedDeliveryVerified: () => true,
}))

const EPISODE = '11111111-1111-4111-8111-111111111111'
const MEMBERS_ONLY = '22222222-2222-4222-8222-222222222222'
const PAID = '33333333-3333-4333-8333-333333333333'
const STORAGE = 'storage.example.test'
const NONE = { role: null, canEditProfile: false }
const MEMBER = { role: 'member', canEditProfile: false }

function row(id: string, change: Record<string, unknown> = {}) {
  return {
    id, space_id: 'studio', show_id: 'show-1', loom_asset_id: 'file-1', media_kind: 'audio', title: 'Morning Drift',
    slug: null, visibility: 'public', published_at: '2026-01-05T00:00:00Z', price: { mode: 'free' },
    required_entitlement: null, duration_seconds: 600, sort_order: 0, ...change,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [{ id: 'studio', slug: 'sample-studio', status: 'active', owner_profile_id: 'owner', name: 'Sample Studio' }],
    podcast_shows: [{ id: 'show-1', space_id: 'studio', slug: 'river', title: 'River', status: 'published', feed_visibility: 'public' }],
    recordings: [
      row(EPISODE),
      row(MEMBERS_ONLY, { show_id: null, visibility: 'space', title: 'Members Hour' }),
      row(PAID, { show_id: null, required_entitlement: 'supporters', title: 'Supporter Session' }),
    ],
    library_assets: [{
      id: 'file-1', url: `https://${STORAGE}/object/public/recordings-media/sample/drift.mp3`, mime: 'audio/mpeg', bytes: 1234,
      status: 'approved', is_protected: false, storage_bucket: 'recordings-media', storage_path: 'sample/drift.mp3',
    }],
  }
  seams.profile.mockResolvedValue(null)
  seams.caps.mockResolvedValue(NONE)
  // As the real check does: only an active Space resolves. Whether an outsider may see it is the test's to set.
  seams.visible.mockImplementation(async (slug: string) => {
    const space = db.current.tables.spaces.find((item) => item.slug === slug && item.status === 'active')
    return space ? { id: space.id, name: space.name } : null
  })
  seams.decision.mockResolvedValue({ allowed: false, expiresAt: null })
})

const door = (id: string) =>
  doorGet(new Request(`https://frequency.example.test/api/airwaves/media/${id}/audio.mp3`), { params: Promise.resolve({ id, file: 'audio.mp3' }) })
const feed = () =>
  feedGet(new Request('https://frequency.example.test/podcasts/sample-studio/river/rss.xml'), {
    params: Promise.resolve({ spaceSlug: 'sample-studio', showSlug: 'river' }),
  })
const enclosures = (xml: string) => [...xml.matchAll(/<enclosure url="([^"]+)"/g)].map((match) => match[1])
const episode = () => db.current.tables.recordings[0]

describe('the public feed', () => {
  it('lists each episode by its door address, never by the storage address, and is never cached', async () => {
    const response = await feed()
    const xml = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('etag')).toBeNull()
    expect(enclosures(xml)).toEqual([`https://frequency.example.test/api/airwaves/media/${EPISODE}/audio.mp3`])
    expect(xml).not.toContain(STORAGE)
    expect(xml).not.toContain('Members Hour')
    expect(xml).not.toContain('Supporter Session')
  })

  it('answers a withdrawn show or a hidden Space with an uncached 404', async () => {
    db.current.tables.podcast_shows[0].status = 'archived'
    const gone = await feed()
    expect(gone.status).toBe(404)
    expect(gone.headers.get('cache-control')).toBe('no-store')
    db.current.tables.podcast_shows[0].status = 'published'
    seams.visible.mockResolvedValue(null)
    expect((await feed()).status).toBe(404)
  })
})

describe('the media door for a podcast app (no session)', () => {
  it('redirects to a short-lived signed link, asked again on every request', async () => {
    const [first, second] = [await door(EPISODE), await door(EPISODE)]
    for (const response of [first, second]) {
      expect(response.status).toBe(302)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('location')).toContain(`https://${STORAGE}/sign/recordings-media/sample/drift.mp3?token=`)
    }
    // 600 seconds of audio: twice the running time plus ten minutes.
    expect(db.current.signed).toEqual([['recordings-media', 'sample/drift.mp3', 1800], ['recordings-media', 'sample/drift.mp3', 1800]])
    expect(seams.caps).toHaveBeenCalledTimes(2)
  })

  it('caps the link at four hours and never signs for longer', async () => {
    episode().duration_seconds = 60 * 60 * 9
    await door(EPISODE)
    episode().duration_seconds = null
    await door(EPISODE)
    expect(db.current.signed.map(([, , seconds]) => seconds)).toEqual([14400, 14400])
  })

  it.each([
    ['is set to Members', () => { episode().visibility = 'space' }],
    ['is set to Private', () => { episode().visibility = 'private' }],
    ['has its publish date cleared', () => { episode().published_at = null }],
    ['gains a price', () => { episode().price = { mode: 'fixed', amountCents: 500 } }],
    ['gains an entitlement key', () => { episode().required_entitlement = 'supporters' }],
    ['is deleted', () => { db.current.tables.recordings.shift() }],
    ['has its show archived', () => { db.current.tables.podcast_shows[0].status = 'archived' }],
    ['has its feed made private', () => { db.current.tables.podcast_shows[0].feed_visibility = 'private' }],
    ['belongs to a Space that went private', () => { seams.visible.mockResolvedValue(null) }],
    ['belongs to a Space that was suspended', () => { db.current.tables.spaces[0].status = 'suspended' }],
    ['has a file whose licence ran out', () => { db.current.tables.library_assets[0].expires_at = '2020-01-01T00:00:00Z' }],
    ['has a file that was archived', () => { db.current.tables.library_assets[0].status = 'archived' }],
  ])('stops an address copied from an earlier feed once the episode %s', async (_label, withdraw) => {
    const shared = enclosures(await (await feed()).text())[0]
    const id = shared.split('/').at(-2)!
    expect((await door(id)).status).toBe(302)

    withdraw()

    const later = await feed()
    if (later.status === 200) expect(enclosures(await later.text())).toEqual([])
    else expect(later.status).toBe(404)
    for (const attempt of [await door(id), await door(id)]) {
      expect(attempt.status).toBe(404)
      expect(attempt.headers.get('location')).toBeNull()
      expect(attempt.headers.get('cache-control')).toBe('no-store')
      expect(await attempt.text()).not.toContain(STORAGE)
    }
  })

  it('plays again when a withdrawn episode is published again', async () => {
    episode().published_at = null
    expect((await door(EPISODE)).status).toBe(404)
    episode().published_at = '2026-02-01T00:00:00Z'
    expect((await door(EPISODE)).status).toBe(302)
  })

  it('refuses an id that is not a recording id before reading anything', async () => {
    for (const id of ['', 'river', `${EPISODE}'--`, '../../spaces']) expect((await door(id)).status).toBe(404)
    expect(seams.caps).not.toHaveBeenCalled()
    expect(db.current.signed).toEqual([])
  })

  it('falls back to the stored address only when a link cannot be signed', async () => {
    db.current.failSigning = true
    expect((await door(EPISODE)).headers.get('location')).toBe(`https://${STORAGE}/object/public/recordings-media/sample/drift.mp3`)
    db.current.failSigning = false
    db.current.tables.library_assets[0].storage_path = null
    expect((await door(EPISODE)).headers.get('location')).toBe(`https://${STORAGE}/object/public/recordings-media/sample/drift.mp3`)
    expect(db.current.signed).toHaveLength(1)
  })
})

describe('the media door for a signed-in listener', () => {
  it('opens a Members recording for a current member and closes it when the seat is removed', async () => {
    expect((await door(MEMBERS_ONLY)).status).toBe(404)
    seams.profile.mockResolvedValue('local-member')
    expect((await door(MEMBERS_ONLY)).status).toBe(404)
    seams.caps.mockResolvedValue(MEMBER)
    expect((await door(MEMBERS_ONLY)).status).toBe(302)
    seams.caps.mockResolvedValue(NONE)
    expect((await door(MEMBERS_ONLY)).status).toBe(404)
  })

  it('opens a paid recording only while the entitlement holds: refund and expiry both close it', async () => {
    seams.profile.mockResolvedValue('local-member')
    seams.caps.mockResolvedValue(MEMBER)
    expect((await door(PAID)).status).toBe(404)
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: null })
    expect((await door(PAID)).status).toBe(302)
    seams.decision.mockResolvedValue({ allowed: false, expiresAt: null })
    expect((await door(PAID)).status).toBe(404)
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: '2020-01-01T00:00:00Z' })
    expect((await door(PAID)).status).toBe(404)
    seams.profile.mockResolvedValue(null)
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: null })
    expect((await door(PAID)).status).toBe(404)
  })

  it('refuses when the session cannot be read', async () => {
    seams.profile.mockRejectedValue(new Error('session unavailable'))
    const response = await door(EPISODE)
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
