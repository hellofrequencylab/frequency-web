import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { GET as doorGet } from '@/app/api/airwaves/media/[id]/[file]/route'
import { GET as payloadGet } from '@/app/api/airwaves/recordings/[id]/route'
import { recordingAccessDecision, restrictedDeliveryVerified } from './entitlement'

// THE PAID LINK RULE (Path A's answer 6 and its Airwaves decision):
//   a fresh check on every request; a paid link lives at most 60 seconds, or less when the grant
//   ends sooner; a refund (a partial one too), an elapsed grant, a recording with no product or tier
//   bound to it, and a failed read all give no access; nothing is inferred from an email, a title,
//   a price or an editor seat somewhere else.
//
// MOCKED: the database, the session and the Space permission check. The purchase decision itself
// is Path A's database function `airwaves_listener_grant`; its ANSWER is faked here at the one
// place the app asks for it (the service client's rpc), so these tests run the real boundary in
// lib/airwaves/entitlement.ts and the real door. What the function answers for a real order, a
// real refund and a real private bucket is proven on PostgreSQL in
// test/local-db/airwaves_private_playback.py.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seams = vi.hoisted(() => ({ profile: vi.fn(), caps: vi.fn(), visible: vi.fn(), grant: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ ...(db.current.client() as Record<string, unknown>), rpc: seams.grant }),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db.current.client() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: seams.profile }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.visible }))

const PAID = '33333333-3333-4333-8333-333333333333'
const FREE = '11111111-1111-4111-8111-111111111111'
const MEMBERS = '77777777-7777-4777-8777-777777777777'
const PATH = 'sample/drift.mp3'
// The address the file had while the bucket was public. It is still stored on the file's row.
const OLD_PUBLIC = `https://project.example.test/storage/v1/object/public/recordings-media/${PATH}`
const NOW = new Date('2027-03-01T12:00:00Z')
const inSeconds = (seconds: number) => new Date(NOW.getTime() + seconds * 1000).toISOString()
const granted = (expiresAt: string | null = null) => ({ data: { allowed: true, expiresAt, privatePath: PATH }, error: null })
const NO_ROW = { data: null, error: null }
const SEATS: Record<string, { role: string | null; canEditProfile: boolean }> = {
  'local-member': { role: 'member', canEditProfile: false },
  'studio-editor': { role: 'editor', canEditProfile: true },
}

function row(id: string, change: Record<string, unknown>) {
  return {
    id, space_id: 'studio', show_id: 'show-1', loom_asset_id: 'file-1', media_kind: 'audio', title: 'Supporter Session', slug: null,
    visibility: 'public', published_at: '2026-01-05T00:00:00Z', price: { mode: 'free' }, required_entitlement: null,
    duration_seconds: 3600, sort_order: 0, transcript: null, ...change,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [{ id: 'studio', slug: 'sample-studio', status: 'active', owner_profile_id: 'owner', name: 'Sample Studio' }],
    podcast_shows: [{ id: 'show-1', space_id: 'studio', slug: 'river', title: 'River', status: 'published', feed_visibility: 'public' }],
    recordings: [
      row(PAID, { price: { mode: 'fixed', amountCents: 500 } }),
      row(FREE, { title: 'Morning Drift' }),
      row(MEMBERS, { title: 'Circle Notes', visibility: 'space' }),
    ],
    library_assets: [{
      id: 'file-1', url: OLD_PUBLIC, mime: 'audio/mpeg', bytes: 1234, status: 'approved', is_protected: false,
      storage_bucket: 'recordings-media', storage_path: PATH,
    }],
  }
  seams.profile.mockResolvedValue('local-member')
  seams.caps.mockImplementation(async (_space: unknown, viewer: string | null) => (viewer && SEATS[viewer]) || { role: null, canEditProfile: false })
  seams.visible.mockResolvedValue({ id: 'studio', name: 'Sample Studio' })
  seams.grant.mockResolvedValue(NO_ROW)
})
afterEach(() => { vi.useRealTimers() })

const door = (id: string) =>
  doorGet(new Request(`https://frequency.example.test/api/airwaves/media/${id}/audio.mp3`), { params: Promise.resolve({ id, file: 'audio.mp3' }) })
