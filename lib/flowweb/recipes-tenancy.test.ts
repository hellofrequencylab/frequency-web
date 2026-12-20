import { beforeEach, expect, it, vi } from 'vitest'
import { RECIPES, runRecipe } from './recipes'

const requested = 'dfa9e691-a88b-4e69-ac85-334070132610'
const different = '3782d39b-c87a-44e9-bd31-e489e3c4f221'
const { from, profile } = vi.hoisted(() => ({ from: vi.fn(), profile: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('@/lib/spaces/analytics', () => ({ getSpaceProfileEvidence: profile }))

function scope(id: string) {
  return {
    select() { return this },
    eq() { return this },
    async maybeSingle() { return { data: { id, type: 'business', visibility: 'network' }, error: null } },
  }
}

beforeEach(() => { vi.resetAllMocks() })

it.each(RECIPES)('stops $id before secondary reads on a mismatched Space', async recipe => {
  from.mockReturnValueOnce(scope(different))
  expect((await runRecipe(requested, recipe.id)).ok).toBe(false)
  expect(from).toHaveBeenCalledExactlyOnceWith('spaces')
  expect(profile).not.toHaveBeenCalled()
})

it('does not include personal events if the joined Space is now the root calendar', async () => {
  from.mockReturnValueOnce(scope(requested))
  const filters = new Map<string, unknown>()
  from.mockReturnValueOnce({
    select() { return this },
    eq(column: string, value: unknown) { filters.set(column, value); return this },
    is() { return this },
    gte() { return this },
    lt() { return this },
    order() { return this },
    async limit() {
      const root = { title: 'Personal event', slug: 'personal-event',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(), time_zone: 'UTC' }
      const data = !filters.has('spaces.type') || filters.get('spaces.type') === 'root' ? [root] : []
      return { data, count: data.length, error: null }
    },
  })
  const result = await runRecipe(requested, 'local-pulse')
  expect(result).toMatchObject({ ok: true, lines: [
    'Public events starting in the next 14 days: 0.', 'Add a public event before preparing a roundup.',
  ] })
  expect(filters.get('space_id')).toBe(requested)
  expect(filters.get('spaces.type')).toBe('business')
})
