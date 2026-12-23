import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveRecordingForViewer } from './playback'
import { getAssetMeta, getAssetMetaMap } from './shows'

const fixture = vi.hoisted(() => ({
  source: {} as Record<string, unknown>,
  query: vi.fn(),
  caps: vi.fn(),
  recording: vi.fn(),
}))

vi.mock('./recordings', () => ({
  getRecordingById: fixture.recording,
  mapRecordingRow: vi.fn(),
  RECORDING_SELECT: 'id',
}))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: fixture.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: vi.fn(async () => ({ id: 'space' })) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: (fields: string) => {
        if (table === 'spaces') {
          return { eq: () => ({ maybeSingle: async () => ({ data: { id: 'space', slug: 'space', status: 'active' } }) }) }
        }
        fixture.query(fields)
        const row = Object.fromEntries(fields.split(', ').map((key) => [key, fixture.source[key]]))
        return {
          eq: () => ({ maybeSingle: async () => ({ data: row }) }),
          in: async () => ({ data: [row] }),
        }
      },
    }),
  }),
}))

beforeEach(() => {
  fixture.source = { id: 'file', url: 'https://example.test/episode.mp3', status: 'approved', is_protected: false }
  fixture.query.mockClear()
  fixture.caps.mockResolvedValue({ role: 'member', canEditProfile: false })
  fixture.recording.mockResolvedValue({
    id: 'episode', title: 'Breathing', visibility: 'private', mediaKind: 'audio',
    spaceId: 'space', loomAssetId: 'file', transcript: 'Episode text', price: { mode: 'free' },
  })
})

describe('Recording availability', () => {
  it.each([
    { is_protected: true },
    { status: 'archived' },
    { expires_at: '2000-01-01T00:00:00Z' },
    { expires_at: 'invalid' },
    { url: ' ' },
  ])('rechecks a changed source for the player, covers and feed enclosures %o', async (change) => {
    expect(await resolveRecordingForViewer('episode', 'viewer')).toMatchObject({
      status: 'ok', recording: { src: '/api/airwaves/media/episode/audio.mp3' },
    })
    Object.assign(fixture.source, change)
    expect(await resolveRecordingForViewer('episode', 'viewer')).toEqual({ status: 'missing' })
    expect(await getAssetMeta('file')).toBeNull()
    expect(await getAssetMetaMap(['file'])).toEqual(new Map())
  })

  it('walls private playback before reading the media for an incomplete membership response', async () => {
    fixture.caps.mockResolvedValue({ canEditProfile: false })
    expect(await resolveRecordingForViewer('episode', 'viewer')).toEqual({
      status: 'locked', title: 'Breathing', mediaKind: 'audio',
    })
    expect(fixture.query).not.toHaveBeenCalled()
  })
})
