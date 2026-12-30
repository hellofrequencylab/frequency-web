import { expect, it } from 'vitest'
import { routeSiteHost, SITE_BASE_DOMAIN } from '@/lib/sites/host'
import { inspectToolHosts } from './tool-hosts'
const domain = (label: string) => label + '.' + SITE_BASE_DOMAIN

it('never interprets a missing list as permission to claim a host', () => {
  const rows = inspectToolHosts({ former: [], domains: [] })
  expect(rows).toHaveLength(27)
  expect(new Set(rows.map(row => row.host)).size).toBe(27)
  expect(rows.every(row => row.conflicts.includes('incomplete'))).toBe(true)
})
it('detects current, old, reserved and deployed labels independently', () => {
  const rows = inspectToolHosts({
    current: ['Mindmap'], former: ['qr', 'mindmap'],
    domains: [domain('qr').toUpperCase() + '.:443', 'www.' + domain('bookings'), domain('myevents')],
  })
  const byId = Object.fromEntries(rows.map(row => [row.id, row.conflicts]))
  expect(byId.maps).toEqual(['current', 'former'])
  expect(byId.partner).toContain('reserved')
  expect(byId.qr).toEqual(['former', 'domain'])
  expect(byId.book).toEqual(['domain'])
  expect(byId.events).toEqual([])
})
it('preserves customer, custom, unknown and preview host routing until a host is actually approved', () => {
  for (const name of [domain('mindmap'), domain('old-space'), 'studio.example.org', 'unknown.example.org']) {
    expect(routeSiteHost(name, '/', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/' + name })
    expect(routeSiteHost(name, '/robots.txt', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/' + name + '/robots.txt' })
    expect(routeSiteHost(name, '/sitemap.xml', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/' + name + '/site-sitemap' })
  }
  for (const name of ['localhost:3187', 'frequency-web-git-review.vercel.app', 'frequencylocal.com']) {
    expect(routeSiteHost(name, '/tools/mindmap', '')).toEqual({ kind: 'none' })
  }
})
