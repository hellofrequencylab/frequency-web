import { describe, it, expect, beforeEach, vi } from 'vitest'

// PER-SPACE CAMPAIGNS (ENTITY-SPACES-BUILD §C Phase 3). What is locked here, all network-free (the
// supabase admin client + auth + store + capability seam + the audience resolver are mocked):
//   1. PURE validation: subject/body normalization + caps; status coercion fails closed to 'draft';
//      a past / unparseable schedule time fails closed to null.
//   2. PERMISSION GATING on the actions: create / update / schedule / send require canEditProfile
//      (anonymous + non-editor are rejected, nothing is written). list is gated too (or a janitor
//      staff preview).
//   3. CROSS-SPACE ISOLATION: list filters space_id (Space A never sees Space B's campaigns); a
//      single-campaign read is pinned to space_id, so a cross-space id resolves to "not found" and
//      cannot be edited / scheduled / sent.
//   4. SEND placeholder: a valid, ready campaign with recipients returns the "being connected"
//      message (this build does not send); an empty audience / empty campaign is rejected first.

// ── Mock the caller identity + Space resolver + capability seam (toggled per test) ──────────────
let currentProfileId: string | null = 'editor-0000-4000-a000-0000000edit'
let currentWebRole: 'none' | 'admin' | 'janitor' = 'none'
const testMail = vi.hoisted(() => ({ queued: [] as { to: string; subject: string; html: string }[] }))
vi.mock('@/lib/email', () => ({
  enqueueEmail: async (m: { to: string; subject: string; html: string }) => { testMail.queued.push(m) },
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/auth', () => ({
  getCachedUser: async () => ({ id: 'user-1', email: 'owner@example.test' }),
  getMyProfileId: async () => currentProfileId,
  getCallerProfile: async () =>
    currentProfileId ? { id: currentProfileId, webRole: currentWebRole } : null,
}))

let resolvedSpace: { id: string; slug: string; ownerProfileId?: string | null } | null = {
  id: 'space-A',
  slug: 'river-studio',
  ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
}
vi.mock('./store', () => ({
  getSpaceById: async () => resolvedSpace,
}))

let canEdit = true
vi.mock('./entitlements', () => ({
  getSpaceCapabilities: async () => ({
    isOwner: canEdit,
    isAdmin: canEdit,
    role: canEdit ? 'admin' : null,
    canEditProfile: canEdit,
    canManageMembers: canEdit,
    canInvite: canEdit,
  }),
}))

// The audience resolver is its own unit (audiences.test.ts + member-segment-audience.test.ts); here we
// just control what a send resolves to, so sendSpaceCampaign's gating + validation is what's under test.
// LIVE-293: the surface calls resolveAudiencePlan, which hands back the recipients AND the topic the
// audience forces. `plannedTopic` stands in for that decision so the arm below can prove the surface
// passes the RESOLVER's topic to the seam and never re-derives one from the campaign row.
let audience: { contactId: string; email: string }[] = [{ contactId: 'c1', email: 'a@x.com' }]
let plannedTopic = 'marketing'
// Runs while the audience resolves, after the status read and before the claim: the window a second
// tab or the scheduled-send cron lands in (LIVE-2329).
let duringResolve: (() => void) | null = null
vi.mock('./audiences', () => ({
  resolveAudiencePlan: async () => {
    duringResolve?.()
    return { recipients: audience, topic: plannedTopic }
  },
}))

// The send seam (@/lib/spaces/email) is its own unit (email.test.ts); mock it so this surface test is
// isolated and never runs a real send. A success returns {sent} that the surface maps to recipientCount.
const seamSends: { topic?: string }[] = []
let seamResult: { data: { sent: number; suppressed: number; failed: number } } | { error: string } = {
  data: { sent: 3, suppressed: 0, failed: 0 },
}
vi.mock('@/lib/spaces/email', () => ({
  sendSpaceCampaign: async (_spaceId: string, input: { topic?: string }) => {
    seamSends.push({ topic: input.topic })
    await new Promise((r) => setTimeout(r, 5))
    return seamResult
  },
  SPACE_UNSUBSCRIBE_PLACEHOLDER: '%%SPACE_UNSUBSCRIBE_URL%%',
  isSpaceEmailEnabled: async () => true,
  setSpaceEmailEnabled: async () => ({ data: undefined }),
}))

