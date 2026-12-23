import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4813. The audience for an event update was read in one request with the error dropped, so a
// Circle past 1,000 members lost the rest, and a failed read reported a send that never happened.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, broken: '' as string, biggestPart: 0 }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from(table: string) {
    const tests: Array<(r: Row) => boolean> = []
    let single = false, cap = 1000
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'order']) q[m] = () => q
    q.limit = (n: number) => { cap = Math.min(n, 1000); return q }
    q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
    q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
    q.gt = (k: string, v: string) => { tests.push((r) => String(r[k]) > v); return q }
    q.in = (k: string, v: unknown[]) => { if (k === 'id') fx.biggestPart = Math.max(fx.biggestPart, v.length); tests.push((r) => v.includes(r[k])); return q }
    q.maybeSingle = () => { single = true; return q }
    q.then = (resolve: (v: unknown) => void) => {
      if (fx.broken === table) return resolve({ data: null, error: { message: 'down' } })
      const rows = (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
      return resolve({ data: single ? rows[0] ?? null : rows.slice(0, cap), error: null })
    }
    return q
  },
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.test` } } }) } },
}) }))
const mail = vi.hoisted(() => ({ sent: 0 }))
vi.mock('@/lib/email', () => ({ sendEventUpdateEmail: async () => { mail.sent++ } }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/comms/sms', () => ({ sendSms: vi.fn(), isSmsProvisioned: () => false }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: vi.fn() }))

const { resolveEventDispatchAudience } = await import('./dispatch-audience')
const { fanOutEventEmail } = await import('./dispatch')
const pad = (n: number) => String(n).padStart(5, '0')

beforeEach(() => {
  fx.broken = ''
  fx.biggestPart = 0
  mail.sent = 0
  fx.tables = {
    events: [{ id: 'e', title: 'Potluck', slug: 'potluck', scope_type: 'circle', scope_id: 'c' }],
    event_rsvps: [{ id: 'r1', event_id: 'e', profile_id: 'p00001', status: 'going', muted: false }],
    memberships: Array.from({ length: 1300 }, (_, i) => ({ id: `m${pad(i)}`, circle_id: 'c', status: 'active', profile_id: `p${pad(i)}` })),
    profiles: Array.from({ length: 1300 }, (_, i) => ({ id: `p${pad(i)}`, display_name: 'A guest', auth_user_id: `u${pad(i)}` })),
  }
})

describe('who an event update goes to', () => {
  it('is everyone in a Circle past one page, once each', async () => {
    expect(await resolveEventDispatchAudience('e')).toHaveLength(1300)
  })
  it('emails all of them, asking for their profiles in parts', async () => {
    expect(await fanOutEventEmail('e', null, 'Bring a dish')).toBe(1300)
    expect(fx.biggestPart).toBeLessThanOrEqual(200)
  })
  it.each(['event_rsvps', 'memberships', 'events', 'profiles'])('sends nothing and says so when %s cannot be read', async (table) => {
    fx.broken = table
    await expect(fanOutEventEmail('e', null, 'Bring a dish')).rejects.toThrow('could not be read in full')
    expect(mail.sent).toBe(0)
  })
  it('leaves out someone the host has not let in yet (LIVE-4707)', async () => {
    fx.tables.memberships = []
    fx.tables.event_rsvps.push({ id: 'r2', event_id: 'e', profile_id: 'asked', status: 'going', approval_status: 'pending', muted: false })
    expect(await resolveEventDispatchAudience('e')).toEqual(['p00001'])
  })
  it('a caller that is only listing people still gets the half that loaded', async () => {
    fx.broken = 'memberships'
    expect(await resolveEventDispatchAudience('e')).toEqual(['p00001'])
  })
})
