import { describe, it, expect, vi, beforeEach } from 'vitest'

// WHO MAY BUILD AND EDIT A SPACE'S JOURNEYS, ASKED ON THE SERVER EVERY TIME. Two Spaces, one
// Journey in Sample Studio. An editor of Sample Studio is admitted; an editor of the other Space
// is refused; and an editor whose role is taken away is refused on the very next call, with no
// role carried over from the browser or an earlier answer.
//
// The REAL canEditJourney, getSpaceCapabilities, createJourneyDraftAction and the Space role
// ladder run here. Mocked: sign-in, the membership table read, the plan
// row reads and the writes. No database: the rule under test is application code.

const STUDIO = { id: 'space-studio', slug: 'sample-studio', ownerProfileId: 'studio-owner' }
const OTHER = { id: 'space-other', slug: 'other-space', ownerProfileId: 'other-owner' }

const m = vi.hoisted(() => ({
  caller: null as { id: string } | null,
  /** `${spaceId}:${profileId}` -> membership. The only place a role lives. */
  members: new Map<string, { role: string; status: string }>(),
  enabled: true,
  planAuthor: 'studio-owner',
  planSpace: 'space-studio',
  createPlan: vi.fn(async (input: { spaceId: string | null }) => ({ id: 'plan-new', slug: 'new-journey', space_id: input.spaceId })),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => m.caller, getMyProfileId: async () => m.caller?.id ?? null, isPlatformStaff: async () => false }))
vi.mock('@/lib/core/load-capabilities', () => ({ getGlobalCapabilities: async () => new Set<string>(), canCreate: async () => true }))
vi.mock('@/lib/spaces/membership', async () => {
  const core = await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core')
  return {
    ...core,
    readSpaceMembershipFresh: async (space: string, actor: string) => m.members.get(space + ':' + actor) ?? null,
    getSpaceMembership: async (spaceId: string, profileId: string) => {
      const row = m.members.get(`${spaceId}:${profileId}`)
      return row ? { spaceId, profileId, ...row } : null
    },
  }
})
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const space = [STUDIO, OTHER].find((s) => s.id === id)
    return space ? { ...space, status: 'active', entitlements: { journeys: m.enabled } } : null
  },
  getVisibleSpaceBySlug: async (slug: string) => [STUDIO, OTHER].find((s) => s.slug === slug) ?? null,
  loadRootSpaceId: async () => 'space-root',
}))
vi.mock('@/lib/journey-plans', () => ({
  planAuthorId: async () => m.planAuthor,
  planSpaceId: async () => m.planSpace,
  createPlan: m.createPlan,
  normalizeJourneyMeeting: () => null,
}))
vi.mock('@/lib/ai/vera/create-entity', () => ({
  proposeAndConfirmCreate: async (input: { commit: () => Promise<unknown> }) => ({ data: await input.commit() }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) }))
vi.mock('@/lib/calendar/plans-store', () => ({ getSpacePlan: async () => null, transitionSpacePlanRows: async () => ({}) }))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() }, briefError: () => '' }))
vi.mock('@/lib/journeys/templates', () => ({ getTemplate: vi.fn(), templateToBlocks: vi.fn(), MASTER_FRAMEWORK: {}, masterFrameworkToBlocks: vi.fn() }))
vi.mock('@/lib/journeys/compose', () => ({ pillarIdsBySlug: vi.fn() }))
vi.mock('@/lib/ai/writing-coaching', () => ({ WRITING_COACHING_FALLBACK: [] }))
vi.mock('@/lib/studio/kernel/fidelity', () => ({ normalizeSeedFidelity: vi.fn() }))
vi.mock('@/lib/ai/journey-spark', () => ({ draftJourneySpark: vi.fn() }))
vi.mock('@/lib/importer/moods', () => ({ isSeedMood: () => false, moodToAccent: () => null }))
vi.mock('@/lib/journeys/extract-text', () => ({ extractOverviewText: vi.fn() }))

import { canEditJourney } from '@/lib/journeys/authoring'
import { createJourneyDraftAction } from './create-actions'

