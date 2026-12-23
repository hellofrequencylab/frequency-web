import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4791: a staff save must keep the event's own clock, whatever zone the server runs in.
const updates: Record<string, unknown>[] = []
function builder() {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'is', 'in', 'limit']) b[m] = () => b
  b.maybeSingle = async () => ({ data: null, error: null })
  b.update = (patch: Record<string, unknown>) => { updates.push(patch); return b }
  b.then = (done: (v: unknown) => unknown) => done({ data: null, error: null })
  return b
}
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: builder }) }))
vi.mock('@/lib/auth', async (original) => ({ ...(await original<object>()), getCallerProfile: async () => ({ id: 'p1', community_role: 'janitor', web_role: 'janitor' }), getMyProfileId: async () => 'p1' }))
vi.mock('@/lib/core/load-capabilities', async (original) => ({ ...(await original<object>()), getEventCapabilities: async () => new Set(['event.editSettings']) }))

const { updateEvent } = await import('./actions')
const form = (start: string, end = '') => {
  const fd = new FormData()
  for (const [k, v] of Object.entries({ title: 'Sunrise trail walk', description: '', location: '', price: '', starts_at: start, ends_at: end })) fd.set(k, v)
  return fd
}
const zone = process.env.TZ
beforeEach(() => { updates.length = 0; return () => { process.env.TZ = zone } })

describe('staff event times', () => {
  it.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo'])('stores 7:00 AM as 7:00 AM on a %s server', async (tz) => {
    process.env.TZ = tz
    await updateEvent('e1', form('2026-12-25T07:00', '2026-12-25T08:30'))
    expect(updates[0]).toMatchObject({ starts_at: '2026-12-25T07:00:00.000Z', ends_at: '2026-12-25T08:30:00.000Z' })
  })
  it('refuses an end before the start, and a start that is not a date', async () => {
    await expect(updateEvent('e1', form('2026-12-25T07:00', '2026-12-25T06:00'))).rejects.toThrow('after the start')
    await expect(updateEvent('e1', form('soon'))).rejects.toThrow('valid date')
    expect(updates).toHaveLength(0)
  })
})
