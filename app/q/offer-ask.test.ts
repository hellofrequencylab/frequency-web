import { beforeEach, describe, expect, it, vi } from 'vitest'

// AN OFFER IS NOT A YES TO MARKETING (LIVE-4682, owner 2026-12-22). The resolver, the question, the answer and the
// lead engine are the real ones. MOCKED: the tables, the session, the rate limit and the suppression list.
type Row = Record<string, unknown>
const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const SPACE = 'space-1'
const fx = vi.hoisted(() => ({
  me: null as string | null, tables: {} as Record<string, Record<string, unknown>[]>, rpc: vi.fn(),
  suppressed: false, room: true, consentFails: false, limited: false, holders: ['maker'] as string[], n: 0,
}))
vi.mock('server-only', () => ({}))
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9' }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const all = (fx.tables[table] ??= [])
      let rows = all
      let write: null | { kind: 'insert' | 'update'; value: Row } = null
      const run = () => {
        if (write?.kind === 'insert') {
          if (table === 'contact_consents' && fx.consentFails) return { data: [], error: { message: 'down' } }
          const row = { id: `${table}-${++fx.n}`, ...write.value }
          all.push(row); write = null
          return { data: [row], error: null }
        }
        if (write?.kind === 'update') { const patch = write.value; rows.forEach((r) => Object.assign(r, patch)) }
        return { data: rows, error: null }
      }
      const b = {
        select: () => b, limit: () => b, order: () => b,
        insert: (v: Row | Row[]) => { write = { kind: 'insert', value: Array.isArray(v) ? v[0]! : v }; return b },
        update: (v: Row) => { write = { kind: 'update', value: v }; return b },
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => (r[c] ?? null) === v); return b },
        ilike: (c: string, v: string) => { rows = rows.filter((r) => String(r[c]).toLowerCase() === v.replace(/\\/g, '').toLowerCase()); return b },
        in: (c: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[c])); return b },
        maybeSingle: async () => { const r = run(); return { data: r.data[0] ?? null, error: r.error } },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      }
      return b
    },
    rpc: async (...a: unknown[]) => { fx.rpc(...a); return { data: null, error: null } },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.me }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => !fx.limited }))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => fx.suppressed }))
vi.mock('@/lib/crm/contact-allowance', () => ({ canAddSpaceContact: async () => fx.room }))
vi.mock('@/lib/crm/interactions', () => ({ recordContactInteraction: async () => null }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => true }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: true }) }))
vi.mock('@/app/c/[token]/route', () => ({ GET: async () => new Response(null, { status: 404 }) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => false }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/events/placement', () => ({ listSpaceEventCreatorIds: async () => fx.holders, listSpaceStewardIds: async () => fx.holders }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root' }))
vi.mock('@/lib/circles/join', () => ({ joinCircleAsMember: async () => ({}) }))

import { GET } from './[slug]/route'
import { answerOffer } from '@/app/(capture)/unlock/offer/[slug]/actions'
import { claimPendingLeadGrab, parseLeadGrab } from '@/lib/crm/lead-capture'
import { CONSENT_COOKIE } from '@/lib/consent/cookie-consent'

const scan = async (path = '/q/gift', headers: Record<string, string> = {}) => {
  const res = await GET(new Request('https://frequency.test' + path, { headers: { 'user-agent': BROWSER, cookie: CONSENT_COOKIE + '=granted', ...headers } }), { params: Promise.resolve({ slug: 'gift' }) })
  await new Promise((r) => setTimeout(r, 0))
  const to = new URL(res.headers.get('location')!)
  return { res, to: to.pathname + (to.searchParams.has('utm_source') ? '' : to.search) }
}
const answer = (over: Partial<Parameters<typeof answerOffer>[0]> = {}) =>
  answerOffer({ slug: 'gift', medium: 'qr', email: 'pat@example.test', agreed: false, company: '', ...over })
const contact = () => fx.tables.contacts!.find((c) => c.space_id === SPACE)
const code = (over: Row = {}): Row => ({
  id: 'c1', slug: 'gift', active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: '/free-tea', alt_target_url: null,
  switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: 'lead', owner_profile_id: 'maker', created_by: null, source_tag: 'offer',
  space_id: SPACE, splash: null, created_at: '2026-01-01T00:00:00.000Z', ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(fx, { me: null, suppressed: false, room: true, consentFails: false, limited: false, holders: ['maker'], n: 0 })
  fx.tables = {
    qr_codes: [code()],
    spaces: [{ id: SPACE, type: 'business', name: 'North Light', owner_profile_id: 'maker' }, { id: 'root', type: 'root', owner_profile_id: null }],
    contacts: [{ id: 'root-lee', email: 'lee@example.test', space_id: 'root', profile_id: 'lee', consent_state: 'subscribed', display_name: 'Lee', meta: {} }],
    contact_consents: [], lead_entry_points: [], lead_touchpoints: [],
  }
})

