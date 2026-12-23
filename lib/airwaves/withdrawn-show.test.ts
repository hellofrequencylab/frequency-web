import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAirwavesDb } from '@/test/fixtures/airwaves-db'
import { GET as feedGet } from '@/app/podcasts/[spaceSlug]/[showSlug]/rss.xml/route'
import { GET as doorGet } from '@/app/api/airwaves/media/[id]/[file]/route'
import { GET as payloadGet } from '@/app/api/airwaves/recordings/[id]/route'
import { assembleShowFeed, listPublicShowsBySpace } from './shows'
import { savedEpisodes } from './saved'
import { submitRecordingReview } from './reviews'

// DECISION 5A (21 Dec): an Episode of a draft or archived Show stops playing for anyone who is not a
// member of the Space, at every door, and plays again when the Show is published again.
//
// This file walks every read path that can hand a listener an Episode, for every kind of listener:
//   the player payload     GET /api/airwaves/recordings/<id>   (page embeds, attached recordings, direct links)
//   the media door         GET /api/airwaves/media/<id>/<file> (players, feed enclosures, saved episodes)
//   the podcast feed       GET /podcasts/<space>/<show>/rss.xml
//   the Show page          assembleShowFeed                    (public page and its signed-in twin)
//   Listen's saved list    savedEpisodes
//   the sitemap            listPublicShowsBySpace
//   ratings                submitRecordingReview               (a write, but it confirms the Episode exists)
//
// MOCKED: the database, the session, the Space permission check and the Space visibility check are
// stand-ins. The three routes, the feed builder, the playback rule and the saved-episode check are
// the real code. Nothing here proves a database rule; there is none on this path.

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof import('@/test/fixtures/airwaves-db').fakeAirwavesDb> }))
const seams = vi.hoisted(() => ({ profile: vi.fn(), caps: vi.fn(), visible: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db.current.client() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db.current.client() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: seams.profile }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.visible }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://frequency.example.test' }))

const EPISODE = '11111111-1111-4111-8111-111111111111'
const NEIGHBOUR = '44444444-4444-4444-8444-444444444444'
const STORAGE = 'storage.example.test'

/** Who holds a seat where. Anyone not listed, and a signed-out request, holds none. */
const SEATS: Record<string, Record<string, { role: string | null; canEditProfile: boolean }>> = {
  studio: { 'local-member': { role: 'member', canEditProfile: false }, 'studio-editor': { role: 'editor', canEditProfile: true } },
  second: { 'second-space-member': { role: 'member', canEditProfile: false }, 'second-space-editor': { role: 'admin', canEditProfile: true } },
}

const OUTSIDERS: Array<[string, string | null]> = [
  ['a signed-out visitor or podcast app', null],
  ['a signed-in person with no seat', 'passer-by'],
  ['a member of a second Space', 'second-space-member'],
  ['an editor of a second Space', 'second-space-editor'],
]
const INSIDERS: Array<[string, string]> = [
  ['a member of the Space', 'local-member'],
  ['an editor of the Space', 'studio-editor'],
]

function episodeRow(id: string, spaceId: string, showId: string, assetId: string, title: string) {
  return {
    id, space_id: spaceId, show_id: showId, loom_asset_id: assetId, media_kind: 'audio', title, slug: null,
    visibility: 'public', published_at: '2026-01-05T00:00:00Z', price: { mode: 'free' }, required_entitlement: null,
    duration_seconds: 600, sort_order: 0,
  }
}
function fileRow(id: string, name: string) {
  return {
    id, url: `https://${STORAGE}/object/public/recordings-media/sample/${name}`, mime: 'audio/mpeg', bytes: 1234,
    status: 'approved', is_protected: false, storage_bucket: 'recordings-media', storage_path: `sample/${name}`,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.current = fakeAirwavesDb()
  db.current.tables = {
    spaces: [
      { id: 'studio', slug: 'sample-studio', status: 'active', owner_profile_id: 'owner', name: 'Sample Studio' },
      { id: 'second', slug: 'second-space', status: 'active', owner_profile_id: 'second-owner', name: 'Second Space' },
    ],
    podcast_shows: [
      { id: 'show-1', space_id: 'studio', slug: 'river', title: 'River', status: 'published', feed_visibility: 'public' },
      { id: 'show-2', space_id: 'second', slug: 'harbour', title: 'Harbour', status: 'published', feed_visibility: 'public' },
    ],
    recordings: [
      episodeRow(EPISODE, 'studio', 'show-1', 'file-1', 'Morning Drift'),
      episodeRow(NEIGHBOUR, 'second', 'show-2', 'file-2', 'Evening Tide'),
    ],
    library_assets: [fileRow('file-1', 'drift.mp3'), fileRow('file-2', 'tide.mp3')],
    recording_reviews: [],
  }
  seams.profile.mockResolvedValue(null)
  seams.caps.mockImplementation(async (space: { id: string }, viewer: string | null) =>
    (viewer && SEATS[space.id]?.[viewer]) || { role: null, canEditProfile: false })
  // Both Spaces are public: any request may see an active one.
  seams.visible.mockImplementation(async (slug: string) => {
    const space = db.current.tables.spaces.find((item) => item.slug === slug && item.status === 'active')
    return space ? { id: space.id, name: space.name } : null
  })
})

const show = () => db.current.tables.podcast_shows[0]
const as = (viewer: string | null) => seams.profile.mockResolvedValue(viewer)

async function payload(id: string) {
  const response = await payloadGet(new Request(`https://frequency.example.test/api/airwaves/recordings/${id}`), { params: Promise.resolve({ id }) })
  return { body: (await response.json()) as { status: string; recording?: { src: string } }, cache: response.headers.get('cache-control') }
}
const door = (id: string) =>
  doorGet(new Request(`https://frequency.example.test/api/airwaves/media/${id}/audio.mp3`), { params: Promise.resolve({ id, file: 'audio.mp3' }) })
const feed = (spaceSlug = 'sample-studio', showSlug = 'river') =>
  feedGet(new Request(`https://frequency.example.test/podcasts/${spaceSlug}/${showSlug}/rss.xml`), { params: Promise.resolve({ spaceSlug, showSlug }) })

/** Every door, asked as one listener. `plays` is true only if a door would hand over the file. */
async function everyDoor(viewer: string | null, id = EPISODE, spaceId = 'studio', showSlug = 'river', spaceSlug = 'sample-studio') {
  as(viewer)
  const player = await payload(id)
  const file = await door(id)
  const rss = await feed(spaceSlug, showSlug)
  const page = await assembleShowFeed(spaceId, showSlug)
  const saved = viewer ? await savedEpisodes(viewer, [id]) : null
  const sitemap = await listPublicShowsBySpace([spaceId])
  return {
    player: player.body.status,
    playerSrc: player.body.recording?.src ?? null,
    door: file.status,
    doorLocation: file.headers.get('location'),
    doorText: file.status === 302 ? '' : await file.text(),
    feed: rss.status,
    feedBody: await rss.text(),
    page: page ? page.episodes.map((item) => item.recording.id) : null,
    saved: saved ? saved.map((item) => item.id) : saved,
    sitemap: (sitemap.get(spaceId) ?? []).map((item) => item.slug),
    cache: [player.cache, file.headers.get('cache-control'), rss.headers.get('cache-control')],
  }
}

function expectNothingPlays(result: Awaited<ReturnType<typeof everyDoor>>) {
  expect(result.player).toBe('missing')
  expect(result.playerSrc).toBeNull()
  expect(result.door).toBe(404)
  expect(result.doorLocation).toBeNull()
  expect(result.feed).toBe(404)
  expect(result.page).toBeNull()
  expect(result.sitemap).toEqual([])
  if (result.saved !== null) expect(result.saved).toEqual([])
  // No answer names the file's storage address or the door, and none may be kept by a cache.
  expect(JSON.stringify([result.playerSrc, result.doorLocation, result.doorText, result.feedBody])).not.toContain(STORAGE)
  expect(result.feedBody).not.toContain('/api/airwaves/media')
  expect(result.cache).toEqual(['no-store', 'no-store', 'no-store'])
}

const WITHDRAWALS: Array<[string, () => void]> = [
  ['goes back to draft', () => { show().status = 'draft' }],
  ['is archived', () => { show().status = 'archived' }],
  ['has its feed made private', () => { show().feed_visibility = 'private' }],
  ['is deleted, leaving the episode pointing at it', () => { db.current.tables.podcast_shows.shift() }],
]

describe('an episode of a show that is live', () => {
  it.each([...OUTSIDERS, ...INSIDERS])('plays for %s at every door', async (_who, viewer) => {
    const result = await everyDoor(viewer)
    expect(result.player).toBe('ok')
    expect(result.playerSrc).toBe(`/api/airwaves/media/${EPISODE}/audio.mp3`)
    expect(result.door).toBe(302)
    expect(result.feed).toBe(200)
    expect(result.feedBody).toContain(`https://frequency.example.test/api/airwaves/media/${EPISODE}/audio.mp3`)
    expect(result.feedBody).not.toContain(STORAGE)
    expect(result.page).toEqual([EPISODE])
    expect(result.sitemap).toEqual(['river'])
    if (viewer) expect(result.saved).toEqual([EPISODE])
  })
})

describe.each(WITHDRAWALS)('once the show %s', (_label, withdraw) => {
  it.each(OUTSIDERS)('nothing plays for %s, at any door, however often it is asked', async (_who, viewer) => {
    expect((await everyDoor(viewer)).door).toBe(302)
    withdraw()
    expectNothingPlays(await everyDoor(viewer))
    expectNothingPlays(await everyDoor(viewer))
    expect(db.current.signed).toHaveLength(1)
  })

  it.each(INSIDERS)('%s can still play it in the Space, but no public listing carries it', async (_who, viewer) => {
    withdraw()
    const result = await everyDoor(viewer)
    expect(result.player).toBe('ok')
    expect(result.door).toBe(302)
    expect(result.doorLocation).toContain('/sign/recordings-media/sample/drift.mp3')
    expect(result.feed).toBe(404)
    expect(result.page).toBeNull()
    expect(result.saved).toEqual([])
    expect(result.sitemap).toEqual([])
  })

  it('a member loses it on the next request after their seat is removed', async () => {
    withdraw()
    expect((await everyDoor('local-member')).door).toBe(302)
    delete SEATS.studio['local-member']
    try {
      expectNothingPlays(await everyDoor('local-member'))
    } finally {
      SEATS.studio['local-member'] = { role: 'member', canEditProfile: false }
    }
  })

  it('a signed-in person with no seat cannot rate it, and is told only that it is gone', async () => {
    withdraw()
    const result = await submitRecordingReview('passer-by', EPISODE, 5, 'Lovely')
    expect(result).toEqual({ ok: false, error: 'That recording no longer exists.' })
    expect(db.current.writes).toEqual([])
  })

  it('leaves a second Space\'s own show playing for everyone', async () => {
    withdraw()
    for (const [, viewer] of [...OUTSIDERS, ...INSIDERS]) {
      const result = await everyDoor(viewer, NEIGHBOUR, 'second', 'harbour', 'second-space')
      expect(result.player).toBe('ok')
      expect(result.door).toBe(302)
      expect(result.feed).toBe(200)
      expect(result.page).toEqual([NEIGHBOUR])
      if (viewer) expect(result.saved).toEqual([NEIGHBOUR])
    }
  })
})

describe('a show that is published again', () => {
  it.each([
    ['draft', () => { show().status = 'draft' }],
    ['archived', () => { show().status = 'archived' }],
  ] as Array<[string, () => void]>)('plays again for everyone after being %s, on the same addresses', async (_state, withdraw) => {
    as(null)
    const shared = [...(await (await feed()).text()).matchAll(/<enclosure url="([^"]+)"/g)].map((match) => match[1])[0]
    expect(shared).toBe(`https://frequency.example.test/api/airwaves/media/${EPISODE}/audio.mp3`)

    withdraw()
    for (const [, viewer] of OUTSIDERS) expectNothingPlays(await everyDoor(viewer))

    show().status = 'published'
    for (const [, viewer] of [...OUTSIDERS, ...INSIDERS]) {
      const result = await everyDoor(viewer)
      expect(result.player).toBe('ok')
      expect(result.door).toBe(302)
      expect(result.feed).toBe(200)
      expect(result.feedBody).toContain(shared)
      expect(result.page).toEqual([EPISODE])
      expect(result.sitemap).toEqual(['river'])
      if (viewer) expect(result.saved).toEqual([EPISODE])
    }
  })
})

describe('a show that cannot stand in for another', () => {
  it('does not play a draft show\'s episode because a second Space has a live show with the same address', async () => {
    show().status = 'draft'
    db.current.tables.podcast_shows[1].slug = 'river'
    as(null)
    expect((await door(EPISODE)).status).toBe(404)
    const page = await assembleShowFeed('second', 'river')
    expect(page?.episodes.map((item) => item.recording.id)).toEqual([NEIGHBOUR])
    expect(await assembleShowFeed('studio', 'river')).toBeNull()
  })

  it('does not play an episode that points at a second Space\'s live show', async () => {
    show().status = 'draft'
    db.current.tables.recordings[0].show_id = 'show-2'
    for (const [, viewer] of OUTSIDERS) {
      as(viewer)
      expect((await payload(EPISODE)).body.status).toBe('missing')
      expect((await door(EPISODE)).status).toBe(404)
      if (viewer) expect(await savedEpisodes(viewer, [EPISODE])).toEqual([])
    }
    const neighbourFeed = await (await feed('second-space', 'harbour')).text()
    expect(neighbourFeed).not.toContain(EPISODE)
    expect((await assembleShowFeed('second', 'harbour'))?.episodes.map((item) => item.recording.id)).toEqual([NEIGHBOUR])
  })
})
