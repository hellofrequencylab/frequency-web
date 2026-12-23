import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// LIVE-4815. Insights showed zeros, empty tables and "Nothing needs attention" when a read had failed, and
// stopped counting at the 1,000 rows one response holds.

const m = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, down: new Set<string>() }))
function table(name: string) {
  let window: [number, number] = [0, 999]
  let head = false
  let within: unknown[] | null = null
  const q: Record<string, unknown> = {}
  for (const k of ['not', 'like', 'eq', 'order']) q[k] = () => q
  q.select = (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return q }
  q.in = (column: string, values: unknown[]) => { if (column === 'id') within = values; return q }
  q.range = (a: number, b: number) => { window = [a, Math.min(b, a + 999)]; return q }
  q.limit = (n: number) => { window = [0, n - 1]; return q }
  q.then = (done: (v: unknown) => unknown) => {
    const all = (m.rows[name] ?? []).filter((r) => !within || within.includes((r as { id: string }).id))
    return Promise.resolve(m.down.has(name) ? { data: null, count: null, error: { message: 'down' } } : { data: head ? null : all.slice(window[0], window[1] + 1), count: all.length, error: null }).then(done)
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: table, rpc: (name: string) => table(name) }),
}))
const { getReferralStats } = await import('@/lib/referral/stats')
const { getAcquisitionRollup } = await import('@/lib/attribution/rollup')
const { getMarketingIntel } = await import('./marketing-intel')
const { getOutcomeReport } = await import('./outcomes')
const { readSiteWatch, siteHealthSummary } = await import('@/lib/site-watch/run')
const { SiteWatchCard } = await import('@/components/dashboards/cards/site-watch')
const { ReferralsSection } = await import('@/components/admin/insights/referrals-section')
const { OutcomesTab } = await import('@/components/admin/insights/outcomes-tab')

beforeEach(() => { m.rows = {}; m.down.clear() })

describe('counts past the first thousand rows', () => {
  it('referrals', async () => {
    m.rows.profiles = Array.from({ length: 2300 }, (_, i) => ({ id: `p${i}`, referred_by_profile_id: `p${i % 150}`, display_name: `Member ${i}`, handle: `m${i}` }))
    const stats = await getReferralStats()
    expect(stats.signups).toBe(2300)
    expect(stats.topReferrers[0].name).toMatch(/^Member \d+$/)
  })
  it('member sources', async () => {
    m.rows.member_tags = Array.from({ length: 1200 }, (_, i) => ({ profile_id: `p${i}`, tag_key: 'source_qr', assigned_at: null }))
    m.rows.profiles = Array.from({ length: 1500 }, (_, i) => ({ id: `p${i}` }))
    expect(await getAcquisitionRollup()).toMatchObject({ attributed: 1200, totalMembers: 1500 })
  })
})

describe('a failed read is never a zero', () => {
  it.each<[string, string, () => Promise<unknown>]>([
    ['referral rewards', 'reward_grants', getReferralStats],
    ['member sources', 'member_tags', getAcquisitionRollup],
    ['the member count', 'profiles', getAcquisitionRollup],
    ['growth', 'mkt_growth', getMarketingIntel],
    ['challenge outcomes', 'challenge_outcomes', () => getOutcomeReport()],
    ['circles', 'circles', () => getOutcomeReport()],
    ['journey takes', 'journey_enrollments', () => getOutcomeReport()],
    ['Site Watch findings', 'site_watch_findings', () => readSiteWatch()],
    ['Site Watch runs', 'site_watch_runs', () => readSiteWatch()],
  ])('%s', async (_label, name, read) => {
    m.down.add(name)
    await expect(read()).rejects.toThrow()
  })

  it('the sections say so in place of their numbers', async () => {
    for (const name of ['reward_grants', 'circles', 'site_watch_findings']) m.down.add(name)
    for (const section of [await ReferralsSection(), await OutcomesTab(), await SiteWatchCard({} as never)]) {
      expect(renderToStaticMarkup(section as React.ReactElement)).toContain('could not be read just now')
    }
  })

  it('Vera does not call the site healthy when the findings could not be read', async () => {
    m.rows.site_watch_runs = [{ ran_at: '2026-12-22T12:30:00Z', sources: {} }]
    expect(await siteHealthSummary()).toContain('Nothing open')
    m.down.add('site_watch_findings')
    expect(await siteHealthSummary()).toContain('could not be read')
  })
})
