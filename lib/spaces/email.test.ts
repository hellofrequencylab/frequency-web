import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// PER-SPACE EMAIL send backbone (ENTITY-SPACES-BUILD Phase 3). What is locked here, all network-free
// (auth + store + capability seam + the Resend sender + suppression + token + admin client are mocked,
// so NO real email is ever sent):
//   1. KILL-SWITCH fail-closed: a Space with email_enabled=false sends NOTHING and returns an error.
//   2. SUPPRESSION filtering: a recipient suppressed GLOBALLY or for THIS Space is skipped (logged
//      'suppressed'), never handed to the sender.
//   3. DAILY CAP: a Space at/over the per-day cap sends nothing; under the cap it sends up to the
//      remaining budget only.
//   4. CROSS-SPACE isolation: a send for space A writes only space A rows and reads only space A's
//      enabled flag / cap, never space B's.
//   5. GATING: anonymous + non-editor callers are rejected and nothing sends; setSpaceEmailEnabled
//      requires canEditProfile AND (to enable) an explicit acknowledgement.

// ── Mock the caller identity + Space resolver + capability seam (toggled per test) ──────────────
let currentProfileId: string | null = 'editor-0000-4000-a000-0000000editr'
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => currentProfileId,
}))

let resolvedSpace:
  | {
      id: string
      slug: string
      name: string
      brandName: string | null
      ownerProfileId?: string | null
      entitlements?: unknown
      featureRoles?: unknown
      status?: string
    }
  | null = {
  id: 'space-A',
  slug: 'river-studio',
  name: 'River Studio',
  brandName: 'River Studio',
  ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
  // Email is PLAN-GATED: the Space's plan must grant the `email` entitlement for the per-space-roles
  // Phase 2 gate (spaceFunctionAccess) to allow the email action. Seat it so the email action passes.
  entitlements: { email: true },
  status: 'active',
}
vi.mock('./store', () => ({
  getSpaceById: async (id: string) => (resolvedSpace && resolvedSpace.id === id ? resolvedSpace : null),
}))

let canEdit = true
// Keep the PURE entitlement readers real (the email action now calls spaceFunctionAccess for defense in
// depth, per-space-roles Phase 2); override only getSpaceCapabilities.
vi.mock('./entitlements', async (orig) => ({
  ...(await orig<typeof import('./entitlements')>()),
  getSpaceCapabilities: async () => ({
    isOwner: canEdit,
    isAdmin: canEdit,
    role: canEdit ? 'admin' : null,
    canEditProfile: canEdit,
    canManageMembers: canEdit,
    canInvite: canEdit,
  }),
}))

// The Resend sender mock: records each call so we can assert WHAT was sent (and that nothing is sent
// when fail-closed). Returns a fake provider id by default. NO real email leaves the process.
// `__lane` / `__runAfter` are the QUEUE decision, not part of the message, so they are recorded
// alongside the payload rather than inside it — the enqueue seam takes them as a second argument
// (LIVE-091's lane + drip). They are named with the underscore prefix so a reader never mistakes
// them for headers the provider sees.
const sends: {
  to: string
  subject: string
  html?: string
  from?: string
  replyTo?: string
  headers?: Record<string, string>
  outreachSendId?: string
  identityId?: string
  __kind?: string
  __lane?: string
  __runAfter?: Date
}[] = []
let nextSendId: string | null = 'resend-id-xyz'
let throwOnSend = false
// LIVE-099 moved the seam: the campaign loop ENQUEUES onto the durable outbox instead of calling
// sendRawEmail inline, so `sends` now captures what was handed to the queue. Every assertion below
// is unchanged in meaning — the payload carries the same to/subject/from/headers it always did, and
// the enqueue is where the send is now decided. `throwOnSend` still models a failing send, because
// a throw out of enqueue is caught by the same handler that caught a throw out of the provider.
// The campaign loop enqueues its OWN job kind (not the generic 'email' one) so the drain half can
// move the outreach_sends row on with the provider id — `__kind` records which kind was used, and
// `outreachSendId` ties the job to its ledger row.
vi.mock('@/lib/queue/outbox', async (orig) => ({
  ...(await orig<typeof import('@/lib/queue/outbox')>()),
  enqueue: async (
    kind: string,
    payload: Record<string, unknown>,
    opts?: { lane?: string; runAfter?: Date; dedupeKey?: string },
  ) => {
    if (opts?.dedupeKey) {
      if (queuedKeys.has(opts.dedupeKey)) return { enqueued: false }
      if (!throwOnSend) queuedKeys.add(opts.dedupeKey)
    }
    sends.push({
      ...(payload as { to: string; subject: string; html?: string; from?: string; headers?: Record<string, string> }),
      __kind: kind,
      __lane: opts?.lane,
      __runAfter: opts?.runAfter,
    })
    if (throwOnSend) throw new Error('provider boom')
    return { enqueued: true }
  },
}))

