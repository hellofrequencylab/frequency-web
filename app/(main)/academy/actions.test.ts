import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  caller: vi.fn(), existing: vi.fn(), spaces: vi.fn(), visible: vi.fn(), enabled: vi.fn(), templates: vi.fn(),
  access: vi.fn(), meter: vi.fn(), create: vi.fn(), remix: vi.fn(), refresh: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/spaces/managed', () => ({ listManagedSpaces: m.spaces }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: m.visible }))
// The seat and the plan are one server read now (lib/programs/program-access.ts).
vi.mock('@/lib/spaces/team-access', () => ({ getCurrentTeamAccess: m.access }))
vi.mock('@/lib/circles/templates-data', () => ({ templatesEnabled: m.enabled, getActiveTemplates: m.templates }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkSpaceCircleMeter: m.meter }))
vi.mock('@/lib/ai/vera/create-entity', () => ({ proposeAndConfirmCreate: m.create }))
vi.mock('@/lib/circles/remix', () => ({ remixTemplate: m.remix, existingProgramDraft: m.existing }))
vi.mock('next/cache', () => ({ revalidatePath: m.refresh }))

import { adoptProgram } from './actions'
import { HOUSE_PROGRAMS } from '@/lib/programs/house-programs'

const space = { slug: 'studio', id: 's' }
const starter = { id: 'template', slug: 'wildheart', name: 'Wildheart', isActive: true, ownerSpaceId: null }

beforeEach(() => {
  vi.resetAllMocks()
  m.caller.mockResolvedValue({ id: 'editor' })
  m.spaces.mockResolvedValue([space])
  m.visible.mockResolvedValue(space)
  m.access.mockResolvedValue({ actor: 'editor', space, canEditProfile: true })
  m.meter.mockResolvedValue({ ok: true })
  m.enabled.mockResolvedValue(true)
  m.templates.mockResolvedValue([starter])
  m.create.mockImplementation(async ({ commit }) => ({ data: await commit({ actorProfileId: 'editor', spaceId: 's' }) }))
  m.remix.mockResolvedValue({ slug: 'new', circleId: 'circle' })
})

describe('Academy Starter adoption', () => {
  it.each(HOUSE_PROGRAMS)('creates a private draft for $name through the governed writer', async ({ starterSlug }) => {
    m.templates.mockResolvedValue([{ ...starter, slug: starterSlug }])
    expect(await adoptProgram('studio', starterSlug)).toEqual({ href: '/circles/new/edit' })
    expect(m.access).toHaveBeenCalledWith('s', 'program')
    expect(m.meter).toHaveBeenCalledWith('s')
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ entity: 'circle', spaceId: 's' }))
    expect(m.remix).toHaveBeenCalledWith({ profileId: 'editor', templateId: 'template', program: { spaceId: 's', starterSlug, resumeOnly: false } })
    expect(m.refresh).toHaveBeenCalledWith('/spaces/studio/manage/circles')
  })
  it.each([
    ['signed out', () => m.caller.mockResolvedValue(null)],
    ['not managed', () => m.spaces.mockResolvedValue([])],
    ['unrelated Space', () => m.visible.mockResolvedValue({ id: 'elsewhere' })],
    ['read-only preview', () => m.access.mockResolvedValue({ actor: 'editor', space, canEditProfile: false })],
    ['no program access', () => m.access.mockResolvedValue(null)],
    ['a seat read for someone else', () => m.access.mockResolvedValue({ actor: 'other', space, canEditProfile: true })],
    ['capacity reached', () => m.meter.mockResolvedValue({ ok: false, error: 'At capacity' })],
    ['Starter gallery disabled', () => m.enabled.mockResolvedValue(false)],
    ['private Chapters', () => m.templates.mockResolvedValue([{ ...starter, ownerSpaceId: 'elsewhere' }])],
    ['retired', () => m.templates.mockResolvedValue([{ ...starter, isActive: false }])],
  ] as const)('refuses %s', async (_, arrange) => {
    arrange()
    expect(await adoptProgram('studio', 'wildheart')).toHaveProperty('error')
    expect(m.create).not.toHaveBeenCalled()
    expect(m.remix).not.toHaveBeenCalled()
  })
  it('allows only recovery of an existing draft at capacity', async () => {
    m.meter.mockResolvedValue({ ok: false, error: 'Full' })
    m.existing.mockResolvedValue({ id: 'unfinished' })
    expect(await adoptProgram('studio', 'wildheart')).toEqual({ href: '/circles/new/edit' })
    expect(m.remix).toHaveBeenCalledWith(expect.objectContaining({
      program: { spaceId: 's', starterSlug: 'wildheart', resumeOnly: true },
    }))
  })
  it('does not let a stale or changed approval apply to a different Space', async () => {
    m.create.mockImplementation(({ commit }) => commit({ actorProfileId: 'editor', spaceId: 'elsewhere' }))
    await expect(adoptProgram('studio', 'wildheart')).rejects.toThrow('choose your Space')
    expect(m.remix).not.toHaveBeenCalled()
  })
  it('does not accept arbitrary template slugs even from the gallery', async () => {
    m.templates.mockResolvedValue([{ ...starter, slug: 'other' }])
    expect(await adoptProgram('studio', 'other')).toHaveProperty('error')
    expect(m.create).not.toHaveBeenCalled()
  })
})