const editorOf = (spaceId: string, profileId: string) => m.members.set(`${spaceId}:${profileId}`, { role: 'editor', status: 'active' })

beforeEach(() => {
  m.enabled = true
  m.members.clear()
  m.caller = null
  m.planAuthor = 'studio-owner'
  m.planSpace = STUDIO.id
  m.createPlan.mockClear()
  m.redirect.mockClear()
})

describe("editing a Space's Journey", () => {
  it('admits an editor of the Space that owns it', async () => {
    editorOf(STUDIO.id, 'studio-editor')
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(true)
  })

  it('refuses an editor of another Space', async () => {
    editorOf(OTHER.id, 'other-editor')
    expect(await canEditJourney('plan-1', 'other-editor')).toBe(false)
  })

  it('refuses the owner of another Space', async () => {
    expect(await canEditJourney('plan-1', OTHER.ownerProfileId)).toBe(false)
  })

  it('refuses an editor on the next call after the role is removed', async () => {
    editorOf(STUDIO.id, 'studio-editor')
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(true)
    m.members.delete(`${STUDIO.id}:studio-editor`)
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(false)
  })

  it('refuses a suspended editor and one lowered to viewer', async () => {
    m.members.set(`${STUDIO.id}:studio-editor`, { role: 'editor', status: 'suspended' })
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(false)
    m.members.set(`${STUDIO.id}:studio-editor`, { role: 'viewer', status: 'active' })
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(false)
  })

  it("gives a Space editor no way into a person's own Journey", async () => {
    m.planSpace = 'space-root'
    m.planAuthor = 'local-member'
    editorOf(STUDIO.id, 'studio-editor')
    expect(await canEditJourney('plan-1', 'studio-editor')).toBe(false)
    expect(await canEditJourney('plan-1', 'local-member')).toBe(true)
  })
})

describe('creating a Journey', () => {
  it('creates a personal draft for a signed-in member, stamped to no Space', async () => {
    m.caller = { id: 'local-member' }
    await expect(createJourneyDraftAction('Morning pages')).rejects.toThrow('REDIRECT /journeys/new-journey/edit')
    expect(m.createPlan).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'local-member', spaceId: null }))
  })

  it('creates a draft under the Space for one of its editors', async () => {
    m.caller = { id: 'studio-editor' }
    editorOf(STUDIO.id, 'studio-editor')
    await expect(createJourneyDraftAction('Studio basics', STUDIO.slug)).rejects.toThrow('REDIRECT /journeys/new-journey/edit')
    expect(m.createPlan).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'studio-editor', spaceId: STUDIO.id }))
  })

  it('cannot bypass the Journeys switch with an active editor seat', async () => {
    m.caller = { id: 'studio-editor' }
    editorOf(STUDIO.id, 'studio-editor')
    m.enabled = false
    await expect(createJourneyDraftAction('Paused', STUDIO.slug)).rejects.toThrow(`REDIRECT /spaces/${STUDIO.slug}/journeys`)
    expect(m.createPlan).not.toHaveBeenCalled()
  })

  it('writes nothing for an editor of another Space', async () => {
    m.caller = { id: 'other-editor' }
    editorOf(OTHER.id, 'other-editor')
    await expect(createJourneyDraftAction('Not mine', STUDIO.slug)).rejects.toThrow(`REDIRECT /spaces/${STUDIO.slug}/journeys`)
    expect(m.createPlan).not.toHaveBeenCalled()
  })

  it('writes nothing for an editor whose role was removed', async () => {
    m.caller = { id: 'studio-editor' }
    await expect(createJourneyDraftAction('Too late', STUDIO.slug)).rejects.toThrow(`REDIRECT /spaces/${STUDIO.slug}/journeys`)
    expect(m.createPlan).not.toHaveBeenCalled()
  })

  it('writes nothing when signed out', async () => {
    await expect(createJourneyDraftAction('Anyone')).rejects.toThrow('REDIRECT /journeys')
    expect(m.createPlan).not.toHaveBeenCalled()
  })
})
