import { beforeEach, describe, expect, it, vi } from 'vitest'

// The loader against fakes for its four sources: the settings row, Money, Host health and the grants pipeline.

type Row = Record<string, unknown>
const db: { row: Row | null; readError: boolean; writeError: boolean; upserts: Row[] } = { row: null, readError: false, writeError: false, upserts: [] }
const money: { value: unknown; throws: boolean } = { value: null, throws: false }
const hosts: { value: unknown } = { value: null }
const grants: { value: { wonCents: number | null; available: boolean }; throws: boolean } = { value: { wonCents: 0, available: true }, throws: false }

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table !== 'platform_settings') throw new Error(`unexpected table ${table}`)
      return {
        select: () => ({ eq: (_c: string, key: string) => ({ maybeSingle: async () => (db.readError ? { data: null, error: { message: 'down' } } : { data: key === 'ops_goals' ? db.row : null, error: null }) }) }),
        upsert: async (row: Row) => {
          if (db.writeError) return { error: { message: 'down' } }
          db.upserts.push(row)
          db.row = { value: row.value }
          return { error: null }
        },
      }
    },
  }),
}))
vi.mock('./money', () => ({
  loadMoney: async () => {
    if (money.throws) throw new Error('boom')
    return money.value
  },
}))
vi.mock('./host-health', () => ({ loadHostHealthSummary: async () => hosts.value }))
vi.mock('./grants', () => ({
  loadGrantsSummary: async () => {
    if (grants.throws) throw new Error('boom')
    return grants.value
  },
}))

import { loadGoals, loadGoalsSummary, readGoalsSettings, saveGoalsSettings } from './goals'

const NOW = new Date('2026-12-14T20:00:00Z')
const moneyView = (over: Row = {}) => ({ summary: { available: true, partial: false, mrrCents: 15_924, ...over }, mrr: { prepaidCount: 4 } })
const hostSummary = (weekly: number | null) => ({ outsideHostsWeekly: weekly, available: weekly !== null })

beforeEach(() => {
  db.row = null
  db.readError = false
  db.writeError = false
  db.upserts = []
  money.value = moneyView()
  money.throws = false
  hosts.value = hostSummary(0)
  grants.value = { wonCents: 0, available: true }
  grants.throws = false
})

describe('loadGoalsSummary', () => {
  it('returns the card shape with production numbers, nothing entered by hand and no grant won', async () => {
    const s = await loadGoalsSummary({ now: NOW })
    expect(s).toMatchObject({ doneCount: 0, total: 6, available: true, href: '/admin/goals' })
    expect(s.goals).toEqual([
      { key: 'founding_members', label: 'Paid Founding Members', current: 4, target: 40, unit: 'count', percent: 10, status: 'in_progress', href: '/admin/money' },
      { key: 'weekly_hosts', label: 'Outside hosts with weekly RSVPs', current: 0, target: 20, unit: 'count', percent: 0, status: 'not_started', href: '/admin/hosts' },
      { key: 'mrr', label: 'Monthly recurring revenue', current: 15_924, target: 2_000_000, unit: 'cents', percent: 0, status: 'in_progress', href: '/admin/money' },
      { key: 'grant', label: 'First grant or sponsorship', current: 0, target: 2_500_000, unit: 'cents', percent: 0, status: 'not_started', href: '/admin/grants' },
      { key: 'council', label: "First Women's Council convened", current: 0, target: 1, unit: 'status', percent: 0, status: 'not_started', href: '/admin/goals' },
      { key: 'rhythm', label: 'Documented operating rhythm', current: 0, target: 1, unit: 'status', percent: 0, status: 'not_started', href: '/admin/goals' },
    ])
  })

  it('says not available, with no numbers, when nothing answers', async () => {
    db.readError = true
    money.throws = true
    hosts.value = hostSummary(null)
    grants.value = { wonCents: null, available: false }
    const s = await loadGoalsSummary({ now: NOW })
    expect(s.available).toBe(false)
    expect(s.goals).toHaveLength(6)
    for (const g of s.goals) expect(g).toMatchObject({ current: null, percent: null, status: null })
  })
})

