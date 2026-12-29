import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { activeNav, foldAfterScroll, hrefScore, itemBadge, menuGroups, phoneSlots, slideTypes, type AdminNavItem } from './nav-model'
import { spaceNavItems } from './space-console'
import { adminNavItems, adminRail, frequencySpacePlace, platformPlaces } from './admin-console'
import type { ResolvedCategory, ResolvedItem } from '@/lib/menus/types'

const q = (s = '') => new URLSearchParams(s)

describe('hrefScore', () => {
  it('matches a path and anything beneath it, and prefers longer paths', () => {
    expect(hrefScore('/admin', '/admin/moderation', q())).toBeGreaterThan(-1)
    expect(hrefScore('/admin/moderation', '/admin/moderation', q())).toBeGreaterThan(hrefScore('/admin', '/admin/moderation', q()))
    expect(hrefScore('/admin/mod', '/admin/moderation', q())).toBe(-1)
  })
  it('requires an href query to match the URL', () => {
    expect(hrefScore('/s/manage?section=resonance', '/s/manage', q('section=resonance'))).toBeGreaterThan(hrefScore('/s/manage', '/s/manage', q('section=resonance')))
    expect(hrefScore('/s/manage?section=resonance', '/s/manage', q('section=marketing'))).toBe(-1)
  })
})

describe('the Space console sidebar', () => {
  const items = spaceNavItems('royal-temple', true)
  // Email first under Home (owner 2026-12-29, card "A. Your people block under Home"): Email, Messages and
  // Contacts lead, then Calendar, Projects and Content. This moves Calendar off "right under Home" (2026-11-29).
  // Projects under Calendar, and no Deals row: owner 2026-12-01, "I told you to roll everything into Projects.
  // Deals are just a thing you can do with Projects".
  it('is Today, Home, then Your people, Your work, the public pages, Money and reach, and Your Space', () => {
    expect(items.map((i) => i.key)).toEqual(['today', 'dashboard', 'email', 'messages', 'resonance', 'calendar', 'plans', 'programs', 'editor', 'spotlight', 'offerings', 'reach', 'checkin', 'settings'])
    expect(items.map((i) => i.group)).toEqual([undefined, undefined, 'Your people', 'Your people', 'Your people', 'Your work', 'Your work', 'Your work', 'Your public pages', 'Your public pages', 'Money and reach', 'Money and reach', 'Your Space', 'Your Space'])
    expect(items.find((i) => i.key === 'resonance')?.label).toBe('Contacts')
    expect(items.some((i) => i.label === 'People & Messages' || i.label === 'Marketing')).toBe(false)
  })
  it('puts Today, Home, Email and Contacts in the phone bar, and Money in More', () => {
    const { tabs, more } = phoneSlots(items)
    expect(tabs.map((t) => t.phoneLabel)).toEqual(['Today', 'Home', 'Email', 'Contacts'])
    expect(more.some((m) => m.key === 'offerings')).toBe(true)
  })
  it('lights Email across the Email app and its old addresses, and Messages on the inbox', () => {
    expect(items.find((i) => i.key === 'email')).toMatchObject({ href: '/spaces/royal-temple/email' })
    for (const page of ['email', 'email/emails', 'email/sequences', 'marketing', 'settings/email']) {
      expect(activeNav(items, `/spaces/royal-temple/${page}`, q()).item?.key).toBe('email')
    }
    expect(activeNav(items, '/spaces/royal-temple/manage', q('section=marketing')).item?.key).toBe('email')
    expect(activeNav(items, '/spaces/royal-temple/email/messages', q()).item?.key).toBe('messages')
    expect(activeNav(items, '/spaces/royal-temple/crm/conversations', q()).item?.key).toBe('messages')
  })
  it('gives QR codes, Your reach and Collective listings a Reach row', () => {
    for (const page of ['settings/qr', 'settings/reach', 'settings/cross-listing']) {
      expect(activeNav(items, `/spaces/royal-temple/${page}`, q()).item?.key).toBe('reach')
    }
  })
  it('puts Spotlight up with the page editor, and lights it on its own page', () => {
    expect(items.find((i) => i.key === 'spotlight')).toMatchObject({ href: '/spaces/royal-temple/manage/spotlight' })
    expect(activeNav(items, '/spaces/royal-temple/manage/spotlight', q()).item?.key).toBe('spotlight')
    expect(spaceNavItems('royal-temple', false).some((i) => i.key === 'spotlight')).toBe(true)
  })
  it('gives Calendar its own row, lit on the calendar desk', () => {
    expect(items.find((i) => i.key === 'calendar')).toMatchObject({ href: '/spaces/royal-temple/settings/calendar' })
    expect(activeNav(items, '/spaces/royal-temple/settings/calendar', q()).item?.key).toBe('calendar')
    expect(spaceNavItems('royal-temple', false).some((i) => i.key === 'calendar')).toBe(true)
  })
  it('gives Plans its own row, lit on the Plans place', () => {
    expect(activeNav(items, '/spaces/royal-temple/settings/plans', q()).item?.key).toBe('plans')
  })
  it('has no Deals row: deals live inside Projects', () => {
    expect(items.some((i) => i.key === 'deals' || i.label === 'Deals')).toBe(false)
  })
  it('lights Profile & Settings on the Space-wide pages', () => {
    for (const page of ['manage/layout', 'manage/mode', 'manage/modules']) {
      expect(activeNav(items, `/spaces/royal-temple/${page}`, q()).item?.key).toBe('settings')
    }
  })
  it('opens the website editor through the handoff, as an external row', () => {
    expect(items.find((i) => i.key === 'editor')).toMatchObject({ external: true, href: '/spaces/royal-temple/manage/leadership/open?to=editor' })
  })
  it('gives Check in its own row, lit only on its tab of the Offerings page', () => {
    expect(activeNav(items, '/spaces/royal-temple/settings/offerings', q('tab=checkin')).item?.key).toBe('checkin')
    expect(activeNav(items, '/spaces/royal-temple/settings/offerings', q('tab=memberships')).item?.key).toBe('offerings')
    expect(activeNav(items, '/spaces/royal-temple/settings/offerings', q()).item?.key).toBe('offerings')
  })
  it('drops the editor door for a staff preview', () => {
    expect(spaceNavItems('royal-temple', false).some((i) => i.key === 'editor')).toBe(false)
  })
  it('lights the tab a page belongs to, from the catalog deep links', () => {
    expect(activeNav(items, '/spaces/royal-temple/manage', q()).item?.key).toBe('dashboard')
    expect(activeNav(items, '/spaces/royal-temple/manage', q('section=offerings')).item?.key).toBe('offerings')
    expect(activeNav(items, '/spaces/royal-temple/crm/leads', q()).item?.key).toBe('resonance')
    expect(activeNav(items, '/spaces/royal-temple/settings/payments', q()).item?.key).toBe('offerings')
    expect(activeNav(items, '/spaces/royal-temple/manage/circles', q()).item?.key).toBe('programs')
  })
})

