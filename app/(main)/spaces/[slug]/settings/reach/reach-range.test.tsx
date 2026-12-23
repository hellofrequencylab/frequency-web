// LIVE-4804. Your reach reads the period in the URL, and every number on the page covers that same period.
import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const h = vi.hoisted(() => ({ asked: [] as number[], counted: [] as [string, string][], manage: true }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404') }, usePathname: () => '/' }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
vi.mock('@/lib/spaces/store', () => {
  const space = { id: 's', slug: 'river', name: 'River', status: 'active', ownerProfileId: 'owner', plan: 'business' }
  return { getVisibleSpaceBySlug: async () => space, getSpaceById: async () => space }
})
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: h.manage, staffViewing: false }),
  getSpaceCapabilities: async () => ({ canEditProfile: true, role: 'owner' }),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/analytics', () => ({
  getSpaceProfileEvidence: async (_: string, days: number) => {
    h.asked.push(days)
    const end = Date.parse('2026-12-22T00:00:00Z')
    return { windowDays: days, observedFrom: new Date(end - days * 86_400_000).toISOString(), observedThrough: new Date(end).toISOString(), profileViews: 3, ctaClicks: 1 }
  },
}))
vi.mock('@/lib/spaces/discovery', () => ({ listNetworkedSpaces: async () => [] }))
vi.mock('@/lib/spaces/standing-rollup', () => ({ readSpaceStanding: async () => null }))
vi.mock('@/lib/collective/member-spaces', () => ({ isChapterParentPlan: () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkToolsAccess: async () => null }))
vi.mock('@/components/spaces/collective-network-report', () => ({ CollectiveNetworkReport: () => null }))
vi.mock('@/lib/spaces/console-back', () => ({ consoleBack: () => ({ href: '/', label: 'Back' }) }))
vi.mock('@/components/templates/console-templates', () => ({ ConsoleFocusTemplate: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyEnabled: () => false, loyaltyOwnerGate: async () => false }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let from = ''
      const q = {
        select: () => q, eq: () => q, in: () => q,
        gte: (_: string, v: string) => ((from = v), q),
        lt: (_: string, v: string) => { h.counted.push([from, v]); return Promise.resolve({ count: 5, error: null }) },
      }
      return q
    },
  }),
}))
import SpaceReachPage from './page'
import { ScanComparison } from './scan-outcomes'
import { reachWindow } from '@/lib/spaces/reach-outcomes'

type Node = { type?: unknown; key?: string | null; props?: Record<string, unknown> & { children?: unknown } }
/** The elements the page handed on, without rendering its async children. */
function find(node: unknown, hit: (n: Node) => boolean): Node | null {
  if (Array.isArray(node)) { for (const n of node) { const f = find(n, hit); if (f) return f } return null }
  if (!node || typeof node !== 'object') return null
  return hit(node as Node) ? (node as Node) : find((node as Node).props?.children, hit)
}
const page = (days?: string | string[]) => SpaceReachPage({ params: Promise.resolve({ slug: 'river' }), searchParams: Promise.resolve({ days }) })
beforeEach(() => { h.asked = []; h.counted = []; h.manage = true })

it.each([['7', 7], ['30', 30], ['90', 90], [undefined, 30], ['365', 30], ['-7', 30], ['7.0', 30], ['drop', 30], [['7', '90'], 30]] as const)('reads ?days=%s as %s', (raw, days) => {
  expect(reachWindow(raw as string | string[] | undefined)).toBe(days)
})

it.each([7, 90])('covers the same %s days in the page counts and in the scan comparison', async (days) => {
  const tree = await page(String(days))
  expect(h.asked).toEqual([days])
  const comparison = find(tree, (n) => n.type === ScanComparison)!
  const html = renderToStaticMarkup(await ScanComparison(comparison.props as Parameters<typeof ScanComparison>[0]))
  expect(html).toContain(`in the last ${days} days`)
  expect(html).toContain(`in the previous ${days} days`)
  // Two windows of equal length, back to back.
  const [before, now] = [...h.counted].sort((a, b) => a[0].localeCompare(b[0]))
  const span = ([a, b]: [string, string]) => (Date.parse(b) - Date.parse(a)) / 86_400_000
  expect([span(before), span(now), before[1]]).toEqual([days, days, now[0]])
})

it('offers the three periods as links and marks the one showing', async () => {
  const tree = await page('7')
  const links = find(tree, (n) => n.props?.label === 'Period')!
  const html = renderToStaticMarkup(links as unknown as React.ReactElement)
  expect(html.match(/href="[^"]+"/g)).toEqual(['href="/spaces/river/settings/reach?days=7"', 'href="/spaces/river/settings/reach"', 'href="/spaces/river/settings/reach?days=90"'])
  expect(html.match(/aria-current="page"/g)).toHaveLength(1)
  expect(html.indexOf('aria-current')).toBeLessThan(html.indexOf('30 days'))
})

it('is still closed to someone who cannot manage the Space', async () => {
  h.manage = false
  await expect(page('90')).rejects.toThrow('404')
  expect(h.asked).toEqual([])
})
