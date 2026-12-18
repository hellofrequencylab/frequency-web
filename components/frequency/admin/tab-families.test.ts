import { describe, it, expect } from 'vitest'
import { foldTabFamilies } from './tab-families'
import { activeNav, type AdminNavItem, type AdminNavLeaf } from './nav-model'
import { ADMIN_TAB_FAMILIES, adminTabFamily } from '@/lib/nav/studio'

const leaf = (href: string, label: string, extra: Partial<AdminNavLeaf> = {}): AdminNavLeaf => ({ key: href, label, href, ...extra })

describe('admin tab families (SCAN-1446)', () => {
  it('declares the Seeders family: three tabs, lead first, each on its own address', () => {
    const seeders = ADMIN_TAB_FAMILIES.find((f) => f.label === 'Seeders')!
    expect(seeders.tabs.map((t) => [t.label, t.leaf.href])).toEqual([
      ['Businesses', '/admin/business-seeder'],
      ['Listings', '/admin/listing-seeder'],
      ['Events', '/admin/event-seeder'],
    ])
    expect(adminTabFamily('/admin/event-seeder')?.lead).toBe('business-seeder')
    expect(adminTabFamily('/admin/audit')).toBeUndefined()
  })

  it('declares the Market family: Catalog, Orders, Reports, Disputes, Reviews (SCAN-1447)', () => {
    const market = ADMIN_TAB_FAMILIES.find((f) => f.label === 'Market')!
    expect(market.tabs.map((t) => [t.label, t.leaf.href])).toEqual([
      ['Catalog', '/admin/marketplace'],
      ['Orders', '/admin/marketplace/orders'],
      ['Reports', '/admin/marketplace/reports'],
      ['Disputes', '/admin/marketplace/disputes'],
      ['Reviews', '/admin/marketplace/reviews'],
    ])
    const rows = foldTabFamilies(market.tabs.map((t) => leaf(t.leaf.href, t.leaf.label, { group: 'Commerce' })))
    expect(rows.map((r) => [r.label, r.href])).toEqual([['Market', '/admin/marketplace']])
  })

  it('declares QR Studio (Codes, Scans) and Practices (Library, Health) (SCAN-1448)', () => {
    const tabs = (label: string) => ADMIN_TAB_FAMILIES.find((f) => f.label === label)!.tabs.map((t) => [t.label, t.leaf.href])
    expect(tabs('QR Studio')).toEqual([['Codes', '/admin/qr'], ['Scans', '/admin/qr/stats']])
    expect(tabs('Practices')).toEqual([['Library', '/admin/content/practices'], ['Health', '/admin/content/practices/health']])
  })

  it('declares Circles, Verification and Vera (SCAN-1449)', () => {
    const tabs = (label: string) => ADMIN_TAB_FAMILIES.find((f) => f.label === label)!.tabs.map((t) => [t.label, t.leaf.href])
    expect(tabs('Circles')).toEqual([['Circles', '/admin/circles'], ['Templates', '/admin/circle-templates']])
    expect(tabs('Verification')).toEqual([['Partners', '/admin/personas'], ['Non Profits', '/admin/nonprofit-verifications']])
    expect(tabs('Vera')).toEqual([['Config', '/admin/vera-ai?tab=vera'], ['Help gaps', '/admin/vera-ai?tab=help-gaps'], ['AI Studio', '/admin/vera-ai?tab=studio']])
  })

  it('declares Marketing under People & Messages: Campaigns, Control panel, Automations, Nurture (SCAN-1458)', () => {
    const family = ADMIN_TAB_FAMILIES.find((f) => f.label === 'Marketing')!
    expect(family.tabs.map((t) => [t.label, t.leaf.href])).toEqual([
      ['Campaigns', '/admin/crm/marketing'],
      ['Control panel', '/admin/marketing/messaging/control-panel'],
      ['Automations', '/admin/marketing/automations'],
      ['Nurture', '/admin/marketing/nurture'],
    ])
  })

  it('declares Insights: Overview, Traffic, Members, Site health, Email delivery, then the tabs LIVE-4523 retires (LIVE-4522, supersedes SCAN-1459)', () => {
    const family = ADMIN_TAB_FAMILIES.find((f) => f.label === 'Insights')!
    expect(family.tabs.map((t) => [t.label, t.leaf.href])).toEqual([
      ['Overview', '/admin/insights'],
      ['Traffic', '/admin/insights?tab=traffic'],
      ['Members', '/admin/insights?tab=members'],
      ['Site health', '/admin/site-watch'],
      ['Email delivery', '/admin/marketing/deliverability'],
      ['Marketing intel', '/admin/insights?tab=intel'],
      ['Market read', '/admin/marketing/market-read'],
      ['Email', '/admin/marketing/analytics'],
    ])
  })

  it('declares Conversations: Inbox, Support tickets (SCAN-1466)', () => {
    const family = ADMIN_TAB_FAMILIES.find((f) => f.label === 'Conversations')!
    expect(family.tabs.map((t) => [t.label, t.leaf.href])).toEqual([['Inbox', '/admin/crm/conversations'], ['Support tickets', '/admin/support']])
  })

  it('declares People: Contacts, Members (SCAN-1467)', () => {
    const family = ADMIN_TAB_FAMILIES.find((f) => f.label === 'People')!
    expect(family.tabs.map((t) => [t.label, t.leaf.href])).toEqual([['Contacts', '/admin/crm/contacts'], ['Members', '/admin/members']])
  })

  it('a family of tabs on one address stays lit by its query, and leaves the other tabs of that page alone', () => {
    const vera: AdminNavItem = {
      key: 'vera', label: 'Vera AI', href: '/admin/vera-ai', icon: 'vera',
      children: foldTabFamilies([leaf('/admin/vera-ai?tab=vera', 'Vera config'), leaf('/admin/vera-ai?tab=help-gaps', 'Help gaps'), leaf('/admin/vera-ai?tab=studio', 'AI Studio'), leaf('/admin/insights', 'Insights')]),
    }
    expect(vera.children!.map((c) => c.label)).toEqual(['Vera', 'Insights'])
    expect(activeNav([vera], '/admin/vera-ai', new URLSearchParams('tab=studio')).leaf?.label).toBe('Vera')
    expect(activeNav([vera], '/admin/vera-ai', new URLSearchParams('tab=ai')).leaf).toBeNull()
  })

  it('every family has a lead and at least two tabs, and no page sits in two families', () => {
    const seen = new Set<string>()
    for (const family of ADMIN_TAB_FAMILIES) {
      expect(family.tabs.length).toBeGreaterThanOrEqual(2)
      expect(family.tabs[0].leaf.id).toBe(family.lead)
      for (const tab of family.tabs) {
        expect(seen.has(tab.leaf.href)).toBe(false)
        seen.add(tab.leaf.href)
      }
    }
  })

  it('folds a family into one link that carries the family name and claims the other tabs', () => {
    const rows = foldTabFamilies([
      leaf('/admin/business-seeder', 'Business Seeder', { group: 'Tools' }),
      leaf('/admin/listing-seeder', 'Listing Seeder', { group: 'Tools' }),
      leaf('/admin/event-seeder', 'Event Seeder', { group: 'Tools' }),
      leaf('/admin/audit', 'Audit log', { group: 'Tools' }),
    ])
    expect(rows.map((r) => r.label)).toEqual(['Seeders', 'Audit log'])
    expect(rows[0]).toMatchObject({ href: '/admin/business-seeder', group: 'Tools', match: ['/admin/listing-seeder', '/admin/event-seeder'] })
  })

  it('a viewer who reaches only one tab still gets the link, on the tab they can open', () => {
    const rows = foldTabFamilies([leaf('/admin/event-seeder', 'Event Seeder'), leaf('/admin/audit', 'Audit log')])
    expect(rows.map((r) => [r.label, r.href])).toEqual([['Seeders', '/admin/event-seeder'], ['Audit log', '/admin/audit']])
    expect(rows[0].match).toBeUndefined()
  })

  it('the folded link stays lit on every tab and on a page beneath one', () => {
    const platform: AdminNavItem = {
      key: 'platform', label: 'Platform', href: '/admin/operations', icon: 'settings',
      children: foldTabFamilies([leaf('/admin/business-seeder', 'Business Seeder'), leaf('/admin/listing-seeder', 'Listing Seeder'), leaf('/admin/audit', 'Audit log')]),
    }
    const other: AdminNavItem = { key: 'overview', label: 'Overview', href: '/admin', icon: 'space' }
    for (const path of ['/admin/business-seeder', '/admin/listing-seeder', '/admin/listing-seeder/abc']) {
      const active = activeNav([other, platform], path, new URLSearchParams())
      expect([active.item?.key, active.leaf?.label]).toEqual(['platform', 'Seeders'])
    }
    expect(activeNav([other, platform], '/admin/audit', new URLSearchParams()).leaf?.label).toBe('Audit log')
  })
})