describe('the operator console sidebar', () => {
  const leaf = (id: string, label: string, href: string, minAccess: ResolvedItem['minAccess'] = 'host'): ResolvedItem => ({ id, label, href, position: 0, colSpan: 1, mode: 'active', roleModes: {}, minAccess })
  const categories: ResolvedCategory[] = [
    { id: 'c0', label: 'Overview', position: 0, colSpan: 1, minAccess: 'admin', items: [leaf('o', 'Overview', '/admin', 'admin')], children: [] },
    {
      id: 'c1', label: 'Community', position: 1, colSpan: 1, minAccess: 'host', items: [leaf('c', 'Community', '/admin/community')],
      children: [{ id: 'c1a', label: 'Trust', position: 0, colSpan: 1, items: [leaf('m', 'Moderation', '/admin/moderation'), leaf('s', 'Support', '/admin/support')], children: [] }],
    },
  ]
  it('projects each visible world, its pages beneath it, and the Moderation count', () => {
    const items = adminNavItems(categories, { viewerRole: 'host' }, 3)
    expect(items.map((i) => i.label)).toEqual(['Community'])
    const community = items[0] as AdminNavItem
    // Support is a tab of the Conversations family (SCAN-1466), so its link carries the family name.
    expect(community.children?.map((c) => [c.label, c.badge])).toEqual([['Moderation', 3], ['Conversations', undefined]])
    expect(itemBadge(community)).toBe(3)
    expect(activeNav(items, '/admin/moderation', q()).leaf?.label).toBe('Moderation')
  })
  it('shows a section by its reachable pages, not its own floor (ADR-1745)', () => {
    // A janitor-floored section holding one admin-gated tool (Platform holding Market): an admin who is
    // not a janitor still reaches the tool, so the section shows and lands on it.
    const platform: ResolvedCategory = {
      id: 'c2', label: 'Platform', position: 2, colSpan: 1, minAccess: 'janitor', items: [leaf('p', 'Platform', '/admin/operations', 'janitor')],
      children: [{ id: 'c2a', label: 'Commerce', position: 0, colSpan: 1, minAccess: 'janitor', items: [leaf('mk', 'Market', '/admin/marketplace', 'admin')], children: [] }],
    }
    const items = adminNavItems([platform], { viewerRole: 'admin' }, 0)
    expect(items.map((i) => [i.label, i.href])).toEqual([['Platform', '/admin/marketplace']])
  })
  it('shows no badge on an empty queue', () => {
    const items = adminNavItems(categories, { viewerRole: 'janitor' }, 0)
    expect(items.map((i) => i.label)).toEqual(['Overview', 'Community'])
    expect(itemBadge(items[1])).toBe(0)
  })
  // Owner 2026-12-02: "Move Overview under today and before calendar".
  it('reads Today, Overview, Calendar, Projects, Team, then the other worlds', () => {
    const rail = adminRail(platformPlaces('frequency'), adminNavItems(categories, { viewerRole: 'janitor' }, 0))
    expect(rail.map((i) => i.label)).toEqual(['Today', 'Overview', 'Calendar', 'Projects', 'Team', 'Community'])
  })
  // Owner 2026-12-15 (card "One console, linked"): the Frequency Space is a place in the admin rail, after Team.
  it('draws the Frequency Space as one place after Team, without a second Today or Projects', () => {
    const face = frequencySpacePlace({ slug: 'hq', items: spaceNavItems('hq', true) })
    const rail = adminRail([...platformPlaces('frequency'), face], adminNavItems(categories, { viewerRole: 'janitor' }, 0))
    expect(rail.map((i) => i.label)).toEqual(['Today', 'Overview', 'Calendar', 'Projects', 'Team', 'Frequency Space', 'Community'])
    expect(face.href).toBe('/spaces/hq/manage')
    const keys = face.children!.map((c) => c.key)
    expect(keys).not.toContain('face-today')
    expect(keys).not.toContain('face-plans')
    expect(keys).toContain('face-calendar')
    expect(activeNav(rail, '/spaces/hq/settings/offerings', new URLSearchParams()).item?.key).toBe('frequency-space')
  })
  it('keeps the places in their own order when Overview is hidden', () => {
    const rail = adminRail(platformPlaces(null), adminNavItems(categories, { viewerRole: 'host' }, 0))
    expect(rail.map((i) => i.label)).toEqual(['Today', 'Calendar', 'Projects', 'Team', 'Community'])
  })
})

