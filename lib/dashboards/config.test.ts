import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DASHBOARD_CARDS } from './cards'
import { DEFAULT_DASHBOARDS, canSeeCard, dashboardTabs, parseDashboardSet, pickDashboard, visibleCards } from './config'

const ID = '11111111-2222-3333-4444-555555555555'
const viewer = (over: Partial<Parameters<typeof pickDashboard>[1]> = {}) => ({ profileId: ID, webRole: 'admin' as const, staffRole: null, ...over })

describe('role dashboards (LIVE-3730)', () => {
  it('ships Default, Janitor and COO, with Owner on Janitor and Operations on COO', () => {
    expect(DEFAULT_DASHBOARDS.dashboards.map((d) => d.key)).toEqual(['default', 'janitor', 'coo'])
    expect(DEFAULT_DASHBOARDS.byRole).toEqual({ owner: 'janitor', operations: 'coo' })
  })

  it('picks by pin, then staff role, then the default', () => {
    expect(pickDashboard(DEFAULT_DASHBOARDS, viewer()).key).toBe('default')
    expect(pickDashboard(DEFAULT_DASHBOARDS, viewer({ webRole: 'janitor' })).key).toBe('janitor')
    expect(pickDashboard(DEFAULT_DASHBOARDS, viewer({ staffRole: 'operations' })).key).toBe('coo')
    const pinned = { ...DEFAULT_DASHBOARDS, byPerson: { [ID]: 'coo' } }
    expect(pickDashboard(pinned, viewer({ webRole: 'janitor' })).key).toBe('coo')
  })

  it('reads a broken or hostile value back as a valid set', () => {
    expect(parseDashboardSet('not json')).toEqual(DEFAULT_DASHBOARDS)
    expect(parseDashboardSet(null)).toEqual(DEFAULT_DASHBOARDS)
    const set = parseDashboardSet({
      dashboards: [{ key: 'ops', name: ' Ops ', cards: ['site-watch', 'nope', 'site-watch'] }, { key: 'BAD KEY', cards: [] }],
      defaultKey: 'missing',
      byRole: { owner: 'ops', wizard: 'ops', admin: 'gone' },
      byPerson: { [ID]: 'ops', 'not-a-uuid': 'ops' },
    })
    expect(set.dashboards).toEqual([{ key: 'ops', name: 'Ops', description: '', cards: ['site-watch'] }])
    expect(set.defaultKey).toBe('ops')
    expect(set.byRole).toEqual({ owner: 'ops' })
    expect(set.byPerson).toEqual({ [ID]: 'ops' })
  })

  it('hides a card whose data the viewer may not see, and shows the Janitor everything', () => {
    const money = DASHBOARD_CARDS.find((c) => c.need && c.need !== 'janitor' && c.need.domain === 'finance')!
    expect(canSeeCard(money, { webRole: 'none', staffRole: 'support' })).toBe(false)
    expect(canSeeCard(money, { webRole: 'janitor', staffRole: null })).toBe(true)
    const janitor = DEFAULT_DASHBOARDS.dashboards.find((d) => d.key === 'janitor')!
    expect(visibleCards(janitor, { webRole: 'janitor', staffRole: null })).toHaveLength(janitor.cards.length)
  })

  it('offers every dashboard as a tab to the Janitor and Admin, and only own + default to others', () => {
    expect(dashboardTabs(DEFAULT_DASHBOARDS, viewer({ webRole: 'janitor' })).map((d) => d.key)).toEqual(['janitor', 'default', 'coo'])
    expect(dashboardTabs(DEFAULT_DASHBOARDS, viewer({ webRole: 'none', staffRole: 'operations' })).map((d) => d.key)).toEqual(['coo', 'default'])
  })

  it('has a panel for every catalog card and a catalog entry for every panel', () => {
    const index = readFileSync('components/dashboards/cards/index.tsx', 'utf8')
    const panelKeys = [...index.matchAll(/^\s+'([a-z0-9-]+)': [A-Za-z]+Card,$/gm)].map((m) => m[1])
    expect(panelKeys.sort()).toEqual(DASHBOARD_CARDS.map((c) => c.key).sort())
    const used = new Set(DEFAULT_DASHBOARDS.dashboards.flatMap((d) => d.cards))
    for (const key of used) expect(DASHBOARD_CARDS.some((c) => c.key === key)).toBe(true)
  })
})
