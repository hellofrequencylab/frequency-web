import { beforeEach, describe, expect, it, vi } from 'vitest'

// RECOVERY AND RACES around a Space campaign, run against one in-memory row that honours every filter a
// write carries. The rule in each case: a campaign that is going out or has gone out is never put back on
// the schedule, and a send that dies is left where the scheduled-send cron can finish it.

type Row = Record<string, unknown> & { id: string; space_id: string; status: string }
const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  beforeWrite: null as null | (() => void),
  canEdit: true,
  seam: null as null | (() => Promise<unknown>),
  ledger: [] as { contact_id: string | null; email: string }[],
  ledgerFails: false,
  mailed: [] as string[][],
}))

function table(name: string) {
  const tests: ((r: Record<string, unknown>) => boolean)[] = []
  let patch: Record<string, unknown> | null = null
  const run = () => {
    if (name === 'outreach_sends') {
      return state.ledgerFails ? { data: null, error: { message: 'down' } } : { data: state.ledger, error: null }
    }
    if (patch) {
      state.beforeWrite?.()
      state.beforeWrite = null
    }
    const hit = state.rows.filter((r) => tests.every((t) => t(r)))
    if (patch) for (const r of hit) Object.assign(r, patch)
    return { data: hit.map((r) => ({ ...r })), error: null }
  }
  const api: Record<string, unknown> = {
    select: () => api,
    update: (p: Record<string, unknown>) => ((patch = p), api),
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    neq: () => api,
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), api),
    lt: (c: string, v: string) => (tests.push((r) => typeof r[c] === 'string' && (r[c] as string) < v), api),
    range: () => Promise.resolve(run()),
    maybeSingle: () => {
      const { data, error } = run()
      return Promise.resolve({ data: (data as unknown[] | null)?.[0] ?? null, error })
    },
    then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: table }) }))
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => 'editor-1',
  getCallerProfile: async () => ({ id: 'editor-1', webRole: 'none' }),
  getCachedUser: async () => null,
}))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => ({ id, slug: 'studio', name: 'Studio', status: 'active', plan: 'free' }),
  loadRootSpaceId: async () => 'root',
}))
vi.mock('@/lib/spaces/entitlements', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/entitlements')>()),
  getSpaceCapabilities: async () => ({ canEditProfile: state.canEdit, role: 'admin' }),
}))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkCampaignMonthMeter: async () => ({ ok: true }) }))
vi.mock('@/lib/spaces/space-events', () => ({ scheduleSpaceEvent: () => {} }))
const people = [
  { contactId: 'c1', email: 'a@example.test' },
  { contactId: 'c2', email: 'b@example.test' },
]
vi.mock('@/lib/spaces/audiences', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/audiences')>()),
  resolveAudiencePlan: async () => ({ recipients: people, topic: 'marketing' }),
  resolveAudience: async () => people,
}))
vi.mock('@/lib/spaces/email', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/email')>()),
  sendSpaceCampaign: async (_space: string, input: { recipients: { email: string }[] }) => {
    state.mailed.push(input.recipients.map((r) => r.email))
    return state.seam ? state.seam() : { data: { sent: input.recipients.length, suppressed: 0, failed: 0 } }
  },
}))

import {
  cancelScheduledSpaceCampaign,
  loadEditableSpaceCampaign,
  scheduleSpaceCampaign,
  sendSpaceCampaign,
  updateSpaceCampaign,
} from './campaigns'
import { sendSpaceEmailDraft } from './email-drafts'

const LATER = new Date(Date.now() + 86_400_000).toISOString()
function seed(over: Partial<Row> = {}): Row {
  const row = {
    id: 'camp-1', space_id: 'space-A', subject: 'Spring', body: 'Come along.', status: 'draft', topic: 'marketing',
    scheduled_for: null, audience_filter: null, sending_started_at: null, sent_at: null, block_json: null, ...over,
  } as Row
  state.rows = [row]
  return row
}

beforeEach(() => {
  state.rows = []
  state.beforeWrite = null
  state.canEdit = true
  state.seam = null
  state.ledger = []
  state.ledgerFails = false
  state.mailed = []
})

describe('a write that loses the race to a send', () => {
  it.each(['sending', 'sent'])('scheduling never puts a %s campaign back on the schedule', async (status) => {
    const row = seed()
    state.beforeWrite = () => { row.status = status }
    expect(await scheduleSpaceCampaign('space-A', row.id, LATER)).toEqual({
      error: 'This campaign is going out or has already gone out. It cannot be scheduled.',
    })
    expect(row).toMatchObject({ status, scheduled_for: null })
  })

  it('editing never changes a campaign that started going out', async () => {
    const row = seed()
    state.beforeWrite = () => { row.status = 'sending' }
    expect(await updateSpaceCampaign('space-A', row.id, { body: 'Changed' })).toHaveProperty('error')
    expect(row.body).toBe('Come along.')
  })

  it('a cancel that arrives after the send started says so and leaves the send alone', async () => {
    const row = seed({ status: 'scheduled', scheduled_for: LATER })
    state.beforeWrite = () => { row.status = 'sending' }
    expect(await cancelScheduledSpaceCampaign('space-A', row.id)).toHaveProperty('error')
    expect(row.status).toBe('sending')
  })
})

