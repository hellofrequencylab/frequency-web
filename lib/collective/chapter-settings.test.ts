import { beforeEach, expect, it, vi } from 'vitest'
import type { Space } from '@/lib/spaces/types'

const fixtures = vi.hoisted(() => ({ membership: vi.fn(), parent: vi.fn(), read: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/spaces/store', () => ({ getPublicSpaceBySlugOrThrow: fixtures.read }))
vi.mock('@/lib/spaces/membership', () => ({ readSpaceMembershipFresh: fixtures.membership }))
vi.mock('./network-tools-store', () => ({ readToolsSpace: fixtures.parent }))
import { chapterSiteRecords, localChapterSiteRecord } from './chapter-settings'

const make = (id: string, changes: Partial<Space>) => ({
  id, slug: id, type: 'business', status: 'active', ownerProfileId: 'owner', plan: 'free', parentId: 'parent', preferences: {}, ...changes,
}) as Space
const parent = make('parent', { plan: 'network', parentId: null, brandAccent: '#11AA33', preferences: {
  siteFooter: { blurb: 'Local Member' }, pages: [{ slug: 'about', label: 'About' }],
  pageDocs: { about: { content: [{ type: 'Text', props: { id: 'private-identifier' } }] } },
} })
const north = make('north', { brandAccent: '#22BB33', preferences: { siteFooter: { blurb: 'North only' } } })
const south = make('south', {})
const sites = new Map([parent, north, south].map(site => [site.slug, site]))
beforeEach(() => {
  vi.resetAllMocks()
  fixtures.parent.mockResolvedValue({ id: 'parent', slug: 'parent', owner_profile_id: 'owner', parent_id: null, plan: 'network', status: 'active' })
  fixtures.read.mockImplementation(async (slug: string) => sites.get(slug))
  fixtures.membership.mockImplementation(async (id: string) => id === 'north' ? { status: 'active', role: 'admin' } : null)
})

it('shows only the effective origins, preserves local choices and updates inheriting siblings', async () => {
  const previous = await chapterSiteRecords(parent, [north, south])
  expect(previous.north).toContain('This location sets its accent, footer.')
  expect(previous.south).toContain('The Network supplies the accent, footer.')
  expect(previous.north).toContain('1 additional page comes from the Network.')
  expect(JSON.stringify(previous)).not.toMatch(/Local Member|private-identifier|North only|#11AA33/)
  fixtures.read.mockResolvedValueOnce({ ...parent, preferences: { siteStyle: { theme: 'network' } } })
  const changed = await chapterSiteRecords(parent, [north, south])
  expect(changed.north).toContain('This location sets its accent, footer.')
  expect(changed.south).toBe('The Network supplies the accent, site style.')
  expect(south.preferences).toEqual({})
})

it('permits the owner or current local leader alone, denying siblings, removed leaders and transfers', async () => {
  expect(await localChapterSiteRecord(south, 'owner')).toContain('The Network')
  expect(await localChapterSiteRecord(north, 'local')).toContain('This location')
  expect(await localChapterSiteRecord(south, 'local')).toBeNull()
  fixtures.membership.mockResolvedValueOnce({ role: 'viewer', status: 'active' })
  expect(await localChapterSiteRecord(north, 'local')).toBeNull()
  fixtures.parent.mockResolvedValueOnce({ ...parent, owner_profile_id: 'another' })
  expect(await localChapterSiteRecord(north, 'local')).toBeNull()
  expect(await localChapterSiteRecord(north, null)).toBeNull()
})

it('withholds stale site records after detachment or a private parent', async () => {
  fixtures.read.mockResolvedValueOnce(parent).mockResolvedValueOnce({ ...north, parentId: null })
  expect((await chapterSiteRecords(parent, [north])).north).toContain('could not be verified')
  fixtures.read.mockResolvedValueOnce(null)
  expect((await chapterSiteRecords(parent, [south])).south).toContain('could not be verified')
})