// The provider seam, now reached only by the DRAIN half (runSpaceCampaignEmail). Returns the fake
// Resend id (`nextSendId`; null models sending-disabled/suppressed) and throws on `throwOnSend` so
// the handler's retry posture can be asserted.
const queuedKeys = new Set<string>()
beforeEach(() => queuedKeys.clear())
const rawSends: { to: string; subject: string; from?: string; replyTo?: string; headers?: Record<string, string> }[] = []
vi.mock('@/lib/email', () => ({
  sendRawEmail: async (payload: {
    to: string
    subject: string
    from?: string
    replyTo?: string
    headers?: Record<string, string>
  }) => {
    if (throwOnSend) throw new Error('provider boom')
    rawSends.push(payload)
    return { id: nextSendId }
  },
  listUnsubscribeHeaders: (url: string) => ({
    'List-Unsubscribe': `<${url}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }),
}))

// Suppression mock: a set of "global" addresses + a set of (space,email) pairs.
const globalSuppressed = new Set<string>()
const spaceSuppressed = new Set<string>() // key: `${spaceId}:${email}`
const suppressCalls: { email: string; reason: string; spaceId?: string }[] = []
vi.mock('@/lib/suppression', () => ({
  isSuppressed: async (email: string, spaceId?: string) => {
    const e = email.trim().toLowerCase()
    if (globalSuppressed.has(e)) return true
    if (spaceId && spaceSuppressed.has(`${spaceId}:${e}`)) return true
    return false
  },
  suppress: async (email: string, reason: string, spaceId?: string) => {
    suppressCalls.push({ email: email.trim().toLowerCase(), reason, spaceId })
  },
}))

// Contact-consent mock (campaign double-opt-in). Mirrors the real canEmailContact: it composes the
// SAME global + this-Space suppression sets used above with a per-address marketing consent_state
// (default 'subscribed' so the happy-path recipients send; a test sets 'unknown'/'unsubscribed' to
// exercise the new opt-in gate). Pure + deterministic; no DB read.
const contactConsent = new Map<string, 'subscribed' | 'unsubscribed' | 'unknown'>() // key: lowercased email
vi.mock('@/lib/crm/contact-consent', () => ({
  canEmailContact: async (email: string, purpose: 'transactional' | 'marketing', spaceId?: string) => {
    const e = email.trim().toLowerCase()
    const suppressed = globalSuppressed.has(e) || (!!spaceId && spaceSuppressed.has(`${spaceId}:${e}`))
    if (suppressed) return { allowed: false, reason: 'suppressed' }
    const state = contactConsent.get(e) ?? 'subscribed'
    if (state === 'unsubscribed') return { allowed: false, reason: 'unsubscribed' }
    if (purpose === 'marketing' && state !== 'subscribed') return { allowed: false, reason: 'not_opted_in' }
    return { allowed: true, reason: 'ok' }
  },
}))

vi.mock('@/lib/unsubscribe-tokens', () => ({
  buildSpaceUnsubscribeUrl: ({ baseUrl, spaceId, email }: { baseUrl: string; spaceId: string; email: string }) =>
    `${baseUrl}/unsubscribe?s=${spaceId}&e=${encodeURIComponent(email)}&t=tok`,
}))

// CRM timeline recorder mock (ADR-378): capture the outbound touch the send loop logs per accepted
// send so we can assert it is owner-scoped + idempotent, without reaching the contact_interactions
// table (which the in-memory admin client below does not back).
const interactionCalls: { input: Record<string, unknown>; spaceId?: string | null }[] = []
vi.mock('@/lib/crm/interactions', () => ({
  recordContactInteraction: async (input: Record<string, unknown>, spaceId?: string | null) => {
    interactionCalls.push({ input, spaceId })
    return { id: 'int-1' }
  },
}))

// ── In-memory admin client: spaces.email_enabled, outreach_sends, the today-count query ──────────
const db = {
  // space_id -> email_enabled
  enabled: new Map<string, boolean>(),
  // outreach_sends rows (created_at always "today" for the test clock)
  outreach: [] as {
    id: string
    space_id: string
    campaign_id: string | null
    contact_id: string | null
    email: string
    status: string
    resend_id: string | null
    error: string | null
    created_at: string
  }[],
  spaceUpdates: [] as { id: string; email_enabled: boolean }[],
  // space_id -> spaces.status as the DRAIN reads it (LIVE-727). Absent reads as 'active'.
  status: new Map<string, string>(),
  // When true, the drain's spaces.status read returns an error (models a DB blip).
  statusReadError: false,
}

function spacesBuilder() {
  // Supports: .select('email_enabled').eq('id', x).maybeSingle()
  //           .update({ email_enabled }).eq('id', x)
  let pendingUpdate: Record<string, unknown> | null = null
  const api: Record<string, unknown> = {
    select() {
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    eq(_col: string, val: string) {
      if (pendingUpdate) {
        db.spaceUpdates.push({ id: val, email_enabled: pendingUpdate.email_enabled as boolean })
        db.enabled.set(val, pendingUpdate.email_enabled as boolean)
        return Promise.resolve({ error: null })
      }
      // a read by id
      ;(api as { _id?: string })._id = val
      return api
    },
    maybeSingle() {
      const id = (api as { _id?: string })._id
      const enabled = id ? db.enabled.get(id) ?? false : false
      if (db.statusReadError) return Promise.resolve({ data: null, error: new Error('db blip') })
      const exists = id === 'space-A' || id === 'space-B' || (!!id && db.status.has(id))
      if (!exists) return Promise.resolve({ data: null, error: null })
      return Promise.resolve({ data: { email_enabled: enabled, status: db.status.get(id!) ?? 'active' }, error: null })
    },
  }
  return api
}

function outreachBuilder() {
  // Supports: insert([rows])
  //           select('id', {count:'exact',head:true}).eq('space_id',x).neq('status',y).gte('created_at',z)
  //           update(patch).eq('id', x).eq('status', y)   ← the drain half's ledger move
  const filters: { space_id?: string; neqStatus?: string; id?: string } = {}
  let pendingUpdate: Record<string, unknown> | null = null
  let updateId: string | null = null
  const api: Record<string, unknown> = {
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    insert(rows: Record<string, unknown>[]) {
      for (const r of rows) {
        db.outreach.push({
          // Respect an explicit id (recordSend keys the row to the tracking token's send id).
          id: (r.id as string) ?? `o${db.outreach.length}`,
          space_id: r.space_id as string,
          campaign_id: (r.campaign_id as string) ?? null,
          contact_id: (r.contact_id as string) ?? null,
          email: r.email as string,
          status: r.status as string,
          resend_id: (r.resend_id as string) ?? null,
          error: (r.error as string) ?? null,
          created_at: new Date().toISOString(),
        })
      }
      return Promise.resolve({ error: null })
    },
    select() {
      return api
    },
    eq(col: string, val: string) {
      if (pendingUpdate) {
        if (col === 'id') {
          updateId = val
          return api
        }
        if (col === 'status') {
          // Terminal: apply the patch to the row iff it still holds the guarded status.
          const row = db.outreach.find((r) => r.id === updateId && r.status === val)
          if (row) {
            if (typeof pendingUpdate.status === 'string') row.status = pendingUpdate.status
            if ('resend_id' in pendingUpdate) row.resend_id = (pendingUpdate.resend_id as string) ?? null
            if ('error' in pendingUpdate) row.error = (pendingUpdate.error as string) ?? null
          }
          pendingUpdate = null
          updateId = null
          return Promise.resolve({ error: null })
        }
      }
      if (col === 'space_id') filters.space_id = val
      if (col === 'id') filters.id = val
      return api
    },
    maybeSingle() {
      // The drain's ledger lookup for a job queued before LIVE-727 (no spaceId in its payload).
      const row = db.outreach.find((r) => r.id === filters.id)
      return Promise.resolve({ data: row ? { space_id: row.space_id, status: row.status, email: row.email } : null, error: null })
    },
    neq(col: string, val: string) {
      if (col === 'status') filters.neqStatus = val
      return api
    },
    gte() {
      // terminal: return the count of matching rows
      let rows = db.outreach
      if (filters.space_id) rows = rows.filter((r) => r.space_id === filters.space_id)
      if (filters.neqStatus) rows = rows.filter((r) => r.status !== filters.neqStatus)
      return Promise.resolve({ count: rows.length })
    },
  }
  return api
}

const identity = vi.hoisted(() => ({ resolve: vi.fn(async (): Promise<{ identityId: string; from: string } | null> => null) }))
vi.mock('./email-domain-onboarding', () => ({ resolveSpaceEmailDefaultIdentity: identity.resolve }))
// SCAN-828: the drain resolves a custom identity again at send time through the registry.
const registry = vi.hoisted(() => ({ resolve: vi.fn(async (_spaceId: string, identityId: string) => ({ identityId, from: 'River Studio <hello@river.studio>' })) }))
vi.mock('./email-identity-registry', () => ({ resolveSpaceEmailIdentity: registry.resolve }))
const inbox = vi.hoisted(() => ({ from: vi.fn(async (): Promise<string | null> => null) }))
vi.mock('@/lib/comms/space-inbox-address', () => ({ resolveSpaceInboxFrom: inbox.from }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'spaces') return spacesBuilder()
      if (table === 'outreach_sends') return outreachBuilder()
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import {
  normalizeRecipients,
  normalizeEmail,
  spaceFromLine,
  spaceCampaignFallbackFrom,
  consentPurposeForLane,
  isSpaceEmailEnabled,
  setSpaceEmailEnabled,
  sendSpaceCampaign,
  sendSpaceCampaignSystem,
  runSpaceCampaignEmail,
  SPACE_CAMPAIGN_EMAIL_KIND,
  DAILY_SEND_CAP,
  spaceEmailHold,
  SPACE_NOT_ACTIVE_EMAIL_ERROR,
} from './email'

beforeEach(() => {
  currentProfileId = 'editor-0000-4000-a000-0000000editr'
  resolvedSpace = {
    id: 'space-A',
    slug: 'river-studio',
    name: 'River Studio',
    brandName: 'River Studio',
    ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
    entitlements: { email: true },
    status: 'active',
  }
  canEdit = true
  sends.length = 0
  rawSends.length = 0
  nextSendId = 'resend-id-xyz'
  throwOnSend = false
  globalSuppressed.clear()
  spaceSuppressed.clear()
  contactConsent.clear()
  suppressCalls.length = 0
  db.enabled.clear()
  db.outreach.length = 0
  db.spaceUpdates.length = 0
  db.status.clear()
  db.statusReadError = false
  interactionCalls.length = 0
  // Space A starts ENABLED for the happy-path send tests; specific tests toggle it off.
  db.enabled.set('space-A', true)
})

const recips = (...emails: string[]) => emails.map((email) => ({ email }))

// ── PURE helpers ─────────────────────────────────────────────────────────────────────────────────

describe('normalizeEmail / normalizeRecipients (pure, fail-closed)', () => {
  it('lowercases + trims', () => {
    expect(normalizeEmail('  A@B.COM ')).toBe('a@b.com')
  })
  it('drops blanks + malformed + de-dupes, keeps a contactId', () => {
    const out = normalizeRecipients([
      { email: '  A@B.com ' },
      { email: 'a@b.com', contactId: 'c1' }, // dupe (first wins, no contactId)
      { email: 'not-an-email' },
      { email: '' },
      { email: 'c@d.com', contactId: 'c2' },
    ])
    expect(out.map((r) => r.email)).toEqual(['a@b.com', 'c@d.com'])
    expect(out[1]!.contactId).toBe('c2')
  })
  it('returns [] for a non-array', () => {
    expect(normalizeRecipients(null)).toEqual([])
  })
})

describe('spaceCampaignFallbackFrom (EMAIL-170)', () => {
  const saved = { m: process.env.EMAIL_MARKETING_FROM, f: process.env.EMAIL_FROM }
  afterEach(() => {
    if (saved.m === undefined) delete process.env.EMAIL_MARKETING_FROM
    else process.env.EMAIL_MARKETING_FROM = saved.m
    if (saved.f === undefined) delete process.env.EMAIL_FROM
    else process.env.EMAIL_FROM = saved.f
  })
  it('uses the marketing sender when set, so campaigns never ride the sign-in domain', () => {
    process.env.EMAIL_FROM = 'Frequency <noreply@send.x.com>'
    process.env.EMAIL_MARKETING_FROM = 'Frequency <hello@news.x.com>'
    expect(spaceCampaignFallbackFrom()).toBe('Frequency <hello@news.x.com>')
  })
  it('falls back to EMAIL_FROM when the marketing sender is unset or blank', () => {
    process.env.EMAIL_FROM = 'Frequency <noreply@send.x.com>'
    process.env.EMAIL_MARKETING_FROM = '  '
    expect(spaceCampaignFallbackFrom()).toBe('Frequency <noreply@send.x.com>')
    delete process.env.EMAIL_MARKETING_FROM
    expect(spaceCampaignFallbackFrom()).toBe('Frequency <noreply@send.x.com>')
  })
})

describe('spaceFromLine (pure)', () => {
  it('shows the brand name on the verified address', () => {
    expect(spaceFromLine('River Studio', 'Frequency <noreply@send.x.com>')).toBe(
      'River Studio <noreply@send.x.com>',
    )
  })
  it('falls back to the configured From when no brand name', () => {
    expect(spaceFromLine(null, 'Frequency <noreply@send.x.com>')).toBe('Frequency <noreply@send.x.com>')
  })
  it('sanitizes a hostile brand name (no header injection)', () => {
    const out = spaceFromLine('Evil"\r\n<x>', 'F <a@b.com>')
    expect(out).toBe('Evilx <a@b.com>')
  })
})

// ── isSpaceEmailEnabled / setSpaceEmailEnabled ─────────────────────────────────────────────────

describe('isSpaceEmailEnabled', () => {
  it('reads the per-Space flag (fail-safe false for an unknown space)', async () => {
    expect(await isSpaceEmailEnabled('space-A')).toBe(true)
    expect(await isSpaceEmailEnabled('space-Z')).toBe(false)
    expect(await isSpaceEmailEnabled('')).toBe(false)
  })
})

describe('setSpaceEmailEnabled: gating + acknowledgement', () => {
  it('rejects an anonymous caller', async () => {
    currentProfileId = null
    const r = await setSpaceEmailEnabled('space-A', true, true)
    expect('error' in r).toBe(true)
    expect(db.spaceUpdates).toHaveLength(0)
  })

  it('rejects a non-editor', async () => {
    canEdit = false
    const r = await setSpaceEmailEnabled('space-A', true, true)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.spaceUpdates).toHaveLength(0)
  })

  it('refuses to ENABLE without the acknowledgement', async () => {
    const r = await setSpaceEmailEnabled('space-A', true, false)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission to email|anti-spam/i)
    expect(db.spaceUpdates).toHaveLength(0)
  })

  it('enables with the acknowledgement', async () => {
    db.enabled.set('space-A', false)
    const r = await setSpaceEmailEnabled('space-A', true, true)
    expect('error' in r).toBe(false)
    expect(db.spaceUpdates.at(-1)).toEqual({ id: 'space-A', email_enabled: true })
  })

  it('disables WITHOUT requiring the acknowledgement (stopping is always allowed)', async () => {
    const r = await setSpaceEmailEnabled('space-A', false, false)
    expect('error' in r).toBe(false)
    expect(db.spaceUpdates.at(-1)).toEqual({ id: 'space-A', email_enabled: false })
  })
})

// ── sendSpaceCampaign ─────────────────────────────────────────────────────────────────────────

describe('sendSpaceCampaign: gating + fail-closed', () => {
  it('rejects an anonymous caller and sends nothing', async () => {
    currentProfileId = null
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
    expect(db.outreach).toHaveLength(0)
  })

  it('rejects a non-editor and sends nothing', async () => {
    canEdit = false
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(sends).toHaveLength(0)
  })

  it('FAIL-CLOSED: a Space with email disabled sends nothing', async () => {
    db.enabled.set('space-A', false)
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/turned off|turn it on/i)
    expect(sends).toHaveLength(0)
    expect(db.outreach).toHaveLength(0)
  })

  it('rejects an empty subject / body', async () => {
    const r = await sendSpaceCampaign('space-A', { subject: '  ', html: '', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
  })

  it('rejects when there are no valid recipients', async () => {
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('nope') })
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
  })
})

describe('sendSpaceCampaign: happy path + headers', () => {
  it('sends to each valid recipient with the per-Space From + List-Unsubscribe header, and ledgers them', async () => {
    const r = await sendSpaceCampaign('space-A', {
      campaignId: 'camp-1',
      subject: 'Spring sessions',
      html: '<p>Come practice</p>',
      recipients: recips('a@b.com', 'c@d.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 2, suppressed: 0, failed: 0 })
    expect(sends).toHaveLength(2)
    // per-Space From (brand name on the verified address)
    expect(sends[0]!.from).toMatch(/^River Studio </)
    // RFC 8058 one-click headers present
    expect(sends[0]!.headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(sends[0]!.headers!['List-Unsubscribe']).toContain('/unsubscribe?s=space-A')
    // Every job rides the BULK lane, so a campaign can never spend the quota a welcome email is
    // queued behind (LIVE-091), and the fan-out is dripped rather than dumped into one claim window.
    expect(sends.every((x) => x.__lane === 'bulk')).toBe(true)
    expect(sends[1]!.__runAfter!.getTime()).toBeGreaterThanOrEqual(sends[0]!.__runAfter!.getTime())

    // Ledger rows are QUEUED, not sent: the send happens in the drain and the delivery webhook
    // moves the row on from there. There is deliberately no resend id yet — it does not exist
    // until the provider accepts the message, and asserting one here is what would make this test
    // pass against an inline send it is no longer doing (LIVE-099).
    const queuedRows = db.outreach.filter((o) => o.status === 'queued')
    expect(queuedRows).toHaveLength(2)
    expect(queuedRows[0]!.resend_id ?? null).toBeNull()
    expect(queuedRows[0]!.campaign_id).toBe('camp-1')
    expect(db.outreach.filter((o) => o.status === 'sent')).toHaveLength(0)
  })

  it('records a provider throw as failed (does not abort the batch)', async () => {
    throwOnSend = true
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 0, failed: 2 })
    expect(db.outreach.every((o) => o.status === 'failed')).toBe(true)
  })
})

describe('sendSpaceCampaign: per-recipient merge tags (EMAIL-039)', () => {
  it('fills each recipient name in the subject and body when mergeTags is set', async () => {
    const r = await sendSpaceCampaign('space-A', {
      subject: 'Hi {{ contact.first_name | "there" }}',
      html: '<p>Hi {{ contact.first_name | "there" }}</p>',
      mergeTags: true,
      recipients: [{ email: 'a@b.com', firstName: 'Maya' }, { email: 'c@d.com' }],
    })
    expect('error' in r).toBe(false)
    expect(sends.map((x) => x.subject)).toEqual(['Hi Maya', 'Hi there'])
    expect(sends[0]!.html).toContain('Hi Maya')
    expect(sends[1]!.html).toContain('Hi there')
  })

  it('leaves the tags alone when mergeTags is not set', async () => {
    await sendSpaceCampaign('space-A', { subject: 'Hi {{ contact.first_name }}', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect(sends[0]!.subject).toBe('Hi {{ contact.first_name }}')
  })
})

describe('sendSpaceCampaign: the owner-chosen Campaigns sender (EMAIL-011/012)', () => {
  it('sends from the verified custom sender when the Space chose one for campaigns', async () => {
    identity.resolve.mockResolvedValueOnce({ identityId: 'i1', from: 'River Studio <hello@river.studio>' })
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    expect(identity.resolve).toHaveBeenCalledWith('space-A', 'marketing')
    expect(sends[0]!.from).toBe('River Studio <hello@river.studio>')
  })

  it('stops the send when the chosen sender is held, never falling back to Frequency', async () => {
    identity.resolve.mockRejectedValueOnce(new Error('This sender is paused or its domain is not verified yet. Nothing was sent.'))
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r && r.error).toMatch(/not verified yet/)
    expect(sends).toHaveLength(0)
  })

  // SCAN-828: the From is resolved once at enqueue, but campaign jobs are dripped over hours, so the
  // drain resolves the identity AGAIN right before the provider call.
  it('carries the identity id on every queued job so the drain can re-check it', async () => {
    identity.resolve.mockResolvedValueOnce({ identityId: 'i1', from: 'River Studio <hello@river.studio>' })
    await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect(sends.map((s) => s.identityId)).toEqual(['i1', 'i1'])
  })

  it('carries no identity id when the Frequency sender is used', async () => {
    await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect(sends[0]!.identityId).toBeUndefined()
  })

  it('the drain re-resolves the identity and sends from its CURRENT From', async () => {
    registry.resolve.mockResolvedValueOnce({ identityId: 'i1', from: 'River Studio <renamed@river.studio>' })
    db.outreach.push(seedQueuedRow('send-i1'))
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', from: 'River Studio <hello@river.studio>', identityId: 'i1', spaceId: 'space-A', outreachSendId: 'send-i1' })
    expect(registry.resolve).toHaveBeenCalledWith('space-A', 'i1')
    expect(rawSends[0]!.from).toBe('River Studio <renamed@river.studio>')
    expect(db.outreach.find((o) => o.id === 'send-i1')?.status).toBe('sent')
  })

  it('the drain fails the row visibly when the identity is held at send time, and never sends', async () => {
    registry.resolve.mockRejectedValueOnce(new Error('This sender is paused or its domain is not verified yet. Nothing was sent.'))
    db.outreach.push(seedQueuedRow('send-i2'))
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', from: 'River Studio <hello@river.studio>', identityId: 'i1', spaceId: 'space-A', outreachSendId: 'send-i2' })
    expect(rawSends).toHaveLength(0)
    const row = db.outreach.find((o) => o.id === 'send-i2')
    expect(row?.status).toBe('failed')
    expect(row?.error).toMatch(/held at send time.*not verified yet/)
  })
})

// SCAN-865: a Space campaign went out with no Reply-To, so on the shared Frequency sender a reply
// landed at a noreply. Once the Space's own inbox address is verified, replies go there.
describe('sendSpaceCampaign: replies reach the Space (SCAN-865)', () => {
  it('sets Reply-To to the Space inbox address when it is verified, and the drain passes it on', async () => {
    inbox.from.mockResolvedValueOnce('River Studio <hello@river.frequencylocal.com>')
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    expect(inbox.from).toHaveBeenCalledWith('space-A')
    expect(sends[0]!.replyTo).toBe('River Studio <hello@river.frequencylocal.com>')
    db.outreach.push(seedQueuedRow('send-rt'))
    await runSpaceCampaignEmail({ ...sends[0], outreachSendId: 'send-rt' })
    expect(rawSends[0].replyTo).toBe('River Studio <hello@river.frequencylocal.com>')
  })

  it('sets no Reply-To when the Space has no verified inbox address', async () => {
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    expect('replyTo' in sends[0]!).toBe(false)
  })
})

describe('sendSpaceCampaign: CRM timeline write (ADR-378, owner-scoped + idempotent)', () => {
  it('logs an outbound email touch only for a recipient that maps to a contact, owner = Space owner', async () => {
    const r = await sendSpaceCampaign('space-A', {
      campaignId: 'camp-7',
      subject: 'Spring sessions',
      html: '<p>x</p>',
      recipients: [{ email: 'a@b.com', contactId: 'contact-1' }, { email: 'c@d.com' }],
    })
    expect('error' in r).toBe(false)
    // Only the recipient WITH a contactId is logged (the bare-email one has no subject to scope to).
    expect(interactionCalls).toHaveLength(1)
    expect(interactionCalls[0]!.input).toMatchObject({
      ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
      subjectKind: 'contact',
      subjectId: 'contact-1',
      channel: 'email',
      direction: 'outbound',
      summary: 'Spring sessions',
      source: 'engagement',
      idempotencyKey: 'campaign:camp-7:contact-1',
    })
    expect(interactionCalls[0]!.spaceId).toBe('space-A')
  })

  it('uses no idempotency key for a one-off send (no campaign id)', async () => {
    const r = await sendSpaceCampaign('space-A', {
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: [{ email: 'a@b.com', contactId: 'contact-1' }],
    })
    expect('error' in r).toBe(false)
    expect(interactionCalls).toHaveLength(1)
    expect(interactionCalls[0]!.input.idempotencyKey).toBeNull()
  })

  it('logs NOTHING for a suppressed or failed recipient (only accepted sends)', async () => {
    globalSuppressed.add('skip@b.com')
    throwOnSend = false
    const r = await sendSpaceCampaign('space-A', {
      campaignId: 'camp-8',
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: [{ email: 'skip@b.com', contactId: 'contact-skip' }, { email: 'real@b.com', contactId: 'contact-real' }],
    })
    expect('error' in r).toBe(false)
    expect(interactionCalls.map((c) => c.input.subjectId)).toEqual(['contact-real'])
  })

  it('logs NOTHING when the Space has no owner (ungated platform Space, no sentinel)', async () => {
    resolvedSpace = {
      id: 'space-A',
      slug: 'river-studio',
      name: 'River Studio',
      brandName: 'River Studio',
      ownerProfileId: null,
      entitlements: { email: true },
      status: 'active',
    }
    const r = await sendSpaceCampaign('space-A', {
      campaignId: 'camp-9',
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: [{ email: 'a@b.com', contactId: 'contact-1' }],
    })
    expect('error' in r).toBe(false)
    expect(interactionCalls).toHaveLength(0)
  })
})

describe('sendSpaceCampaign: suppression filtering (space + global)', () => {
  it('skips a GLOBALLY suppressed address (logged suppressed, never sent)', async () => {
    globalSuppressed.add('a@b.com')
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 1, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['c@d.com'])
    expect(db.outreach.find((o) => o.email === 'a@b.com')!.status).toBe('suppressed')
  })

  it('skips an address suppressed for THIS Space', async () => {
    spaceSuppressed.add('space-A:a@b.com')
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 1, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['c@d.com'])
  })

  it('does NOT skip an address suppressed for a DIFFERENT Space (cross-space isolation)', async () => {
    spaceSuppressed.add('space-B:a@b.com') // suppressed only in B
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 0, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['a@b.com'])
  })

  it('SKIPS an unknown (never opted-in) contact for a marketing campaign', async () => {
    contactConsent.set('a@b.com', 'unknown')
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 1, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['c@d.com'])
    expect(db.outreach.find((o) => o.email === 'a@b.com')!.status).toBe('suppressed')
  })

  it('SKIPS an explicitly unsubscribed contact', async () => {
    contactConsent.set('a@b.com', 'unsubscribed')
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })
})

describe('sendSpaceCampaign: daily cap', () => {
  it('refuses to send when the Space is already at the cap', async () => {
    // Seed the cap's worth of today's sends for space-A.
    for (let i = 0; i < DAILY_SEND_CAP; i++) {
      db.outreach.push({
        id: `seed${i}`,
        space_id: 'space-A',
        campaign_id: null,
        contact_id: null,
        email: `seed${i}@x.com`,
        status: 'sent',
        resend_id: 'r',
        error: null,
        created_at: new Date().toISOString(),
      })
    }
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/daily send limit/i)
    expect(sends).toHaveLength(0)
  })

  it('sends only up to the remaining budget', async () => {
    // Seed cap-1 so exactly ONE more may send.
    for (let i = 0; i < DAILY_SEND_CAP - 1; i++) {
      db.outreach.push({
        id: `seed${i}`,
        space_id: 'space-A',
        campaign_id: null,
        contact_id: null,
        email: `seed${i}@x.com`,
        status: 'sent',
        resend_id: 'r',
        error: null,
        created_at: new Date().toISOString(),
      })
    }
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data.sent).toBe(1) // only one slot left
    if (!('error' in r)) expect(r.data.notReached).toBe(1) // and the other person is not forgotten (LIVE-4644)
    expect(sends).toHaveLength(1)
  })

  it("a DIFFERENT Space's sends do not count against this Space's cap (isolation)", async () => {
    // Fill space-B to its cap; space-A must still be free to send.
    for (let i = 0; i < DAILY_SEND_CAP; i++) {
      db.outreach.push({
        id: `b${i}`,
        space_id: 'space-B',
        campaign_id: null,
        contact_id: null,
        email: `b${i}@x.com`,
        status: 'sent',
        resend_id: 'r',
        error: null,
        created_at: new Date().toISOString(),
      })
    }
    const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data.sent).toBe(1)
  })

  it("suppressed skips do NOT consume the daily budget count", async () => {
    // Seed exactly cap-1; then one suppressed + one real recipient. The suppressed one must not
    // count, so the real one still sends within budget.
    for (let i = 0; i < DAILY_SEND_CAP - 1; i++) {
      db.outreach.push({
        id: `seed${i}`,
        space_id: 'space-A',
        campaign_id: null,
        contact_id: null,
        email: `seed${i}@x.com`,
        status: 'sent',
        resend_id: 'r',
        error: null,
        created_at: new Date().toISOString(),
      })
    }
    globalSuppressed.add('skip@b.com')
    const r = await sendSpaceCampaign('space-A', {
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: recips('skip@b.com', 'real@b.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 1, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['real@b.com'])
  })
})

// ── The SYSTEM entry (cron + surfaces gated elsewhere) ───────────────────────────────────────────
//
// THE REGRESSION THIS LOCKS. sendSpaceCampaignSystem gated on
// `spaceFunctionAccess(space, 'email', null)` on the reasoning that a null role checks the
// space-level default. It does not: atLeastSpaceRole is fail-closed, so a null role clears no
// minimum and the email function's default min-role is 'admin'. The call was therefore ALWAYS
// false and this entry point refused EVERY send — the event Manage broadcast, the Space message
// center, the scheduled-campaign cron, and the drip runner alike. Nothing caught it because the
// cron's own test mocks this function out. It now asks spaceFunctionAvailable (enabled only).

describe('sendSpaceCampaignSystem: the system entry can actually send (ADR-1041)', () => {
  it('SENDS for a Space with email on, with no caller session and no space role', async () => {
    currentProfileId = null // no session at all: this is the cron's world
    const r = await sendSpaceCampaignSystem('space-A', {
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: recips('a@b.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 0, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['a@b.com'])
  })

  it('still refuses when the Space has the email function turned OFF', async () => {
    resolvedSpace = { ...resolvedSpace!, entitlements: { email: false } }
    const r = await sendSpaceCampaignSystem('space-A', {
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: recips('a@b.com'),
    })
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
  })

  it('still refuses for a Space that does not resolve', async () => {
    const r = await sendSpaceCampaignSystem('space-Z', {
      subject: 'Hi',
      html: '<p>x</p>',
      recipients: recips('a@b.com'),
    })
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
  })
})

// ── The consent LANE (ADR-1040) ──────────────────────────────────────────────────────────────────

describe('consentPurposeForLane (pure)', () => {
  it('EMAIL-147: relaxes the booking-host lane only with topic lifecycle', () => {
    expect(consentPurposeForLane('booking_host', 'lifecycle')).toBe('transactional')
    expect(consentPurposeForLane('booking_host', 'marketing')).toBe('marketing')
    expect(consentPurposeForLane('booking_host', 'events')).toBe('marketing')
    expect(consentPurposeForLane('marketing', 'lifecycle')).toBe('marketing')
  })

  it('relaxes to transactional ONLY for the event-host lane carrying topic events', () => {
    expect(consentPurposeForLane('event_host', 'events')).toBe('transactional')
  })

  it('holds the marketing bar when the lane claims event_host but the topic is not events', () => {
    expect(consentPurposeForLane('event_host', 'marketing')).toBe('marketing')
    expect(consentPurposeForLane('event_host', 'dispatches')).toBe('marketing')
  })

  it('holds the marketing bar for topic events on any other lane', () => {
    expect(consentPurposeForLane('marketing', 'events')).toBe('marketing')
    expect(consentPurposeForLane(undefined, 'events')).toBe('marketing')
  })
})

describe('sendSpaceCampaignSystem: the event-host consent lane', () => {
  beforeEach(() => {
    currentProfileId = null
  })

  const eventSend = (email: string) => ({
    subject: 'Doors at 7',
    html: '<p>x</p>',
    topic: 'events' as const,
    lane: 'event_host' as const,
    recipients: recips(email),
  })

  it('REACHES a guest who never opted in (the whole point: an RSVP list used to be empty)', async () => {
    contactConsent.set('guest@b.com', 'unknown')
    const r = await sendSpaceCampaignSystem('space-A', eventSend('guest@b.com'))
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 1, suppressed: 0, failed: 0 })
    expect(sends.map((s) => s.to)).toEqual(['guest@b.com'])
  })

  it('still carries the one-click unsubscribe headers', async () => {
    contactConsent.set('guest@b.com', 'unknown')
    await sendSpaceCampaignSystem('space-A', eventSend('guest@b.com'))
    expect(sends[0]!.headers!['List-Unsubscribe']).toContain('/unsubscribe?s=space-A')
    expect(sends[0]!.headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
  })

  it('STILL blocks a hard unsubscribe (transactional is not "no consent")', async () => {
    contactConsent.set('guest@b.com', 'unsubscribed')
    const r = await sendSpaceCampaignSystem('space-A', eventSend('guest@b.com'))
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })

  it('STILL blocks a suppressed address', async () => {
    globalSuppressed.add('guest@b.com')
    const r = await sendSpaceCampaignSystem('space-A', eventSend('guest@b.com'))
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })

  it('STILL refuses when the Space kill-switch is off', async () => {
    db.enabled.set('space-A', false)
    const r = await sendSpaceCampaignSystem('space-A', eventSend('guest@b.com'))
    expect('error' in r).toBe(true)
    expect(sends).toHaveLength(0)
  })

  it('does NOT relax marketing sent through the same lane', async () => {
    contactConsent.set('guest@b.com', 'unknown')
    const r = await sendSpaceCampaignSystem('space-A', {
      subject: 'Sale',
      html: '<p>x</p>',
      topic: 'marketing',
      lane: 'event_host',
      recipients: recips('guest@b.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })

  it('does NOT relax an events-topic campaign on the ordinary marketing lane', async () => {
    contactConsent.set('guest@b.com', 'unknown')
    const r = await sendSpaceCampaignSystem('space-A', {
      subject: 'Doors at 7',
      html: '<p>x</p>',
      topic: 'events',
      recipients: recips('guest@b.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })
})

describe('sendSpaceCampaign (interactive): the owner composer cannot reach the relaxed lane', () => {
  it('STRIPS a smuggled event_host lane and holds the marketing double opt-in', async () => {
    contactConsent.set('guest@b.com', 'unknown')
    const r = await sendSpaceCampaign('space-A', {
      subject: 'Doors at 7',
      html: '<p>x</p>',
      topic: 'events',
      lane: 'event_host',
      recipients: recips('guest@b.com'),
    })
    expect('error' in r).toBe(false)
    if (!('error' in r)) expect(r.data).toEqual({ sent: 0, suppressed: 1, failed: 0 })
    expect(sends).toHaveLength(0)
  })
})

describe('sendSpaceCampaign: cross-space isolation of writes', () => {
  it('writes outreach rows only for the sending Space', async () => {
    await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect(db.outreach.every((o) => o.space_id === 'space-A')).toBe(true)
  })

  it('a caller cannot send for a Space that does not resolve (no leak to another id)', async () => {
    const r = await sendSpaceCampaign('space-Z', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/not found/i)
    expect(sends).toHaveLength(0)
  })
})

// ── The drain half: runSpaceCampaignEmail moves the ledger row on ────────────────────────────────
// The regression this guards: the LIVE-099 outbox move originally enqueued the generic 'email'
// kind, whose handler discards sendRawEmail's provider id — so no campaign row could ever leave
// 'queued', and the resend_id-matching webhooks (bounce suppression, engagement) were blind to
// every campaign recipient. These tests pin the whole contract: the loop enqueues the DEDICATED
// kind carrying its ledger row id, and the handler writes the provider id back.

describe('deliverSpaceCampaign ⇄ runSpaceCampaignEmail: the ledger linkage', () => {
  it('deduplicates retries and rechecks opt-outs after queueing in a regular Space', async () => {
    const payload = { campaignId: 'regular', subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') }
    await sendSpaceCampaign('space-A', payload)
    await sendSpaceCampaign('space-A', { ...payload, recipients: recips(' A@B.com ') })
    expect(sends).toHaveLength(1)
    expect(db.outreach).toHaveLength(1)
    expect([...queuedKeys][0]).not.toContain('a@b.com')
    contactConsent.set('a@b.com', 'unsubscribed')
    await runSpaceCampaignEmail(sends[0] as unknown as Record<string, unknown>)
    expect(rawSends).toHaveLength(0)
    expect(db.outreach[0]?.status).toBe('failed')
  })

  it('enqueues the dedicated kind, with outreachSendId equal to the ledger row id', async () => {
    await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect(sends).toHaveLength(1)
    expect(sends[0].__kind).toBe(SPACE_CAMPAIGN_EMAIL_KIND)
    expect(sends[0].outreachSendId).toBeTruthy()
    const row = db.outreach.find((o) => o.id === sends[0].outreachSendId)
    expect(row?.status).toBe('queued')
  })

  it('moves the row to sent + resend_id when the provider accepts', async () => {
    db.outreach.push(seedQueuedRow('send-1'))
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'send-1' })
    expect(rawSends).toHaveLength(1)
    expect(rawSends[0].to).toBe('a@b.com')
    const row = db.outreach.find((o) => o.id === 'send-1')
    expect(row?.status).toBe('sent')
    expect(row?.resend_id).toBe('resend-id-xyz')
  })

  it('passes the per-Space sender identity and headers through to the provider', async () => {
    db.outreach.push(seedQueuedRow('send-2'))
    await runSpaceCampaignEmail({
      to: 'a@b.com',
      subject: 'Hi',
      html: '<p>x</p>',
      from: 'River Studio <noreply@send.example>',
      headers: { 'List-Unsubscribe': '<https://x>' },
      outreachSendId: 'send-2',
    })
    expect(rawSends[0].from).toBe('River Studio <noreply@send.example>')
    expect(rawSends[0].headers?.['List-Unsubscribe']).toBe('<https://x>')
  })

  it('marks the row failed when sending is disabled (provider id null)', async () => {
    nextSendId = null
    db.outreach.push(seedQueuedRow('send-3'))
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'send-3' })
    const row = db.outreach.find((o) => o.id === 'send-3')
    expect(row?.status).toBe('failed')
    expect(row?.error).toMatch(/disabled|suppressed/i)
  })

  it('THROWS on a provider error so the outbox retries, leaving the row queued', async () => {
    throwOnSend = true
    db.outreach.push(seedQueuedRow('send-4'))
    await expect(
      runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'send-4' }),
    ).rejects.toThrow(/provider boom/)
    const row = db.outreach.find((o) => o.id === 'send-4')
    expect(row?.status).toBe('queued')
  })

  it('does not regress a row a webhook already moved on (guarded to still-queued)', async () => {
    db.outreach.push({ ...seedQueuedRow('send-5'), status: 'bounced' })
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'send-5' })
    const row = db.outreach.find((o) => o.id === 'send-5')
    expect(row?.status).toBe('bounced')
  })

  it('rejects a malformed job so it dead-letters instead of silently succeeding', async () => {
    await expect(runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi' })).rejects.toThrow(/outreachSendId/)
  })
})

function seedQueuedRow(id: string) {
  return {
    id,
    space_id: 'space-A',
    campaign_id: null,
    contact_id: null,
    email: 'a@b.com',
    status: 'queued',
    resend_id: null,
    error: null,
    created_at: new Date().toISOString(),
  }
}

// ── LIVE-727: a suspended or archived Space sends nothing, and its queued jobs are cancelled ────────
// The finding: /admin/spaces suspend flipped spaces.status and no send path read it, so a suspended
// Space's broadcasts, scheduled campaigns and drips kept sending. The delivery core now refuses a Space
// that is not active (nothing queued, nothing ledgered), and the drain re-checks right before the
// provider call, so a job queued before the suspension is cancelled with a visible ledger note.

describe('spaceEmailHold (pure, fail-closed)', () => {
  it('lets only an ACTIVE Space send', () => {
    expect(spaceEmailHold('active')).toBeNull()
    expect(spaceEmailHold('suspended')).toBe('space_suspended')
    expect(spaceEmailHold('archived')).toBe('space_not_active')
    expect(spaceEmailHold(null)).toBe('space_not_active')
    expect(spaceEmailHold(undefined)).toBe('space_not_active')
    expect(spaceEmailHold('ACTIVE ')).toBe('space_not_active')
  })
})

describe('deliverSpaceCampaign: a Space that is not active sends nothing (LIVE-727)', () => {
  for (const status of ['suspended', 'archived']) {
    it(`the owner composer refuses a Space that is ${status}: nothing queued, nothing ledgered`, async () => {
      resolvedSpace = { ...resolvedSpace!, status }
      const r = await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com', 'c@d.com') })
      expect(r).toEqual({ error: SPACE_NOT_ACTIVE_EMAIL_ERROR })
      expect(sends).toHaveLength(0)
      expect(db.outreach).toHaveLength(0)
    })

    it(`the system entry (cron, drips, event broadcast) refuses a Space that is ${status}`, async () => {
      resolvedSpace = { ...resolvedSpace!, status }
      const r = await sendSpaceCampaignSystem('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
      expect(r).toEqual({ error: SPACE_NOT_ACTIVE_EMAIL_ERROR })
      expect(sends).toHaveLength(0)
      expect(db.outreach).toHaveLength(0)
    })
  }

  it('an active Space still sends, and each job carries its spaceId for the drain re-check', async () => {
    const r = await sendSpaceCampaignSystem('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect('error' in r).toBe(false)
    expect(sends).toHaveLength(1)
    expect((sends[0] as Record<string, unknown>).spaceId).toBe('space-A')
  })
})

describe('runSpaceCampaignEmail: the drain cancels a queued job whose Space was suspended (LIVE-727)', () => {
  it('a job queued while active, drained after the suspension, never reaches the provider', async () => {
    await sendSpaceCampaign('space-A', { subject: 'Hi', html: '<p>x</p>', recipients: recips('a@b.com') })
    expect(sends).toHaveLength(1)
    db.status.set('space-A', 'suspended') // staff suspend the Space while the bulk job waits in the outbox
    await runSpaceCampaignEmail(sends[0] as unknown as Record<string, unknown>)
    expect(rawSends).toHaveLength(0)
    const row = db.outreach.find((o) => o.id === sends[0].outreachSendId)
    expect(row?.status).toBe('failed')
    expect(row?.error).toMatch(/suspended/)
  })

  it('a job queued BEFORE this change (no spaceId) resolves its Space through its ledger row', async () => {
    db.outreach.push(seedQueuedRow('legacy-1'))
    db.status.set('space-A', 'archived')
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'legacy-1' })
    expect(rawSends).toHaveLength(0)
    expect(db.outreach.find((o) => o.id === 'legacy-1')?.status).toBe('failed')
  })

  it('reads the status of the job\'s OWN Space (another Space being suspended does not stop it)', async () => {
    db.outreach.push(seedQueuedRow('own-1'))
    db.status.set('space-B', 'suspended')
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'own-1', spaceId: 'space-A' })
    expect(rawSends).toHaveLength(1)
    expect(db.outreach.find((o) => o.id === 'own-1')?.status).toBe('sent')
  })

  it('a status read error THROWS (the outbox retries) and sends nothing, leaving the row queued', async () => {
    db.outreach.push(seedQueuedRow('blip-1'))
    db.statusReadError = true
    await expect(
      runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'blip-1', spaceId: 'space-A' }),
    ).rejects.toThrow(/space status/)
    expect(rawSends).toHaveLength(0)
    expect(db.outreach.find((o) => o.id === 'blip-1')?.status).toBe('queued')
  })

  it('a job whose Space cannot be identified at all is not sent (fail-closed)', async () => {
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'no-such-row' })
    expect(rawSends).toHaveLength(0)
  })

  it('a deleted Space (no spaces row) is not sent either', async () => {
    db.outreach.push({ ...seedQueuedRow('gone-1'), space_id: 'space-gone' })
    await runSpaceCampaignEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', outreachSendId: 'gone-1' })
    expect(rawSends).toHaveLength(0)
    expect(db.outreach.find((o) => o.id === 'gone-1')?.status).toBe('failed')
  })
})

it('keeps preview, delayed opt-outs, the delivery ledger and Relay attributions aligned on replay', async () => {
  const { summarizeAudienceEligibility } = await import('./audience-eligibility')
  const { threadContext } = await import('@/lib/crm/thread-context')
  const recipients = ['yes', 'optout', 'duplicate', 'suppressed'].map((id) => ({
    contactId: id, email: (id === 'duplicate' ? 'yes' : id) + '@example.test',
  }))
  const blocked = 'suppressed@example.test'
  globalSuppressed.add(blocked)
  const preview = summarizeAudienceEligibility(
    recipients.map(r => ({ email: r.email, consentState: 'subscribed' })), 'marketing', globalSuppressed, new Set(),
  )
  expect(preview).toMatchObject({ matched: 4, eligible: 2, excluded: { duplicate: 1, suppressed: 1 } })
  await sendSpaceCampaign('space-A', { campaignId: 'launch', subject: 'Local', html: '<p>Hello</p>', recipients })
  expect(sends).toHaveLength(2)
  contactConsent.set('optout@example.test', 'unsubscribed')
  for (const job of [...sends, ...sends]) await runSpaceCampaignEmail({ ...job })
  expect(rawSends.map(s => s.to)).toEqual(['yes@example.test'])
  const seen = await threadContext('space-A', 'yes', 'launch', true)
  expect(seen?.campaigns).toMatchObject([{ id: 'launch', related: true }])
  for (const [space, contact] of [['space-A','optout'],['space-A','suppressed'],['space-B','yes']]) {
    expect((await threadContext(space, contact, 'launch', true))?.campaigns).toEqual([])
  }
  expect((await threadContext('space-A', 'yes', 'launch', false))?.campaigns).toBeUndefined()
})

it('stops jobs when email is disabled after queueing and refuses jobs with a mismatched ledger identity', async () => {
  const row = seedQueuedRow('guarded')
  db.outreach.push(row)
  const job = { spaceId: 'space-A', to: row.email, subject: 'Local', outreachSendId: row.id }
  await expect(runSpaceCampaignEmail({ ...job, spaceId: 'space-B' })).rejects.toThrow(/ledger/)
  await expect(runSpaceCampaignEmail({ ...job, to: 'other@example.test' })).rejects.toThrow(/ledger/)
  expect(row.status).toBe('queued')
  db.enabled.set('space-A', false)
  await runSpaceCampaignEmail(job)
  expect(rawSends).toHaveLength(0)
  expect(row.status).toBe('failed')
})

// Same sender ledger read by Relay through the operator's ordinary client.
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from(table: string) {
      const rows: Record<string, unknown>[] = table === 'outreach_sends' ? db.outreach
        : table === 'campaigns' ? [{ id: 'launch', space_id: 'space-A', subject: 'Local' }]
        : ['space-A', 'space-B'].flatMap(space_id => ['yes','optout','suppressed'].map(id =>
          ({ id, space_id, consent_state: contactConsent.get(id+'@example.test') ?? 'subscribed' })))
      let data = rows
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { data = data.filter(r => r[key] === value); return query },
        in: (key: string, values: unknown[]) => { data = data.filter(r => values.includes(r[key])); return query },
        order: () => query,
        maybeSingle: async () => ({ data: data[0] ?? null }),
        limit: async (n: number) => ({ data: data.slice(0, n) }),
        then: (resolve: (result: unknown) => void) => resolve({ data }),
      }
      return query
    },
  }),
}))
