import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATEGORY_KEYS } from './budget-core'
import { ALSO_COMMON, USUAL_VENDORS, buildVendors, looksLikeSecret, nextBillingDay, peopleWithAccess, toVendor, usualNotAdded, vendorColumns, vendorFormSchema, type Vendor } from './vendors-core'

const TODAY = '2026-12-14'
const ANA = '11111111-1111-4111-8111-111111111111'
const BEN = '22222222-2222-4222-8222-222222222222'
const GONE = '33333333-3333-4333-8333-333333333333'

const stored = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  name: 'Vercel',
  purpose: 'Hosts the site.',
  category: 'hosting',
  owner_profile_id: ANA,
  access: [{ profileId: BEN, name: '', level: 'admin' }],
  login_method: 'SSO with Google',
  monthly_cost_cents: 2000,
  billing_day: 5,
  renews_on: null,
  plan: 'Pro',
  account_ref: 'team@example.com',
  status: 'active',
  notes: null,
  dashboard_url: 'https://vercel.com/dashboard',
  last_reviewed_on: '2026-12-01',
  archived_at: null,
  ...over,
})
const one = (over: Record<string, unknown> = {}): Vendor => toVendor(stored(over))!

const form = (over: Record<string, unknown> = {}) => ({
  id: null,
  name: 'Vercel',
  purpose: '',
  category: 'hosting',
  ownerId: '',
  access: [{ profileId: '', name: '', level: 'member' }],
  loginMethod: 'Shared login in the password manager',
  monthlyCostCents: null,
  billingDay: null,
  renewsOn: '',
  plan: '',
  accountRef: '',
  status: 'active',
  notes: '',
  dashboardUrl: '',
  lastReviewedOn: '',
  ...over,
})

describe('the usual list', () => {
  it('only lists a service this codebase can be shown to use', () => {
    for (const u of USUAL_VENDORS) {
      expect(readFileSync(u.evidence.file, 'utf8'), `${u.name}: ${u.evidence.text} in ${u.evidence.file}`).toContain(u.evidence.text)
      expect(CATEGORY_KEYS).toContain(u.category)
    }
    expect(new Set(USUAL_VENDORS.map((u) => u.name)).size).toBe(USUAL_VENDORS.length)
  })

  it('keeps what the code cannot prove on a separate list', () => {
    expect(ALSO_COMMON).toContain('Notion')
    expect(ALSO_COMMON).toContain('The domain registrar')
    for (const name of ALSO_COMMON) expect(USUAL_VENDORS.some((u) => u.name === name)).toBe(false)
  })

  it('offers only what is not in the register yet, whatever the capitals, and offers an archived one again', () => {
    const left = usualNotAdded([{ name: ' vercel ', archivedAt: null }, { name: 'Stripe', archivedAt: '2026-12-01T00:00:00Z' }])
    expect(left.some((u) => u.name === 'Vercel')).toBe(false)
    expect(left.some((u) => u.name === 'Stripe')).toBe(true)
    expect(left).toHaveLength(USUAL_VENDORS.length - 1)
  })
})

describe('no secrets', () => {
  it('sees a key, a token or a typed password', () => {
    for (const bad of [
      'sk_live_abcdef1234567890',
      'the key is sk-ant-api03-abcdefghijklmnop',
      'ghp_abcdefghijklmnopqrstuvwxyz0123',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc',
      '-----BEGIN RSA PRIVATE KEY-----',
      'password: hunter2',
      'API key = abc123',
    ]) expect(looksLikeSecret(bad), bad).toBe(true)
  })

  it('lets a person say where a login is kept', () => {
    for (const fine of ['Shared login in the password manager', 'SSO with Google', 'The token lives in Vercel', 'Ask Daniel for the password']) expect(looksLikeSecret(fine), fine).toBe(false)
  })

  it('refuses the whole form when any field holds one, and names why', () => {
    for (const field of ['loginMethod', 'notes', 'accountRef', 'purpose', 'plan']) {
      const parsed = vendorFormSchema.safeParse(form({ [field]: 'password: hunter2' }))
      expect(parsed.success, field).toBe(false)
      expect(parsed.error!.issues[0]!.message).toMatch(/Never store one here/)
    }
    expect(vendorFormSchema.safeParse(form()).success).toBe(true)
  })
})

describe('the form', () => {
  it('drops empty access rows and keeps a typed name only when no account is picked', () => {
    const parsed = vendorFormSchema.parse(
      form({
        access: [
          { profileId: ANA, name: 'ignored', level: 'owner' },
          { profileId: '', name: '', level: 'member' },
          { profileId: '', name: 'Our bookkeeper', level: 'billing' },
        ],
      }),
    )
    expect(parsed.access).toEqual([
      { profileId: ANA, name: '', level: 'owner' },
      { profileId: null, name: 'Our bookkeeper', level: 'billing' },
    ])
    expect(vendorColumns(parsed)).toMatchObject({ name: 'Vercel', owner_profile_id: null, monthly_cost_cents: null, renews_on: null })
  })

  it('refuses a billing day outside 1 to 31 and a dashboard link that is not https', () => {
    expect(vendorFormSchema.safeParse(form({ billingDay: 32 })).success).toBe(false)
    expect(vendorFormSchema.safeParse(form({ dashboardUrl: 'http://example.com' })).success).toBe(false)
    expect(vendorFormSchema.safeParse(form({ billingDay: 31, dashboardUrl: 'https://example.com' })).success).toBe(true)
  })
})

