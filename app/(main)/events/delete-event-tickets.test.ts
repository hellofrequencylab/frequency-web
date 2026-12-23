import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4809. A delete cascades the tickets away, so it is refused while one is paid for or being paid for.
const fx = vi.hoisted(() => ({
  tickets: 0 as number | null,
  anchor: false,
  deleted: [] as string[],
  audit: vi.fn(async (_row: { action: string; detail: Record<string, unknown> }) => undefined),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'host-1' }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: async () => new Set(['event.editSettings']) }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: fx.audit }))
vi.mock('@/lib/events/deletion', async () => {
  const { LOCAL_DELETE_PLAN } = await import('@/lib/events/delete-plan')
  return {
    loadEventDeletePlan: async () => (fx.anchor ? { ...LOCAL_DELETE_PLAN, isAnchor: true, otherDates: 3, futureDates: 3 } : LOCAL_DELETE_PLAN),
    countEventTicketsHoldingMoney: async () => fx.tickets,
  }
})
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { title: 'T' }, error: null }) }) }),
  delete: () => ({ eq: async (_c: string, id: string) => { fx.deleted.push(id); return { error: null } } }),
}) }) }))
import { deleteEvent } from './admin-actions'

beforeEach(() => { fx.tickets = 0; fx.anchor = false; fx.deleted = []; fx.audit.mockClear() })

describe('deleteEvent with paid tickets', () => {
  it('deletes an event nobody has paid for', async () => {
    expect(await deleteEvent('e1', 'slug')).toEqual({})
    expect(fx.deleted).toEqual(['e1'])
  })
  it('refuses a paid event, points at Cancel, and records the refusal', async () => {
    fx.tickets = 2
    expect((await deleteEvent('e1', 'slug')).error).toMatch(/2 tickets are paid for.*Use Cancel instead, which refunds/)
    expect(fx.deleted).toEqual([])
    expect(fx.audit.mock.calls[0][0]).toMatchObject({ action: 'event.deleteRefused', detail: { reason: 'paid_tickets', tickets: 2 } })
  })
  it('refuses a whole-series delete the same way', async () => {
    fx.anchor = true
    fx.tickets = 1
    expect((await deleteEvent('e1', 'slug', 'series')).error).toMatch(/1 ticket is paid for/)
    expect(fx.deleted).toEqual([])
  })
  it('refuses when the tickets cannot be read', async () => {
    fx.tickets = null
    expect((await deleteEvent('e1', 'slug')).error).toMatch(/could not check for paid tickets/)
    expect(fx.deleted).toEqual([])
  })
})
