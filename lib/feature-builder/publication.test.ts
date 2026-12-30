import { expect, it, vi, beforeEach } from 'vitest'
import { needsPublicationReview, reviewedAccount, selectEventHost } from './publication'
import { applyFeature } from './apply'
import { GET } from '@/app/finish/[feature]/route'
import { NextRequest } from 'next/server'
import { finishReview, publishedProfileLink, loadPublisher } from './publication-io'

const mocks = vi.hoisted(() => ({
  create: vi.fn(), published: vi.fn(), save: vi.fn(), profile: vi.fn(), owned: vi.fn(), hold: vi.fn(),
  enabled: vi.fn(), publish: vi.fn(), clear: vi.fn(), mark: vi.fn(), saved: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/app/(main)/events/actions', () => ({ createEvent: mocks.create }))
vi.mock('@/app/(main)/settings/profile/actions', () => ({ setMySpotlightEnabled: mocks.enabled, setSpotlightPublished: mocks.publish }))
vi.mock('@/lib/launch/personal-io', () => ({ loadStoredProfile: mocks.profile, savePersonalSpotlight: mocks.save }))
vi.mock('@/lib/launch/spaces-io', () => ({ listOwnedSpaces: mocks.owned }))
vi.mock('@/lib/spotlight/data', () => ({ getPublishedSpotlight: mocks.published }))
vi.mock('@/lib/events/store', () => ({ copyBuilderCover: async () => null }))
vi.mock('@/lib/launch/handoff-io', () => ({}))
vi.mock('@/lib/launch/spotlight-io', () => ({}))
vi.mock('@/lib/entity-blocks/layout', () => ({}))
vi.mock('@/lib/sites/host', () => ({}))
vi.mock('@/lib/spaces/email-drafts', () => ({}))
vi.mock('@/lib/spaces/starter-site', () => ({}))
vi.mock('@/lib/spaces/store', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'active' }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))
vi.mock('./hold', () => ({ readFeatureHold: mocks.hold, clearFeatureHold: mocks.clear }))
vi.mock('./draft-io', () => ({ markFeatureDraftFinished: mocks.mark, readOpenFeatureDraft: mocks.saved }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { email: 'tester@example.invalid' } } }) } }),
}))

const spaces = [{ id: 'first', slug: 'studio', name: 'Studio' }, { id: 'second', slug: 'gallery', name: 'Gallery' }]
const draft = { title: 'Workshop', place: 'Online', date: '2027-02-15', day: 'MO', time: '14:00' }
const personal = { name: 'Example', line: 'A maker.' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.owned.mockResolvedValue(spaces)
  mocks.profile.mockResolvedValue({ displayName: 'Example', handle: 'example' })
  mocks.create.mockResolvedValue({ data: { slug: 'workshop' } })
  mocks.save.mockResolvedValue(true)
})

it('reviews public builders and rejects stale or missing identities', () => {
  expect(['spotlight', 'event', 'series', 'email', 'website', 'space'].filter(f => needsPublicationReview(f as Parameters<typeof needsPublicationReview>[0]))).toEqual(['spotlight', 'event', 'series'])
  const fd = new FormData()
  expect(reviewedAccount('active', fd)).toBe(false)
  fd.set('reviewedAccount', 'other')
  expect(reviewedAccount('active', fd)).toBe(false)
  expect(reviewedAccount('other', fd)).toBe(true)
})

it('keeps the draft through sign-in without publishing on read', async () => {
  mocks.hold.mockResolvedValue({ feature: 'event', draft })
  expect(await loadPublisher('active', 'event', true)).toMatchObject({ profileId: 'active', spaces, review: draft })
  expect(mocks.create).not.toHaveBeenCalled()
})

it.each(['event','series'] as const)('honors the explicitly selected older Space for %s', async feature => {
  expect(await applyFeature('active', feature, draft, 'first')).toEqual({ ok: true, liveHref: '/events/workshop' })
  const form: FormData = mocks.create.mock.calls[0][0]
  expect(form.get('scopeType')).toBe('space')
  expect(form.get('scopeId')).toBe('first')
  expect(form.get('visibility')).toBe('public')
  expect(form.has('recurrenceRule')).toBe(feature === 'series')
})

it('permits personal posts without creating or silently choosing a Space', async () => {
  expect(selectEventHost([], 'personal')).toEqual({ ok: true, space: null })
  await applyFeature('active', 'event', draft, 'personal')
  const form: FormData = mocks.create.mock.calls[0][0]
  expect(form.get('scopeType')).toBe('public')
  expect(form.has('scopeId')).toBe(false)
})

it('rejects stale, removed and missing Space selections without falling back to personal', async () => {
  mocks.owned.mockResolvedValue([spaces[1]])
  for (const destination of ['first', 'foreign', '', undefined]) {
    expect(await applyFeature('active', 'event', draft, destination)).toMatchObject({ ok: false })
  }
  expect(mocks.create).not.toHaveBeenCalled()
})

it('stops before changing the profile without a handle', async () => {
  mocks.profile.mockResolvedValue({ handle: null })
  expect(await applyFeature('active', 'spotlight', personal)).toMatchObject({ ok: false, error: expect.stringContaining('handle') })
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.publish).not.toHaveBeenCalled()
})

it('refuses a receipt for an unavailable or different public profile', async () => {
  mocks.published.mockResolvedValueOnce(null).mockResolvedValueOnce({ profile: { id: 'other', handle: 'example' } })
  expect(await publishedProfileLink('active', 'example')).toBeNull()
  expect(await applyFeature('active', 'spotlight', personal)).toMatchObject({ ok: false })
})

it('returns the URL read back through the public Spotlight reader', async () => {
  mocks.published.mockResolvedValue({ profile: { id: 'active', handle: 'example' } })
  expect(await applyFeature('active', 'spotlight', personal)).toEqual({ ok: true, liveHref: '/spotlight/example' })
  expect(mocks.publish).toHaveBeenCalledWith(true)
})

it.each(['event','series','spotlight'] as const)('returns from sign-in to review %s without posting or consuming it', async feature => {
  mocks.hold.mockResolvedValue({ feature, draft: feature === 'spotlight' ? personal : draft })
  const response = await GET(new NextRequest('http://localhost/finish/' + feature), { params: Promise.resolve({ feature }) })
  expect(response.headers.get('location')).toContain('?review=1')
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.clear).not.toHaveBeenCalled()
  expect(mocks.mark).not.toHaveBeenCalled()
})

it('leaves another tab’s newer draft in place', async () => {
  const newer = { ...draft, title: 'Another workshop' }
  mocks.hold.mockResolvedValue({ feature: 'event', draft: newer })
  mocks.saved.mockResolvedValue(newer)
  await finishReview('event', draft)
  expect(mocks.clear).not.toHaveBeenCalled()
  expect(mocks.mark).not.toHaveBeenCalled()
  await finishReview('event', newer)
  expect(mocks.clear).toHaveBeenCalledOnce()
  expect(mocks.mark).toHaveBeenCalledWith('tester@example.invalid', 'event')
})
