import { beforeEach, expect, it, vi } from 'vitest'

// The host-Space email lane of an event broadcast: who each address is, and what a refused send leaves.
type Row = Record<string, unknown>
const m = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, longest: 0, send: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'host' }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: async () => new Set(['event.editSettings']) }))
vi.mock('@/lib/events/crm-access', () => ({ loadEventCrmAccess: async () => ({ canMessage: true }), resolveReinviteTarget: vi.fn(), eventCrmLockedError: () => 'locked' }))
vi.mock('@/lib/events/host-space', () => ({ resolveHostingSpaceIdFromRow: async () => 'space' }))
vi.mock('@/lib/email', () => ({ sendEventUpdateEmail: vi.fn(), sendGuestEventUpdateEmail: vi.fn() }))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: vi.fn() }))
vi.mock('@/lib/events/dispatch', () => ({ composeEventDispatch: vi.fn(), describeDispatchOutcome: vi.fn() }))
vi.mock('@/lib/events/broadcast-audience', () => ({
  resolveEventBroadcastReach: async () => ({ profileIds: m.tables.people.map((p) => p.id), guestEmails: [] }), guestEmailsNotHeldByMembers: (g: string[]) => g,
}))
vi.mock('@/lib/comms/bulk-dm', () => ({ sendBulkDm: vi.fn(), resolveDmRecipients: async () => new Map(m.tables.people.map((p) => [p.id, { displayName: 'P', email: p.email }])) }))
vi.mock('@/lib/spaces/email', () => ({ sendSpaceCampaignSystem: m.send }))
vi.mock('@/lib/spaces/campaigns', () => ({ renderCampaignHtml: (b: string) => b }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  const rows = (m.tables[table] ??= [])
  const tests: ((r: Row) => boolean)[] = []
  let act = (hit: Row[]): Row[] => hit
  const run = () => ({ data: act(rows.filter((r) => tests.every((t) => t(r)))).slice(0, 1000), error: null })
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => { m.longest = Math.max(m.longest, v.length); tests.push((r) => v.includes(r[k])); return q },
    insert: (made: Row[]) => { act = () => { const row = { id: 'camp', ...made[0] }; rows.push(row); return [row] }; return q },
    update: (patch: Row) => { act = (hit) => { hit.forEach((r) => Object.assign(r, patch)); return hit }; return q },
    delete: () => { act = (hit) => { hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return hit }; return q },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  }
  return q
} }) }))
import { sendEventBroadcast } from './broadcast-actions'

const people = Array.from({ length: 450 }, (_, n) => ({ id: `p${n}`, email: `m${n}@x.test` }))
const send = async () => {
  const res = await sendEventBroadcast('picnic', { segments: ['attendees'], channels: ['email'], subject: 'Hi', body: 'Rain plan' } as never)
  if ('error' in res) throw new Error(res.error)
  return res.data.results[0]
}
beforeEach(() => {
  m.longest = 0
  m.send.mockReset().mockResolvedValue({ data: { sent: 450, suppressed: 0, failed: 0 } })
  m.tables = {
    people, events: [{ id: 'e', slug: 'picnic', title: 'Picnic', space_id: 'space', host_space_id: null }], campaigns: [], outreach_sends: [],
    contacts: people.map((p, n) => ({ id: `c${n}`, email: p.email, space_id: 'space' })),
  }
})

it('knows every guest as the contact they are, however long the list (LIVE-4819)', async () => {
  expect((await send()).ok).toBe(true)
  expect(m.longest).toBeLessThanOrEqual(200)
  const { recipients } = m.send.mock.calls[0][1] as { recipients: { contactId?: string }[] }
  expect(recipients.filter((r) => r.contactId)).toHaveLength(450)
  expect(m.tables.campaigns).toMatchObject([{ status: 'sent', recipient_count: 450 }])
})

it('leaves no draft behind when the send is refused, and touches no other draft (LIVE-4820)', async () => {
  m.tables.campaigns = [{ id: 'mine', space_id: 'space', status: 'draft' }]
  m.send.mockResolvedValue({ error: 'Email is turned off for this space.' })
  expect(await send()).toEqual({ channel: 'email', ok: false, detail: 'Email is turned off for this space.' })
  expect(m.tables.campaigns.map((c) => c.id)).toEqual(['mine'])
})

it('keeps the campaign as the record when some of the mail failed', async () => {
  m.send.mockResolvedValue({ data: { sent: 0, suppressed: 0, failed: 450 } })
  expect((await send()).ok).toBe(false)
  expect(m.tables.campaigns).toHaveLength(1)
})