describe('scanning an offer code', () => {
  it('stops once to ask, saves nothing, and opens the offer on the way back', async () => {
    expect((await scan()).to).toBe('/unlock/offer/gift')
    expect((await scan('/q/gift?m=nfc')).to).toBe('/unlock/offer/gift?m=nfc')
    expect(contact()).toBeUndefined()
    expect(fx.rpc).not.toHaveBeenCalled()
    expect((await scan('/q/gift?offer=seen')).to).toBe('/free-tea')
    expect(fx.rpc).toHaveBeenCalledTimes(1)
  })
  it('never makes a signed-in member mailable by scanning', async () => {
    fx.me = 'lee'
    expect((await scan()).to).toBe('/unlock/offer/gift')
    expect((await scan('/q/gift?offer=seen')).to).toBe('/free-tea')
    expect(contact()).toMatchObject({ email: 'lee@example.test', consent_state: 'unknown' })
    expect(fx.tables.contact_consents).toEqual([])
  })
  it('does not ask a member who already answered, the maker, or a machine', async () => {
    fx.me = 'lee'
    fx.tables.contacts!.push({ id: 'c', email: 'lee@example.test', space_id: SPACE, consent_state: 'unsubscribed', meta: {} })
    expect((await scan()).to).toBe('/free-tea')
    expect(contact()!.consent_state).toBe('unsubscribed')
    fx.me = 'maker'
    expect((await scan()).to).toBe('/free-tea')
    fx.me = null
    expect((await scan('/q/gift', { 'user-agent': 'curl/8.0' })).to).toBe('/free-tea')
  })
  it('asks nothing on a code that is not an offer, or whose maker no longer holds the Space', async () => {
    fx.tables.qr_codes = [code({ source_tag: null })]
    expect((await scan()).to).toBe('/free-tea')
    fx.tables.qr_codes = [code()]
    fx.holders = []
    expect((await scan()).to).toBe('/free-tea')
  })
  it('leaves no promise of mail in the cookie, and an old cookie that has one is not a yes', async () => {
    const { res } = await scan('/q/gift?offer=seen')
    const kept = parseLeadGrab(res.headers.get('set-cookie')!.match(/fq_lead_grab=([^;]+)/)![1]!.replace(/%25/g, '%'))
    expect(kept).toMatchObject({ s: SPACE })
    expect(kept).not.toHaveProperty('o')
    await claimPendingLeadGrab('lee', { s: SPACE, d: 'space_qr', o: true })
    expect(contact()!.consent_state).toBe('unknown')
  })
})

describe('answering', () => {
  const words = 'Yes, North Light can email me news and offers. I can unsubscribe at any time.'
  it('opens the offer without a yes and keeps the email off the mailing list', async () => {
    expect(await answer()).toEqual({ to: '/q/gift?offer=seen' })
    expect(contact()).toMatchObject({ email: 'pat@example.test', consent_state: 'unknown' })
    expect(fx.tables.contact_consents).toEqual([])
  })
  it('stores the words and the time with a yes, once, and then makes the contact mailable', async () => {
    const before = Date.now()
    await answer({ agreed: true, medium: 'nfc' }).then((r) => expect(r).toEqual({ to: '/q/gift?offer=seen&m=nfc' }))
    await answer({ agreed: true })
    expect(contact()!.consent_state).toBe('subscribed')
    expect(fx.tables.contacts!.filter((c) => c.space_id === SPACE)).toHaveLength(1)
    expect(fx.tables.contact_consents).toHaveLength(1)
    const [row] = fx.tables.contact_consents!
    expect(row).toMatchObject({ contact_id: contact()!.id, space_id: SPACE, source: 'qr_offer', wording: words, page_path: '/unlock/offer/gift' })
    expect(Date.parse(row!.captured_at as string)).toBeGreaterThanOrEqual(before)
  })
  it('uses the account email for a signed-in member, never one from the browser', async () => {
    fx.me = 'lee'
    await answer({ agreed: true, email: 'someone.else@example.test' })
    expect(contact()).toMatchObject({ email: 'lee@example.test', consent_state: 'subscribed' })
    expect(fx.tables.contacts!.some((c) => c.email === 'someone.else@example.test')).toBe(false)
  })
  it('never brings back someone who said no', async () => {
    fx.tables.contacts!.push({ id: 'c', email: 'pat@example.test', space_id: SPACE, consent_state: 'unsubscribed', meta: {} })
    await answer({ agreed: true })
    expect(contact()!.consent_state).toBe('unsubscribed')
    fx.tables.contacts!.pop()
    fx.suppressed = true
    await answer({ agreed: true })
    expect(contact()!.consent_state).toBe('unknown')
    expect(fx.tables.contact_consents).toEqual([])
  })
  it('is not mailable when the record of the yes could not be stored', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    fx.consentFails = true
    expect(await answer({ agreed: true })).toEqual({ to: '/q/gift?offer=seen' })
    expect(contact()!.consent_state).toBe('unknown')
    quiet.mockRestore()
  })
  it('refuses a yes with no address, a bad address and too many tries, and saves nothing', async () => {
    expect(await answer({ agreed: true, email: '' })).toHaveProperty('error')
    expect(await answer({ email: 'pat' })).toHaveProperty('error')
    fx.limited = true
    expect(await answer({ agreed: true })).toHaveProperty('error')
    expect(contact()).toBeUndefined()
  })
  it('opens the offer and saves nothing for an empty answer, a machine, a full list or a code that is not an offer', async () => {
    const onward = { to: '/q/gift?offer=seen' }
    expect(await answer({ email: '' })).toEqual(onward)
    expect(await answer({ agreed: true, company: 'Bot Ltd' })).toEqual(onward)
    fx.room = false
    expect(await answer({ agreed: true })).toEqual(onward)
    fx.room = true
    fx.tables.qr_codes = [code({ source_tag: null })]
    expect(await answer({ agreed: true })).toEqual(onward)
    expect(contact()).toBeUndefined()
  })
})