async function payload(id: string) {
  const response = await payloadGet(new Request(`https://frequency.example.test/api/airwaves/recordings/${id}`), { params: Promise.resolve({ id }) })
  return (await response.json()) as Record<string, unknown>
}
const ask = () =>
  recordingAccessDecision({
    recordingId: PAID, spaceId: 'studio', price: { mode: 'fixed', amountCents: 500 } as never, requiredEntitlement: null, viewerProfileId: 'local-member',
  })
const DENIED = { allowed: false, expiresAt: null }

describe('the purchase decision boundary', () => {
  it('asks about this recording, this Space and this listener, and sends nothing else', async () => {
    seams.grant.mockResolvedValue(granted())
    expect(await ask()).toEqual({ allowed: true, expiresAt: null, privatePath: PATH })
    expect(seams.grant).toHaveBeenCalledTimes(1)
    // No price, title, email or seat goes with the question, so none of them can decide it.
    expect(seams.grant).toHaveBeenCalledWith('airwaves_listener_grant', { _recording: PAID, _space: 'studio', _listener: 'local-member' })
  })

  it.each([
    ['a refund, a partial refund or no bound product: the function returns no row', NO_ROW],
    ['a refusal', { data: { allowed: false, expiresAt: null, privatePath: PATH }, error: null }],
    ['a failed read', { data: null, error: { message: 'connection lost' } }],
    ['the function not installed yet (this branch before the joint migration)', { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }],
    ['an answer with an error beside it', { data: { allowed: true, expiresAt: null, privatePath: PATH }, error: { message: 'partial' } }],
    ['a yes with no private file path', { data: { allowed: true, expiresAt: null }, error: null }],
    ['a yes with a blank private file path', { data: { allowed: true, expiresAt: null, privatePath: '  ' }, error: null }],
    ['a grant that has ended', granted(inSeconds(-1))],
    ['a grant ending this instant', granted(inSeconds(0))],
    ['an end date that is not a date', granted('soon')],
    ['an end date of the wrong type', { data: { allowed: true, expiresAt: 4102444800, privatePath: PATH }, error: null }],
    ['a truthy answer that is not exactly yes', { data: { allowed: 'true', expiresAt: null, privatePath: PATH }, error: null }],
  ])('gives no access for %s', async (_label, answer) => {
    seams.grant.mockResolvedValue(answer)
    expect(await ask()).toEqual(DENIED)
  })

  it('gives no access when the read throws', async () => {
    seams.grant.mockRejectedValue(new Error('network'))
    expect(await ask()).toEqual(DENIED)
  })

  it('does not ask at all without a listener, a Space or a recording, or for a free recording with no key', async () => {
    seams.grant.mockResolvedValue(granted())
    const base = { recordingId: PAID, spaceId: 'studio', price: { mode: 'fixed', amountCents: 500 } as never, requiredEntitlement: null, viewerProfileId: 'local-member' }
    for (const request of [
      { ...base, viewerProfileId: '' },
      { ...base, spaceId: '' },
      { ...base, recordingId: '' },
      { ...base, price: { mode: 'free' } as never },
    ]) expect(await recordingAccessDecision(request)).toEqual(DENIED)
    expect(seams.grant).not.toHaveBeenCalled()
  })

  it('counts delivery as verified only for a yes that names the private file', () => {
    expect(restrictedDeliveryVerified()).toBe(false)
    expect(restrictedDeliveryVerified({ allowed: true, expiresAt: null })).toBe(false)
    expect(restrictedDeliveryVerified({ allowed: false, expiresAt: null, privatePath: PATH })).toBe(false)
    expect(restrictedDeliveryVerified({ allowed: true, expiresAt: null, privatePath: PATH })).toBe(true)
  })
})

