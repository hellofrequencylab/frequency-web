import { beforeEach, describe, expect, it, vi } from 'vitest'

// A benefit may only be NEWLY aimed at something a checkout applies. Saved ones stay editable, say plainly
// that they do nothing yet, and are never shown as a price.
const db = vi.hoisted(() => ({ saved: [] as { id: string; scope: string }[], writes: [] as string[] }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'p1', getCallerProfile: async () => null }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => ({ id: 's' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: true, role: 'admin' }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let data: unknown = table === 'space_membership_tiers' ? [{ id: 't1' }] : db.saved
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order']) q[m] = () => q
      for (const m of ['insert', 'update', 'delete']) q[m] = () => { db.writes.push(`${m} ${table}`); data = [{ id: 'new' }]; return q }
      q.then = (resolve: (r: unknown) => unknown) => Promise.resolve(resolve({ data, error: null }))
      return q
    },
  }),
}))

import type { BenefitScope, MemberBenefit } from './benefits'
import { draftEffectLine, scopeNote, scopeOptionsFor } from './benefits-form'
import { setSpaceBenefits } from './benefits-store'

const benefit = (scope: BenefitScope, id?: string): MemberBenefit => ({
  id, spaceId: 's', kind: 'percent', value: 1500, scope, label: 'Pass', maxUses: null, period: null,
  startsAt: null, endsAt: null, isActive: true, tierIds: ['t1'],
})
beforeEach(() => { db.saved = []; db.writes = [] })

describe('setSpaceBenefits', () => {
  it.each(['products', 'stays', 'guest_events', 'all'] as const)('refuses a new benefit for %s and writes nothing', async (scope) => {
    expect(await setSpaceBenefits('s', [benefit(scope)])).toMatchObject({ error: expect.stringContaining('Your events') })
    expect(db.writes).toEqual([])
  })
  it('saves a new one for your events', async () => {
    expect(await setSpaceBenefits('s', [benefit('space_events')])).not.toHaveProperty('error')
  })
  it('still saves an edit to one already aimed there, but not a move to another', async () => {
    db.saved = [{ id: 'b1', scope: 'products' }]
    expect(await setSpaceBenefits('s', [benefit('products', 'b1')])).not.toHaveProperty('error')
    expect(await setSpaceBenefits('s', [benefit('stays', 'b1')])).toHaveProperty('error')
  })
})

describe('the editor', () => {
  it('offers only what is applied, plus what the row was saved with', () => {
    expect(scopeOptionsFor('space_events').map((o) => o.value)).toEqual(['space_events'])
    expect(scopeOptionsFor('stays').map((o) => o.value)).toEqual(['space_events', 'stays'])
  })
  it('says so when a saved target does nothing, and shows no member price for it', () => {
    expect(scopeNote('space_events')).toBeNull()
    expect(scopeNote('products')).toMatch(/does not apply at checkout yet/)
    expect(scopeNote('all')).toMatch(/your events only/)
    expect(draftEffectLine({ kind: 'percent', value: '50', scope: 'products' }, ['Gold'])).toBe('Members still pay $22 for a $22 product.')
  })
})
