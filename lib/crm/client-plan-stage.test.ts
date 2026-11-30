import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1405: a client Plan starts at Setup, and still starts while the stage migration is on its way.

const DEAL = '11111111-1111-4111-8111-111111111111'
const ACTOR = '22222222-2222-4222-8222-222222222222'
const SPACE = '33333333-3333-4333-8333-333333333333'

const inserts: Record<string, unknown>[] = []
let refuseClientStage = false

function table(name: string) {
  return {
    select: () => ({
      eq: () => ({
        is: () => ({ limit: async () => ({ data: [], error: null }) }),
        maybeSingle: async () =>
          name === 'crm_deals'
            ? { data: { id: DEAL, title: 'Founding Year', contact_name: 'Awesome Possum', contact_id: null, space_id: SPACE, owner_id: null }, error: null }
            : { data: { slug: 'meld' }, error: null },
      }),
    }),
    insert: (row: Record<string, unknown>) => ({
      select: async () => {
        inserts.push(row)
        if (refuseClientStage && typeof row.stage === 'string' && row.stage.startsWith('client_')) {
          return { data: null, error: { code: '23514', message: 'violates check constraint "space_plans_stage_check"' } }
        }
        return { data: [{ id: 'plan-1', title: row.title, space_id: SPACE }], error: null }
      },
    }),
  }
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: table }) }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://example.com' }))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }))

const { openClientPlanForDeal } = await import('./client-plan')

beforeEach(() => {
  inserts.length = 0
  refuseClientStage = false
})

describe('starting a client Plan', () => {
  it('starts it at the client stage Setup, never the event stage', async () => {
    const res = await openClientPlanForDeal({ dealId: DEAL, actorProfileId: ACTOR })
    expect('data' in res && res.data.created).toBe(true)
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({ stage: 'client_setup', target_kind: 'client' })
  })

  it('still starts it on the column default when the stage check is not widened yet', async () => {
    refuseClientStage = true
    const res = await openClientPlanForDeal({ dealId: DEAL, actorProfileId: ACTOR })
    expect('data' in res && res.data.planId).toBe('plan-1')
    expect(inserts).toHaveLength(2)
    expect(inserts[1]).not.toHaveProperty('stage')
  })
})