describe('loadGoals', () => {
  it('leaves the money goals without a value when Money says its numbers cannot be trusted', async () => {
    money.value = moneyView({ available: false, mrrCents: 0 })
    const view = await loadGoals({ now: NOW })
    const g = Object.fromEntries(view.goals.map((x) => [x.key, x]))
    expect(g.founding_members.current).toBeNull()
    expect(g.mrr.current).toBeNull()
    expect(g.weekly_hosts.current).toBe(0)
    expect(view.missing).toContain('Money')
    expect(view.available).toBe(true)
  })

  it('leaves the host goal without a value when Host health is not available', async () => {
    hosts.value = hostSummary(null)
    const view = await loadGoals({ now: NOW })
    expect(view.goals.find((g) => g.key === 'weekly_hosts')).toMatchObject({ current: null, status: null })
    expect(view.missing).toContain('Host health')
  })

  it('keeps the live goals and hides the edit form when the settings cannot be read', async () => {
    db.readError = true
    const view = await loadGoals({ now: NOW })
    expect(view.settings).toBeNull()
    expect(view.goals.find((g) => g.key === 'founding_members')?.current).toBe(4)
    expect(view.goals.find((g) => g.key === 'council')?.current).toBeNull()
  })

  it('reads the stored start date, targets and hand entries', async () => {
    db.row = { value: JSON.stringify({ yearOneStarts: '2026-12-01', targets: { founding_members: 8 }, grant: { wonCents: 2_500_000, fiscalSponsorLive: true, note: '' }, council: { status: 'done', date: '2026-12-10', note: '' } }) }
    const view = await loadGoals({ now: NOW, grants: null })
    const g = Object.fromEntries(view.goals.map((x) => [x.key, x]))
    expect(view.clock).toMatchObject({ state: 'running', day: 14 })
    expect(g.founding_members).toMatchObject({ target: 8, status: 'on_pace' })
    expect(g.grant.status).toBe('done')
    expect(g.council.status).toBe('done')
    expect(view.doneCount).toBe(2)
  })

  it('reads the grant goal from the grants pipeline by default, not from the amount entered by hand', async () => {
    db.row = { value: JSON.stringify({ grant: { wonCents: 100, fiscalSponsorLive: true, note: '' } }) }
    grants.value = { wonCents: 2_600_000, available: true }
    const won = (await loadGoals({ now: NOW })).goals.find((g) => g.key === 'grant')
    expect(won).toMatchObject({ current: 2_600_000, byHand: false, status: 'done', href: '/admin/grants', sourceHref: '/admin/grants' })

    grants.value = { wonCents: 0, available: false }
    const down = await loadGoals({ now: NOW })
    expect(down.goals.find((g) => g.key === 'grant')).toMatchObject({ current: null, status: null, byHand: false })

    grants.throws = true
    const broken = await loadGoals({ now: NOW })
    expect(broken.goals.find((g) => g.key === 'grant')).toMatchObject({ current: null, status: null })
    expect(broken.missing).toContain('The grants pipeline')
  })

  it('swaps the hand-entered grant amount for an injected pipeline', async () => {
    db.row = { value: JSON.stringify({ grant: { wonCents: 100, fiscalSponsorLive: false, note: '' } }) }
    const piped = await loadGoals({ now: NOW, grants: async () => ({ wonCents: 750_000 }) })
    expect(piped.goals.find((g) => g.key === 'grant')).toMatchObject({ current: 750_000, byHand: false })
    const broken = await loadGoals({ now: NOW, grants: async () => { throw new Error('down') } })
    expect(broken.goals.find((g) => g.key === 'grant')).toMatchObject({ current: null, status: null })
    expect(broken.missing).toContain('The grants pipeline')
  })
})

describe('saveGoalsSettings', () => {
  it('lays the patch over what is stored and returns before and after', async () => {
    db.row = { value: JSON.stringify({ yearOneStarts: '2027-02-01' }) }
    const { before, after } = await saveGoalsSettings({ council: { status: 'in_progress', date: null, note: 'Inviting' } }, 'profile-1')
    expect(before.council.status).toBe('not_started')
    expect(after).toMatchObject({ yearOneStarts: '2027-02-01', council: { status: 'in_progress', note: 'Inviting' } })
    expect(db.upserts).toHaveLength(1)
    expect(db.upserts[0]).toMatchObject({ key: 'ops_goals', updated_by: 'profile-1' })
    expect(await readGoalsSettings()).toEqual(after)
  })

  it('refuses to write over settings it could not read', async () => {
    db.readError = true
    await expect(saveGoalsSettings({ yearOneStarts: null }, 'profile-1')).rejects.toThrow()
    expect(db.upserts).toHaveLength(0)
  })

  it('throws when the write fails', async () => {
    db.writeError = true
    await expect(saveGoalsSettings({ yearOneStarts: '2027-02-01' }, null)).rejects.toThrow('could not be saved')
  })
})
