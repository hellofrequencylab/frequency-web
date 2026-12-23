import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { resolveRecordingForViewer } from './playback'

// MOCKED: the database, the Space permission check and the entitlement decision are stand-ins.
// These prove the app-layer playback rule for each listener and each kind of withdrawal.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seams = vi.hoisted(() => ({ caps: vi.fn(), visible: vi.fn(), decision: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.visible }))
vi.mock('./entitlement', async (original) => ({
  ...(await original<typeof import('./entitlement')>()),
  recordingAccessDecision: seams.decision,
  // The delivery half is supplied as verified, so these keep proving the commerce half. What happens
  // while delivery is NOT verified (today) is proven in lib/airwaves/restricted-playback.test.ts.
  restrictedDeliveryVerified: () => true,
}))

const STORAGE_URL = 'https://storage.example.test/object/public/recordings-media/sample/drift.mp3'
const NONE = { role: null, canEditProfile: false }
const MEMBER = { role: 'member', canEditProfile: false }
const EDITOR = { role: 'editor', canEditProfile: true }

function recording(change: Record<string, unknown> = {}) {
  return {
    id: 'rec-1', space_id: 'studio', show_id: null, loom_asset_id: 'file-1', media_kind: 'audio',
    title: 'Morning Drift', visibility: 'public', published_at: '2026-01-05T00:00:00Z', price: { mode: 'free' },
    required_entitlement: null, duration_seconds: 600, ...change,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [{ id: 'studio', slug: 'sample-studio', status: 'active', owner_profile_id: 'owner', name: 'Sample Studio' }],
    recordings: [recording()],
    podcast_shows: [{ id: 'show-1', space_id: 'studio', status: 'published', feed_visibility: 'public' }],
    library_assets: [{ id: 'file-1', url: STORAGE_URL, mime: 'audio/mpeg', bytes: 10, status: 'approved', is_protected: false }],
  }
  seams.caps.mockResolvedValue(NONE)
  seams.visible.mockResolvedValue({ id: 'studio' })
  seams.decision.mockResolvedValue({ allowed: false, expiresAt: null })
})

const set = (change: Record<string, unknown>) => { db.current.tables.recordings = [recording(change)] }
const play = (viewer: string | null = null) => resolveRecordingForViewer('rec-1', viewer)

describe('who may play a Recording', () => {
  it('plays a public recording for a visitor through the door, never by its storage address', async () => {
    const result = await play()
    expect(result).toMatchObject({ status: 'ok', recording: { src: '/api/airwaves/media/rec-1/audio.mp3' } })
    expect(JSON.stringify(result)).not.toContain('storage.example.test')
  })

  it('keeps a Members recording from a visitor and from a signed-in non-member', async () => {
    set({ visibility: 'space' })
    expect(await play()).toEqual({ status: 'locked', title: 'Morning Drift', mediaKind: 'audio' })
    expect(await play('local-visitor')).toEqual({ status: 'locked', title: 'Morning Drift', mediaKind: 'audio' })
    seams.caps.mockResolvedValue(MEMBER)
    expect(await play('local-member')).toMatchObject({ status: 'ok' })
  })

  it('stops for a member whose seat was removed since the last request', async () => {
    set({ visibility: 'space' })
    seams.caps.mockResolvedValueOnce(MEMBER).mockResolvedValue(NONE)
    expect(await play('local-member')).toMatchObject({ status: 'ok' })
    expect(await play('local-member')).toMatchObject({ status: 'locked' })
  })
})

describe('paid and entitled Recordings', () => {
  it.each([
    ['a price', { price: { mode: 'fixed', amountCents: 500 } }],
    ['an entitlement key', { required_entitlement: 'supporters' }],
  ])('refuses %s to a visitor and to a member without current access', async (_label, change) => {
    set(change)
    expect(await play()).toMatchObject({ status: 'locked', reason: 'access' })
    expect(seams.decision).not.toHaveBeenCalled()
    seams.caps.mockResolvedValue(MEMBER)
    expect(await play('local-member')).toMatchObject({ status: 'locked', reason: 'access' })
    expect(seams.decision).toHaveBeenCalledWith(expect.objectContaining({ recordingId: 'rec-1', spaceId: 'studio', viewerProfileId: 'local-member' }))
  })

  it('follows the current decision: granted, then refunded, then expired', async () => {
    set({ required_entitlement: 'supporters' })
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: '2999-01-01T00:00:00Z' })
    expect(await play('local-member')).toMatchObject({ status: 'ok' })
    seams.decision.mockResolvedValue({ allowed: false, expiresAt: null })
    expect(await play('local-member')).toMatchObject({ status: 'locked', reason: 'access' })
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: '2020-01-01T00:00:00Z' })
    expect(await play('local-member')).toMatchObject({ status: 'locked', reason: 'access' })
    seams.decision.mockResolvedValue({ allowed: true, expiresAt: 'not a date' })
    expect(await play('local-member')).toMatchObject({ status: 'locked', reason: 'access' })
    seams.decision.mockRejectedValue(new Error('commerce is down'))
    expect(await play('local-member')).toMatchObject({ status: 'locked', reason: 'access' })
  })

  it('lets an editor of the owning Space preview without a purchase', async () => {
    set({ required_entitlement: 'supporters' })
    seams.caps.mockResolvedValue(EDITOR)
    expect(await play('local-editor')).toMatchObject({ status: 'ok' })
    expect(seams.decision).not.toHaveBeenCalled()
  })
})

describe('a withdrawn episode asked for by its id', () => {
  it.each([
    ['the publish date was cleared', () => set({ show_id: 'show-1', published_at: null })],
    ['the publish date is in the future', () => set({ show_id: 'show-1', published_at: '2999-01-01T00:00:00Z' })],
    ['the show was archived', () => { set({ show_id: 'show-1' }); db.current.tables.podcast_shows[0].status = 'archived' }],
    ['the show went back to draft', () => { set({ show_id: 'show-1' }); db.current.tables.podcast_shows[0].status = 'draft' }],
    ['the feed was made private', () => { set({ show_id: 'show-1' }); db.current.tables.podcast_shows[0].feed_visibility = 'private' }],
    ['the show belongs to another Space', () => { set({ show_id: 'show-1' }); db.current.tables.podcast_shows[0].space_id = 'second-space' }],
    ['the Space is no longer visible to the visitor', () => { set({ show_id: 'show-1' }); seams.visible.mockResolvedValue(null) }],
    ['the Space is suspended', () => { set({ show_id: 'show-1' }); db.current.tables.spaces[0].status = 'suspended' }],
    ['the file was archived', () => { set({ show_id: 'show-1' }); db.current.tables.library_assets[0].status = 'archived' }],
    ['the file licence ran out', () => { set({ show_id: 'show-1' }); db.current.tables.library_assets[0].expires_at = '2020-01-01T00:00:00Z' }],
    ['the episode was deleted', () => { db.current.tables.recordings = [] }],
  ])('is not playable once %s', async (_label, withdraw) => {
    set({ show_id: 'show-1' })
    expect(await play()).toMatchObject({ status: 'ok' })
    withdraw()
    const after = await play()
    expect(after.status).not.toBe('ok')
    expect(JSON.stringify(after)).not.toContain('/api/airwaves/media')
    expect(JSON.stringify(after)).not.toContain('storage.example.test')
  })
})