// ── A chainable admin-client mock backed by an in-memory campaigns store ────────────────────────
type CampaignRow = {
  id: string
  subject: string
  body: string | null
  status: string
  recipient_count: number | null
  scheduled_for: string | null
  sent_at: string | null
  created_at: string | null
  space_id: string | null
  /** The topic stored on the row. The SEND does not read it directly since LIVE-293 (the resolver
   *  decides), so an arm below seeds a row whose topic the resolver must override. */
  topic?: string | null
}

const db = {
  campaigns: [] as CampaignRow[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
}

function campaignsBuilder() {
  const filters: { id?: string; space_id?: string; status?: string[] } = {}
  let pendingInsert: Record<string, unknown> | null = null
  let pendingUpdate: Record<string, unknown> | null = null
  const api = {
    select() {
      return api
    },
    eq(col: string, val: string) {
      if (col === 'id') filters.id = val
      if (col === 'space_id') filters.space_id = val
      if (col === 'status') filters.status = [val]
      return api
    },
    in(col: string, vals: string[]) {
      if (col === 'status') filters.status = vals
      return api
    },
    order() {
      return api
    },
    limit() {
      return api
    },
    insert(rows: Record<string, unknown>[]) {
      pendingInsert = rows[0] ?? null
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    async maybeSingle() {
      if (pendingInsert) {
        const row = {
          id: `camp${db.campaigns.length}`,
          subject: '',
          body: '',
          status: 'draft',
          recipient_count: 0,
          scheduled_for: null,
          sent_at: null,
          created_at: '2026-06-20T00:00:00.000Z',
          space_id: null,
          ...(pendingInsert as object),
        } as CampaignRow
        db.campaigns.push(row)
        db.inserts.push(pendingInsert)
        return { data: row, error: null }
      }
      if (pendingUpdate) {
        const row = db.campaigns.find(
          (c) =>
            c.id === filters.id &&
            (!filters.space_id || c.space_id === filters.space_id) &&
            (!filters.status || filters.status.includes(c.status)),
        )
        if (row) {
          Object.assign(row, pendingUpdate)
          db.updates.push(pendingUpdate)
        }
        return { data: row ?? null, error: null }
      }
      // a single read, pinned to (id, space_id)
      const row =
        db.campaigns.find(
          (c) => c.id === filters.id && (!filters.space_id || c.space_id === filters.space_id),
        ) ?? null
      return { data: row, error: null }
    },
    then(resolve: (r: { data: CampaignRow[] | null; error: null }) => unknown) {
      if (pendingUpdate) {
        // An awaited update with no maybeSingle (the sent stamp, the claim release).
        for (const c of db.campaigns) {
          if (c.id !== filters.id) continue
          if (filters.space_id && c.space_id !== filters.space_id) continue
          if (filters.status && !filters.status.includes(c.status)) continue
          Object.assign(c, pendingUpdate)
          db.updates.push(pendingUpdate)
        }
        return Promise.resolve(resolve({ data: null, error: null }))
      }
      const data = db.campaigns.filter((c) => c.space_id === filters.space_id)
      return Promise.resolve(resolve({ data, error: null }))
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'campaigns') return campaignsBuilder()
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import {
  normalizeSubject,
  normalizeBody,
  toCampaignStatus,
  parseScheduleTime,
  listSpaceCampaigns,
  createSpaceCampaign,
  updateSpaceCampaign,
  scheduleSpaceCampaign,
  sendSpaceCampaign,
  sendSpaceCampaignTest,
  renderCampaignHtml,
} from './campaigns'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'

beforeEach(() => {
  currentProfileId = 'editor-0000-4000-a000-0000000edit'
  currentWebRole = 'none'
  resolvedSpace = { id: 'space-A', slug: 'river-studio', ownerProfileId: 'owner-0000-4000-a000-0000000ownr' }
  canEdit = true
  audience = [{ contactId: 'c1', email: 'a@x.com' }]
  duringResolve = null
  seamResult = { data: { sent: 3, suppressed: 0, failed: 0 } }
  seamSends.length = 0
  db.campaigns = []
  db.inserts = []
  db.updates = []
})

function seedCampaign(over: Partial<CampaignRow> = {}): CampaignRow {
  const row: CampaignRow = {
    id: `camp${db.campaigns.length}`,
    subject: 'Hello',
    body: 'A real body here.',
    status: 'draft',
    recipient_count: 0,
    scheduled_for: null,
    sent_at: null,
    created_at: '2026-06-20T00:00:00.000Z',
    space_id: 'space-A',
    ...over,
  }
  db.campaigns.push(row)
  return row
}

describe('pure validation', () => {
  it('normalizeSubject trims + caps; blank -> empty', () => {
    expect(normalizeSubject('  Hi ')).toBe('Hi')
    expect(normalizeSubject('   ')).toBe('')
    expect(normalizeSubject(undefined)).toBe('')
    expect(normalizeSubject('x'.repeat(300))).toHaveLength(200)
  })

  it('normalizeBody preserves newlines, caps length', () => {
    expect(normalizeBody('a\n\nb')).toBe('a\n\nb')
    expect(normalizeBody(42)).toBe('')
    expect(normalizeBody('x'.repeat(60000))).toHaveLength(50000)
  })

  it('toCampaignStatus fails closed to draft for unknowns', () => {
    expect(toCampaignStatus('sent')).toBe('sent')
    expect(toCampaignStatus('scheduled')).toBe('scheduled')
    // SCAN-706: the two states the cron writes are their own, not folded to draft.
    expect(toCampaignStatus('sending')).toBe('sending')
    expect(toCampaignStatus('failed')).toBe('failed')
    expect(toCampaignStatus('queued')).toBe('draft')
    expect(toCampaignStatus(null)).toBe('draft')
  })

  it('parseScheduleTime rejects past / invalid, accepts a future ISO', () => {
    const now = new Date('2026-06-20T00:00:00.000Z')
    expect(parseScheduleTime('2026-06-21T00:00:00.000Z', now)).toBe('2026-06-21T00:00:00.000Z')
    expect(parseScheduleTime('2026-06-19T00:00:00.000Z', now)).toBeNull()
    expect(parseScheduleTime('not-a-date', now)).toBeNull()
    expect(parseScheduleTime(undefined, now)).toBeNull()
  })

  // SCAN-702: the composer used to send the picker's raw datetime-local value, and the server read
  // that zone-less wall time as UTC, so a 2:30 PM campaign in Los Angeles went out at 7:30 AM. The
  // client now converts to an instant and the server refuses anything without a zone.
  it('parseScheduleTime refuses a zone-less wall time and accepts an offset', () => {
    const now = new Date('2026-06-20T00:00:00.000Z')
    expect(parseScheduleTime('2026-06-21T14:30', now)).toBeNull()
    expect(parseScheduleTime('2026-06-21T14:30:00', now)).toBeNull()
    expect(parseScheduleTime('2026-06-21T14:30:00-07:00', now)).toBe('2026-06-21T21:30:00.000Z')
    expect(parseScheduleTime('2026-06-21T14:30:00+0200', now)).toBe('2026-06-21T12:30:00.000Z')
    expect(parseScheduleTime(new Date('2026-06-21T14:30:00.000Z'), now)).toBe('2026-06-21T14:30:00.000Z')
  })
})

describe('createSpaceCampaign — gating + validation', () => {
  it('rejects an anonymous caller and writes nothing', async () => {
    currentProfileId = null
    const r = await createSpaceCampaign('space-A', { subject: 'Hi', body: 'x' })
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
  })

  it('rejects a non-editor and writes nothing', async () => {
    canEdit = false
    const r = await createSpaceCampaign('space-A', { subject: 'Hi', body: 'x' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.inserts).toHaveLength(0)
  })

  it('requires a subject', async () => {
    const r = await createSpaceCampaign('space-A', { subject: '   ', body: 'x' })
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
  })

  it('an editor creates a draft stamped with the space_id', async () => {
    const r = await createSpaceCampaign('space-A', { subject: 'Hi', body: 'body' })
    expect('error' in r).toBe(false)
    expect(db.inserts).toHaveLength(1)
    expect(db.inserts[0]!.space_id).toBe('space-A')
    expect(db.inserts[0]!.status).toBe('draft')
  })
})

describe('listSpaceCampaigns — isolation + gating', () => {
  it('returns only THIS Space\'s campaigns', async () => {
    seedCampaign({ subject: 'A-one', space_id: 'space-A' })
    seedCampaign({ subject: 'B-one', space_id: 'space-B' })
    const list = await listSpaceCampaigns('space-A')
    expect(list.map((c) => c.subject)).toEqual(['A-one'])
  })

  it('returns [] for a non-editor (not a janitor)', async () => {
    seedCampaign({ space_id: 'space-A' })
    canEdit = false
    expect(await listSpaceCampaigns('space-A')).toEqual([])
  })

  it('a janitor staff preview reads the real list even as a non-editor', async () => {
    seedCampaign({ subject: 'A-one', space_id: 'space-A' })
    canEdit = false
    currentWebRole = 'janitor'
    const list = await listSpaceCampaigns('space-A')
    expect(list.map((c) => c.subject)).toEqual(['A-one'])
  })
})

describe('updateSpaceCampaign — isolation + immutability', () => {
  it('cannot edit a campaign that belongs to another Space (pinned read -> not found)', async () => {
    const b = seedCampaign({ subject: 'B', space_id: 'space-B' })
    const r = await updateSpaceCampaign('space-A', b.id, { subject: 'Hacked' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/not found/i)
    expect(b.subject).toBe('B') // unchanged
  })

  it('a sent campaign is immutable', async () => {
    const c = seedCampaign({ status: 'sent', space_id: 'space-A' })
    const r = await updateSpaceCampaign('space-A', c.id, { subject: 'New' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/already gone out/i)
  })

  it('an editor updates a draft in their Space', async () => {
    const c = seedCampaign({ space_id: 'space-A' })
    const r = await updateSpaceCampaign('space-A', c.id, { subject: 'Updated' })
    expect('error' in r).toBe(false)
    expect(c.subject).toBe('Updated')
  })
})

describe('scheduleSpaceCampaign', () => {
  it('rejects a past time', async () => {
    const c = seedCampaign({ space_id: 'space-A' })
    const r = await scheduleSpaceCampaign('space-A', c.id, '2020-01-01T00:00:00.000Z')
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/future/i)
    expect(c.status).toBe('draft') // unchanged
  })

  it('cannot schedule another Space\'s campaign', async () => {
    const b = seedCampaign({ space_id: 'space-B' })
    const future = new Date(Date.now() + 86400000).toISOString()
    const r = await scheduleSpaceCampaign('space-A', b.id, future)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/not found/i)
  })

  it('schedules a draft for a future time', async () => {
    const c = seedCampaign({ space_id: 'space-A' })
    const future = new Date(Date.now() + 86400000).toISOString()
    const r = await scheduleSpaceCampaign('space-A', c.id, future)
    expect('error' in r).toBe(false)
    expect(c.status).toBe('scheduled')
    expect(c.scheduled_for).toBe(future)
  })
})

describe('renderCampaignHtml — CAN-SPAM footer (LIVE-728)', () => {
  it('prints the platform postal address under the unsubscribe line', () => {
    const html = renderCampaignHtml('Hello there.\n\nSee you Saturday.')
    expect(html).toContain(PLATFORM_POSTAL_LINE)
    expect(html.indexOf(PLATFORM_POSTAL_LINE)).toBeGreaterThan(html.indexOf('%%SPACE_UNSUBSCRIBE_URL%%'))
  })

  it('an empty body still carries the address (the footer never depends on the body)', () => {
    expect(renderCampaignHtml('')).toContain(PLATFORM_POSTAL_LINE)
  })
})

describe('sendSpaceCampaign — placeholder + guards', () => {
  it('rejects a non-editor', async () => {
    const c = seedCampaign({ space_id: 'space-A' })
    canEdit = false
    const r = await sendSpaceCampaign('space-A', c.id)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
  })

  it('cannot send another Space\'s campaign', async () => {
    const b = seedCampaign({ space_id: 'space-B' })
    const r = await sendSpaceCampaign('space-A', b.id)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/not found/i)
  })

  it('rejects an empty audience before reaching the seam', async () => {
    const c = seedCampaign({ space_id: 'space-A' })
    audience = []
    const r = await sendSpaceCampaign('space-A', c.id)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/no one matched/i)
  })

  it('a ready campaign with recipients delegates to the send seam and reports the sent count', async () => {
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A' })
    const r = await sendSpaceCampaign('space-A', c.id)
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data.recipientCount).toBe(3)
  })

  it('sends under the RESOLVER’s topic, not the topic stored on the campaign row (LIVE-293)', async () => {
    // The consent bar for a member audience is decided in lib/spaces/audiences.ts and cannot be
    // overridden here: this surface must forward what the resolver said. A row carrying 'events' with a
    // resolver that says 'marketing' has to send as marketing, or the tier blast rides the softer lane.
    seamSends.length = 0
    plannedTopic = 'marketing'
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A', topic: 'events' })
    const r = await sendSpaceCampaign('space-A', c.id)
    expect('error' in r).toBe(false)
    expect(seamSends).toEqual([{ topic: 'marketing' }])
  })
})

describe('sendSpaceCampaign claims the row before it sends (LIVE-2329)', () => {
  it('two presses at once send once; the second is refused', async () => {
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A' })
    const [a, b] = await Promise.all([sendSpaceCampaign('space-A', c.id), sendSpaceCampaign('space-A', c.id)])
    expect(seamSends).toHaveLength(1)
    expect([a, b].filter((r) => 'error' in r)).toHaveLength(1)
    expect(c.status).toBe('sent')
    expect(c.recipient_count).toBe(3)
  })

  it('a claim that lands after the status read (the cron, another tab) stops this send', async () => {
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A', status: 'scheduled' })
    duringResolve = () => {
      c.status = 'sending'
    }
    const r = await sendSpaceCampaign('space-A', c.id)
    expect(r).toEqual({ error: 'This campaign is going out right now.' })
    expect(seamSends).toHaveLength(0)
  })

  it('a failed send hands the row back to its old status so the owner can retry', async () => {
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A', status: 'scheduled' })
    seamResult = { error: 'Email is turned off for this space.' }
    expect(await sendSpaceCampaign('space-A', c.id)).toEqual({ error: 'Email is turned off for this space.' })
    expect(c.status).toBe('scheduled')
    seamResult = { data: { sent: 2, suppressed: 0, failed: 0 } }
    expect(await sendSpaceCampaign('space-A', c.id)).toEqual({ data: { recipientCount: 2 } })
    expect(c.status).toBe('sent')
  })

  it('a send that reached nobody is not stamped sent and stays sendable', async () => {
    const c = seedCampaign({ subject: 'Hi', body: 'Real body.', space_id: 'space-A' })
    seamResult = { data: { sent: 0, suppressed: 1, failed: 0 } }
    const r = await sendSpaceCampaign('space-A', c.id)
    expect('error' in r).toBe(true)
    expect(c.status).toBe('draft')
  })
})

describe('drafts and tests from the composer (LIVE-4735)', () => {
  it('saves the chosen audience with a draft, so reopening it does not widen to everyone', async () => {
    const made = await createSpaceCampaign('space-A', { subject: 'Hi', body: 'Text', filter: { tag: 'vip' } })
    expect('error' in made).toBe(false)
    expect(db.inserts[0]).toMatchObject({ status: 'draft', audience_filter: { tag: 'vip' } })
    await updateSpaceCampaign('space-A', db.campaigns[0].id, { filter: { tag: 'new' } })
    expect(db.updates[0]).toEqual({ audience_filter: { tag: 'new' } })
  })

  it('sends one test to the editor alone, with a working link and no campaign saved', async () => {
    testMail.queued.length = 0
    expect(await sendSpaceCampaignTest('space-A', { subject: 'Hi', body: 'Text' })).toEqual({ data: { to: 'owner@example.test' } })
    expect(testMail.queued).toHaveLength(1)
    expect(testMail.queued[0]).toMatchObject({ to: 'owner@example.test', subject: '[Test] Hi' })
    expect(testMail.queued[0].html).toContain('/spaces/river-studio')
    expect(testMail.queued[0].html).not.toContain('SPACE_UNSUBSCRIBE_URL')
    expect(db.campaigns).toHaveLength(0)
    expect(seamSends).toHaveLength(0)
  })

  it('refuses a test from someone who cannot edit the Space', async () => {
    testMail.queued.length = 0
    canEdit = false
    expect('error' in (await sendSpaceCampaignTest('space-A', { subject: 'Hi', body: 'Text' }))).toBe(true)
    expect(testMail.queued).toHaveLength(0)
  })
})