describe('who can get in', () => {
  it('counts the owner once, on the list or not', () => {
    expect(peopleWithAccess(one())).toHaveLength(2)
    expect(peopleWithAccess(one({ access: [{ profileId: ANA, name: '', level: 'owner' }] }))).toHaveLength(1)
    expect(peopleWithAccess(one({ owner_profile_id: null, access: [] }))).toHaveLength(0)
  })
})

describe('the board', () => {
  const team = new Set([ANA, BEN])

  it('flags a service fewer than two people can get into', () => {
    const board = buildVendors([one(), one({ id: 'v2', name: 'Stripe', access: [] }), one({ id: 'v3', name: 'Zoom', owner_profile_id: null, access: [] })], TODAY, team)
    expect(board.rows.filter((r) => r.singleAccess).map((r) => r.name)).toEqual(['Stripe', 'Zoom'])
    expect(board.singleAccess).toBe(2)
    expect(board.rows.find((r) => r.name === 'Zoom')!.accessCount).toBe(0)
  })

  it('counts a renewal in the next 30 days, and flags a date that has passed without counting it', () => {
    const board = buildVendors(
      [one({ renews_on: '2026-12-20' }), one({ id: 'v2', name: 'Zoom', renews_on: '2027-01-13' }), one({ id: 'v3', name: 'Sentry', renews_on: '2027-01-14' }), one({ id: 'v4', name: 'Resend', renews_on: '2026-12-01' })],
      TODAY,
      team,
    )
    expect(board.renewals30d).toBe(2)
    expect(board.rows.find((r) => r.name === 'Vercel')!.renewsInDays).toBe(6)
    expect(board.rows.find((r) => r.name === 'Sentry')!.renewsSoon).toBe(false)
    expect(board.rows.find((r) => r.name === 'Resend')).toMatchObject({ renewalPassed: true, renewsSoon: false })
  })

  it('calls a service stale when it was never reviewed or not in 90 days', () => {
    const board = buildVendors([one(), one({ id: 'v2', name: 'Zoom', last_reviewed_on: null }), one({ id: 'v3', name: 'Sentry', last_reviewed_on: '2026-09-01' })], TODAY, team)
    expect(board.rows.filter((r) => r.staleReview).map((r) => r.name)).toEqual(['Sentry', 'Zoom'])
    expect(board.staleReview).toBe(2)
  })

  it('notices a person with access who left the Team, and says nothing when the Team is not known', () => {
    const vendors = [one({ access: [{ profileId: GONE, name: '', level: 'admin' }, { profileId: null, name: 'A contractor', level: 'member' }] })]
    const known = buildVendors(vendors, TODAY, team)
    expect(known.rows[0]!.formerIds).toEqual([GONE])
    expect(known.formerAccess).toBe(1)
    expect(known.uncheckedNames).toBe(true)
    const unknown = buildVendors(vendors, TODAY, null)
    expect(unknown.rows[0]!.formerIds).toEqual([])
    expect(unknown.formerAccess).toBeNull()
  })

  it('adds up the monthly cost of what is in use, and never counts a missing cost as zero', () => {
    const board = buildVendors(
      [one(), one({ id: 'v2', name: 'Zoom', monthly_cost_cents: null }), one({ id: 'v3', name: 'Old tool', status: 'cancelled', monthly_cost_cents: 9900 }), one({ id: 'v4', name: 'Sentry', status: 'trial', monthly_cost_cents: 0 })],
      TODAY,
      team,
    )
    expect(board.monthlyCostCents).toBe(2000)
    expect(board.costMissing).toBe(1)
    expect(board.active).toBe(3)
    expect(buildVendors([one({ monthly_cost_cents: null })], TODAY, team).monthlyCostCents).toBeNull()
  })

  it('flags nothing on a cancelled service, and keeps an archived one off the board', () => {
    const board = buildVendors([one({ status: 'cancelled', access: [], owner_profile_id: null, last_reviewed_on: null, renews_on: '2026-12-20' }), one({ id: 'v2', name: 'Gone', archived_at: '2026-12-01T00:00:00Z' })], TODAY, team)
    expect(board.rows).toHaveLength(1)
    expect(board.rows[0]).toMatchObject({ singleAccess: false, staleReview: false, renewsSoon: false, nextBillOn: null })
    expect(board.archived.map((v) => v.name)).toEqual(['Gone'])
    expect(board.active).toBe(0)
  })
})

describe('the next bill', () => {
  it('lands this month when the day has not come, else next month', () => {
    expect(nextBillingDay(20, TODAY)).toBe('2026-12-20')
    expect(nextBillingDay(14, TODAY)).toBe('2026-12-14')
    expect(nextBillingDay(5, TODAY)).toBe('2027-01-05')
  })

  it('lands on the last day of a short month', () => {
    expect(nextBillingDay(31, '2027-02-10')).toBe('2027-02-28')
    expect(nextBillingDay(31, '2027-04-30')).toBe('2027-04-30')
  })
})