describe('phoneSlots', () => {
  const row = (key: string, extra: Partial<AdminNavItem> = {}): AdminNavItem => ({ key, label: key, href: `/${key}`, icon: 'home', ...extra })
  it('fills the bar from the rows that carry a slot, in slot order, and puts the rest in More', () => {
    const items = [row('a', { phone: { label: 'A', slot: 0 } }), row('b'), row('c', { phone: { label: 'C', slot: 2 } }), row('d', { phone: { label: 'D', slot: 1 } })]
    const { tabs, more } = phoneSlots(items)
    expect(tabs.map((t) => t.phoneLabel)).toEqual(['A', 'D', 'C'])
    expect(more.map((m) => m.key)).toEqual(['b'])
  })
  it('falls back to the first four in-app rows, and never gives an external row a tab', () => {
    const items = [row('a'), row('x', { external: true }), row('b'), row('c'), row('d'), row('e')]
    const { tabs, more } = phoneSlots(items)
    expect(tabs.map((t) => t.key)).toEqual(['a', 'b', 'c', 'd'])
    expect(more.map((m) => m.key)).toEqual(['x', 'e'])
  })
})

describe('menuGroups (the operator top menu)', () => {
  const leaf = (key: string, group?: string) => ({ key, label: key, href: `/${key}`, group })
  it('groups a section\'s pages by the job heading they carry, in menu order, losing none', () => {
    const item: AdminNavItem = { key: 'p', label: 'Platform', href: '/p', icon: 'settings', children: [leaf('a', 'Site'), leaf('b', 'Site'), leaf('c', 'Commerce'), leaf('d', 'Tools')] }
    expect(menuGroups(item).map((g) => [g.label, g.leaves.map((l) => l.key)])).toEqual([['Site', ['a', 'b']], ['Commerce', ['c']], ['Tools', ['d']]])
  })
  it('returns one unlabelled group for pages with no heading, and none for a section with no pages', () => {
    const flat: AdminNavItem = { key: 'p', label: 'P', href: '/p', icon: 'home', children: [leaf('a'), leaf('b')] }
    expect(menuGroups(flat)).toEqual([{ label: '', leaves: [leaf('a'), leaf('b')] }])
    expect(menuGroups({ key: 'o', label: 'O', href: '/o', icon: 'home' })).toEqual([])
  })
})

describe('slideTypes (the console slide)', () => {
  const order = ['home', 'a', 'b', 'c']
  it('slides forward to a later entry and back to an earlier one', () => {
    expect(slideTypes(order, 'a', 'c')).toEqual(['nav-forward'])
    expect(slideTypes(order, 'c', 'home')).toEqual(['nav-back'])
  })
  it('does not animate a link to the entry you are on, or one it cannot place', () => {
    expect(slideTypes(order, 'b', 'b')).toBeUndefined()
    expect(slideTypes(order, null, 'b')).toBeUndefined()
    expect(slideTypes(order, 'b', 'zzz')).toBeUndefined()
  })
})

describe('foldAfterScroll', () => {
  it('stays open near the top of the page whatever the direction', () => {
    expect(foldAfterScroll(true, 20, 400)).toBe(false)
    expect(foldAfterScroll(false, 60, 10)).toBe(false)
  })
  it('folds when scrolling down past the top and opens on any scroll up', () => {
    expect(foldAfterScroll(false, 300, 200)).toBe(true)
    expect(foldAfterScroll(true, 280, 300)).toBe(false)
  })
  it('keeps its state through small movements', () => {
    expect(foldAfterScroll(true, 303, 300)).toBe(true)
    expect(foldAfterScroll(false, 297, 300)).toBe(false)
  })
})