describe('how long a paid link lives', () => {
  it('is 60 seconds at most, however long the recording runs', async () => {
    seams.grant.mockResolvedValue(granted())
    const response = await door(PAID)
    expect(response.status).toBe(302)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(db.current.signed).toEqual([['recordings-media', PATH, 60]])
  })

  it('is 60 seconds when the grant ends later than that', async () => {
    seams.grant.mockResolvedValue(granted(inSeconds(3600)))
    await door(PAID)
    expect(db.current.signed).toEqual([['recordings-media', PATH, 60]])
  })

  it('ends at the grant cutoff when that is sooner', async () => {
    seams.grant.mockResolvedValue(granted(inSeconds(20)))
    expect((await door(PAID)).status).toBe(302)
    seams.grant.mockResolvedValue(granted(inSeconds(1.9)))
    expect((await door(PAID)).status).toBe(302)
    expect(db.current.signed.map((entry) => entry[2])).toEqual([20, 1])
  })

  it('is refused when less than one whole second of the grant is left', async () => {
    seams.grant.mockResolvedValue(granted(inSeconds(0.4)))
    const response = await door(PAID)
    expect(response.status).toBe(404)
    expect(response.headers.get('location')).toBeNull()
    expect(db.current.signed).toEqual([])
  })

  it('is 60 seconds for an editor previewing a paid recording of their own Space', async () => {
    seams.profile.mockResolvedValue('studio-editor')
    expect((await door(PAID)).status).toBe(302)
    expect(db.current.signed).toEqual([['recordings-media', PATH, 60]])
    expect(seams.grant).not.toHaveBeenCalled()
  })

  it('leaves a free recording on its longer link, sized to its running time', async () => {
    expect((await door(FREE)).status).toBe(302)
    expect(db.current.signed).toEqual([['recordings-media', PATH, 7800]])
    expect(seams.grant).not.toHaveBeenCalled()
  })
})

describe('a fresh check on every request', () => {
  it('asks again each time, and a refund between two requests closes the second', async () => {
    seams.grant.mockResolvedValue(granted())
    expect((await door(PAID)).status).toBe(302)
    expect((await payload(PAID)).status).toBe('ok')
    // A partial refund stamps the order; the function then returns no row.
    seams.grant.mockResolvedValue(NO_ROW)
    const closed = await door(PAID)
    expect(closed.status).toBe(404)
    expect(closed.headers.get('location')).toBeNull()
    expect(await payload(PAID)).toEqual({ status: 'locked', title: 'Supporter Session', mediaKind: 'audio', reason: 'access' })
    expect(seams.grant).toHaveBeenCalledTimes(4)
    expect(db.current.signed).toHaveLength(1)
  })

  it('refuses a yes that names a different file from the one on the recording', async () => {
    seams.grant.mockResolvedValue({ data: { allowed: true, expiresAt: null, privatePath: 'sample/other.mp3' }, error: null })
    expect((await door(PAID)).status).toBe(404)
    db.current.tables.library_assets[0].storage_bucket = 'loom'
    seams.grant.mockResolvedValue(granted())
    expect((await door(PAID)).status).toBe(404)
    expect(db.current.signed).toEqual([])
  })

  it('gives a member of the Space, a visitor and a podcast app nothing without a grant', async () => {
    for (const viewer of ['local-member', 'passer-by', null]) {
      seams.profile.mockResolvedValue(viewer)
      expect((await door(PAID)).status).toBe(404)
    }
    expect(db.current.signed).toEqual([])
  })
})

describe('the old public file address, once the bucket is private', () => {
  it('is never where the door sends anyone, even when a signed link cannot be made', async () => {
    db.current.failSigning = true
    seams.grant.mockResolvedValue(granted())
    for (const id of [FREE, MEMBERS, PAID]) {
      const response = await door(id)
      expect(response.status).toBe(404)
      expect(response.headers.get('location')).toBeNull()
      expect(await response.text()).not.toContain('recordings-media')
    }
  })

  it('is never in what the player is given', async () => {
    seams.grant.mockResolvedValue(granted())
    for (const id of [FREE, MEMBERS, PAID]) {
      const body = JSON.stringify(await payload(id))
      expect(body).toContain(`/api/airwaves/media/${id}/`)
      expect(body).not.toContain('/object/public/')
      expect(body).not.toContain(PATH)
    }
  })

  it('still lets a public recording hosted outside the bucket fall back to its own address', async () => {
    db.current.failSigning = true
    db.current.tables.library_assets[0].url = 'https://media.example.test/shows/drift.mp3'
    expect((await door(FREE)).headers.get('location')).toBe('https://media.example.test/shows/drift.mp3')
    // A Members recording is never sent to a permanent address.
    expect((await door(MEMBERS)).status).toBe(404)
  })
})
