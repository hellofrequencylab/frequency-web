import { beforeEach, expect, it, vi } from 'vitest'
import { readCampaignProviderPage } from './email-analytics'
import { campaignRecipients } from './campaign-recipients'

const m = vi.hoisted(() => ({ from: vi.fn(), provider: vi.fn(), app: vi.fn(), caller: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/spaces/email-app', () => ({ resolveEmailApp: m.app }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: vi.fn() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: m.from }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: m.provider }) }))

type Row = Record<string, unknown>
const space = { id: 's', status: 'active' }
const scope = { space_id: 's', campaign_id: 'a' }
const email = 'reader@example.test'
const joined = { ...scope, email }
let tables: Record<string, Row[]>
let blocked: string | undefined
const load = (...args: Parameters<typeof campaignRecipients> extends [string, string, string, ...infer R] ? R : never) =>
  campaignRecipients('studio', 's', 'a', ...args)

beforeEach(() => {
  blocked = undefined
  m.app.mockResolvedValue({ space })
  m.caller.mockResolvedValue({ id: 'editor' })
  tables = {
    campaigns: [{ id: 'a', space_id: 's', status: 'sent' }, { id: 'b', space_id: 'other', status: 'sent' }],
    outreach_sends: [
      { ...joined, status: 'delivered' },
      { ...joined, status: 'queued', email: 'READER@example.test' },
      { ...scope, email: 'click@example.test', status: 'sent' },
      { ...scope, email: 'failed@example.test', status: 'failed' },
      { ...scope, space_id: 'other', email: 'hidden@example.test', status: 'delivered' },
      { ...scope, campaign_id: 'b', email: 'cross@example.test', status: 'delivered' },
    ],
    space_email_events: [
      ...[null, email].map(contact_email => ({ space_id: 's', kind: 'open', contact_email, outreach_sends: joined })),
      { space_id: 's', kind: 'click', contact_email: 'wrong@example.test', outreach_sends: joined },
      { space_id: 's', kind: 'click', outreach_sends: { ...joined, campaign_id: 'b' } },
      { space_id: 's', kind: 'click', outreach_sends: { ...joined, space_id: 'other' } },
      { space_id: 'other', kind: 'click', outreach_sends: joined },
    ],
    email_events: [
      { campaign_id: 'a', event_type: 'clicked', email: 'click@example.test', payload: 'private' },
      { campaign_id: 'a', event_type: 'opened', email: 'READER@example.test' },
      { campaign_id: 'b', event_type: 'clicked', email },
    ],
  }
  const query = (name: string) => {
    let rows = tables[name]!
    const q = {
      select: () => q,
      eq: (field: string, value: string) => {
        rows = rows.filter(row => field.split('.').reduce<unknown>((r, key) => (r as Row)[key], row) === value)
        return q
      },
      in: (field: string, values: string[]) => { rows = rows.filter(r => values.includes(String(r[field]))); return q },
      maybeSingle: () => ({ data: rows[0] ?? null }),
      order: () => q,
      range: (a: number, b: number) => ({ data: rows.slice(a, b + 1), error: name === blocked ? 'unavailable' : null }),
    }
    return q
  }
  m.from.mockClear().mockImplementation((name: string) => {
    if (name === 'email_events') throw new Error('Provider data is private')
    return query(name)
  })
  m.provider.mockClear().mockImplementation((name: string) => {
    if (name !== 'email_events') throw new Error('Use the editor session')
    return query(name)
  })
})

it('lists delivery, recorded opens and clicks independently, scoped to the same send and campaign', async () => {
  expect((await load())?.counts).toEqual({ all: 3, opened: 1, delivered: 1, clicked: 1, issues: 1 })
  const opened = [{ email, status: 'delivered', opened: true, clicked: false }]
  expect((await load('opened'))?.rows).toEqual(opened)
  expect((await load('delivered'))?.rows).toEqual(opened)
  expect((await load('clicked'))?.rows).toEqual([{ email: 'click@example.test', status: 'sent', clicked: true, opened: false }])
  expect((await load('issues'))?.rows[0]?.status).toBe('failed')
  expect((await load('all', ' READER@'))?.rows).toEqual(opened)
  expect((await load('all', 'nobody'))?.rows).toEqual([])
})

it('reads past provider caps and returns only the requested page', async () => {
  tables.outreach_sends = Array.from({ length: 1001 }, (_, i) => ({ ...scope, email: String(i).padStart(4, '0') + '@example.test', status: 'sent' }))
  tables.space_email_events = []
  tables.email_events = Array.from({ length: 1001 }, (_, i) => ({
    campaign_id: 'a', email: '1000@example.test', event_type: i === 1000 ? 'opened' : 'delivered',
  }))
  const last = await load('all', '', 41)
  expect(last?.pages).toBe(41)
  expect(last?.counts).toMatchObject({ all: 1001, opened: 1 })
  expect(last?.rows).toEqual([{ email: '1000@example.test', status: 'delivered', opened: true, clicked: false }])
})

it('rejects a different Space, inactive Space, locked plan, read-only staff, signed out or revoked editor before reading', async () => {
  for (const ctx of [null, { space, readOnly: true }, { space, locked: true }, { space: { ...space, id: 'other' } }, { space: { ...space, status: 'suspended' } }]) {
    m.app.mockResolvedValueOnce(ctx)
    expect(await load()).toBeNull()
  }
  m.caller.mockResolvedValueOnce(null)
  expect(await load()).toBeNull()
  expect(m.from).not.toHaveBeenCalled()
})

it('checks campaign ownership and status before querying the ledgers and rejects partial reports', async () => {
  expect(await campaignRecipients('studio', 's', 'b')).toBeNull()
  tables.campaigns![0]!.status = 'draft'
  expect(await load()).toBeNull()
  expect(m.from.mock.calls).toEqual([['campaigns'], ['campaigns']])
  tables.campaigns![0]!.status = 'sent'
  for (blocked of ['email_events', 'outreach_sends', 'space_email_events']) expect(await load()).toBeNull()
})

it('limits provider reads to a fresh session-visible campaign, including on later pages', async () => {
  expect(await load()).not.toBeNull()
  expect(m.provider.mock.calls).toEqual([['email_events']])
  expect(m.from.mock.calls.map(([table]) => table)).toEqual(['campaigns', 'outreach_sends', 'space_email_events', 'campaigns'])
  tables.campaigns = []
  await expect(readCampaignProviderPage('studio', 's', 'a', 500, 999)).rejects.toThrow()
  expect(m.provider).toHaveBeenCalledTimes(1)
})

it('denies direct provider reads by read-only, locked, inactive or anonymous callers', async () => {
  const read = () => readCampaignProviderPage('studio', 's', 'a', 0, 499)
  for (const ctx of [null, { space, readOnly: true }, { space, locked: true }, { space: { ...space, id: 'other' } }, { space: { ...space, status: 'suspended' } }]) {
    m.app.mockResolvedValueOnce(ctx)
    await expect(read()).rejects.toThrow()
  }
  m.caller.mockResolvedValueOnce(null)
  await expect(read()).rejects.toThrow()
  expect(m.provider).not.toHaveBeenCalled()
  expect(m.from).not.toHaveBeenCalled()
})