describe('canceling and reopening', () => {
  it('a canceled send is a draft with no send time and its audience kept', async () => {
    const row = seed({ status: 'scheduled', scheduled_for: LATER, audience_filter: { tag: 'yoga' } })
    expect(await cancelScheduledSpaceCampaign('space-A', row.id)).not.toHaveProperty('error')
    expect(row).toMatchObject({ status: 'draft', scheduled_for: null })
    expect((await loadEditableSpaceCampaign('space-A', row.id))?.filter).toEqual({ tag: 'yoga' })
  })

  it('someone who cannot edit, or another Space, can neither cancel nor open it', async () => {
    const row = seed({ status: 'scheduled', scheduled_for: LATER })
    expect(await cancelScheduledSpaceCampaign('space-B', row.id)).toEqual({ error: 'Campaign not found.' })
    state.canEdit = false
    expect(await cancelScheduledSpaceCampaign('space-A', row.id)).toHaveProperty('error')
    row.status = 'draft'
    expect(await loadEditableSpaceCampaign('space-A', row.id)).toBeNull()
    expect(row.scheduled_for).toBe(LATER)
  })

  it.each(['scheduled', 'sending', 'sent'])('a %s campaign does not open for editing', async (status) => {
    seed({ status })
    expect(await loadEditableSpaceCampaign('space-A', 'camp-1')).toBeNull()
  })
})

describe('a Send now that dies part way', () => {
  it('holds the chosen audience and a due time while it runs, so the cron can finish it', async () => {
    const row = seed()
    let during: Record<string, unknown> = {}
    state.seam = async () => {
      during = { ...row }
      return { data: { sent: 2, suppressed: 0, failed: 0 } }
    }
    await sendSpaceCampaign('space-A', row.id, { tag: 'yoga' })
    expect(during).toMatchObject({ status: 'sending', audience_filter: { tag: 'yoga' } })
    expect(Date.parse(during.scheduled_for as string)).toBeLessThanOrEqual(Date.now())
  })

  it('a refused send puts the old schedule and audience back', async () => {
    const row = seed({ status: 'scheduled', scheduled_for: LATER, audience_filter: { tag: 'yoga' } })
    state.seam = async () => ({ error: 'Email is turned off for this space.' })
    await sendSpaceCampaign('space-A', row.id, {})
    expect(row).toMatchObject({ status: 'scheduled', scheduled_for: LATER, audience_filter: { tag: 'yoga' } })
  })
})

describe('a designed email whose send died', () => {
  const stale = new Date(Date.now() - 60 * 60_000).toISOString()

  it('can be sent again, only to the people it had not reached', async () => {
    const row = seed({ status: 'sending', sending_started_at: stale })
    state.ledger = [{ contact_id: 'c1', email: 'a@example.test' }]
    expect(await sendSpaceEmailDraft('space-A', row.id)).toEqual({ data: { recipientCount: 2 } })
    expect(state.mailed).toEqual([['b@example.test']])
    expect(row.status).toBe('sent')
  })

  it('two people pressing Send again still mail the rest once', async () => {
    const row = seed({ status: 'sending', sending_started_at: stale })
    await Promise.all([sendSpaceEmailDraft('space-A', row.id), sendSpaceEmailDraft('space-A', row.id)])
    expect(state.mailed).toHaveLength(1)
  })

  it('sends nothing when the ledger cannot be read, and stays retryable', async () => {
    const row = seed({ status: 'sending', sending_started_at: stale })
    state.ledgerFails = true
    expect(await sendSpaceEmailDraft('space-A', row.id)).toHaveProperty('error')
    expect(state.mailed).toEqual([])
    state.ledgerFails = false
    state.ledger = [{ contact_id: 'c1', email: 'a@example.test' }]
    await sendSpaceEmailDraft('space-A', row.id)
    expect(state.mailed).toEqual([['b@example.test']])
  })

  it('a send still inside its lease is left alone', async () => {
    const row = seed({ status: 'sending', sending_started_at: new Date().toISOString() })
    expect(await sendSpaceEmailDraft('space-A', row.id)).toHaveProperty('error')
    expect(state.mailed).toEqual([])
  })
})
