import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { SPACE_MODULES } from '@/lib/admin/modules/space-modules'
import { spaceNavItems } from '@/components/frequency/admin/space-console'

// EVERY SPACE CONSOLE PAGE HAS A DOOR (LIVE-2607). Daniel 2026-11-30: "Double check all the functions and
// such for any given space. Make sure everything is being displayed." A page under a Space's console
// (/manage, /crm, /settings and the menu rows beside them) with no link to it is a feature nobody finds:
// Client websites sat behind one button on the public Network home (LIVE-2607). A page passes when the
// Space menu catalog (SPACE_MODULES) or the console sidebar (spaceNavItems) opens it, or when it is listed
// below as a step INSIDE another feature, with the file that links to it. That file is read, so the
// door cannot quietly go away while the page stays.

const ROOT = 'app/(main)/spaces/[slug]'
const CONSOLE_DIRS = ['manage', 'crm', 'settings', 'practices', 'journeys', 'loom', 'marketing', 'setup']

/** A page reached from inside another console page, not from the menu: the route, the file holding the
 *  link, and a string that file must contain. */
const INNER_DOORS: Record<string, { file: string; needle: string; why: string }> = {
  'crm/deals/[id]': { file: 'lib/crm/deal-href.ts', needle: '/crm/deals/', why: 'a deal opens from the CRM pipeline' },
  'manage/leadership': { file: 'components/sites/site-page.tsx', needle: '/manage/leadership`', why: 'a Bold website\'s admin footer opens it; it left the console menu (LIVE-3874)' },
  'settings/payments/paypal': { file: 'lib/commerce/providers/paypal-connect-actions.ts', needle: '/settings/payments/paypal`', why: 'PayPal sends the owner back here after Connect PayPal on Get paid (LIVE-4991)' },
  'manage/mode': { file: 'app/(main)/spaces/[slug]/manage/console.tsx', needle: '/manage/mode', why: 'a Profile & Settings control' },
  'manage/modules': { file: 'app/(main)/spaces/[slug]/manage/console.tsx', needle: '/manage/modules', why: 'a Profile & Settings control' },
  'manage/offer': { file: 'lib/launch/step-screens.ts', needle: '/manage/offer', why: 'a Setup step starts it' },
  'settings/billing/verify': { file: 'app/(main)/spaces/[slug]/settings/billing/billing-body.tsx', needle: 'billing/verify', why: 'a step of Plan and billing' },
  'settings/todos': { file: 'app/(main)/spaces/[slug]/settings/plans/page.tsx', needle: '/settings/todos', why: 'the To-dos button on Projects opens it (LIVE-3952)' },
  'settings/plans/[planId]': { file: 'lib/calendar/plans-place.ts', needle: '/settings/plans/${planId}', why: 'a project row on Projects opens its own page (LIVE-3962)' },
  'settings/plans': { file: 'components/calendar-suite/calendar-suite.tsx', needle: 'plansPlaceHref', why: 'a Plan opens from the Calendar' },
  'settings/program/chapters': { file: 'app/(main)/spaces/[slug]/settings/program/page.tsx', needle: '/settings/program/chapters', why: 'the Programs page opens its Chapters' },
  'settings/program/enrollment': { file: 'app/(main)/spaces/[slug]/settings/program/enrollment/page.tsx', needle: 'redirect(`/spaces/${slug}/settings/program/chapters`)', why: 'retired (ADR-2041): nothing opens it, and an old link lands on Chapters' },
  'settings/shop/items/new': { file: 'app/(main)/spaces/[slug]/settings/shop/page.tsx', needle: '/items/new', why: 'the Shop console header adds an item (LIVE-3293)' },
  'settings/shop/items/[id]': { file: 'app/(main)/spaces/[slug]/settings/shop/catalog-tab.tsx', needle: '/items/${p.id}', why: 'each catalog row opens its editor (LIVE-3293)' },
  'settings/services/new': { file: 'app/(main)/spaces/[slug]/settings/shop/catalog-tab.tsx', needle: 'services/new', why: 'the Shop catalog adds one' },
  'settings/websites': { file: 'app/(main)/spaces/[slug]/settings/chapters/page.tsx', needle: '/settings/websites', why: 'a Network owner reaches it from Chapters (LIVE-2607)' },
  setup: { file: 'lib/spaces/setup.ts', needle: '/setup', why: 'the readiness card and a new Space land on it' },
}

function pages(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) out.push(...pages(join(dir, entry.name)))
    else if (entry.name === 'page.tsx') out.push(dir)
  }
  return out
}

const slug = 'door-check'
const routeOf = (href: string) => href.split(/[?#]/)[0].replace(`/spaces/${slug}/`, '').replace(/\/$/, '')

describe('every Space console page has a door (LIVE-2607)', () => {
  const routes = CONSOLE_DIRS.flatMap((d) => pages(join(ROOT, d))).map((dir) => dir.slice(ROOT.length + 1)).sort()
  const menu = new Set([
    ...SPACE_MODULES.flatMap((m) => (m.deepLink ? [routeOf(m.deepLink(slug))] : [])),
    ...spaceNavItems(slug, false).filter((i) => !i.external).map((i) => routeOf(i.href)),
  ])

  it('finds the console pages', () => {
    expect(routes.length).toBeGreaterThan(30)
  })

  it('opens each page from the menu, the sidebar, or a named page that links to it', () => {
    const orphaned = routes.filter((r) => !menu.has(r) && !INNER_DOORS[r])
    expect(orphaned, 'a console page nobody links to: add a menu row, or a door and an INNER_DOORS entry').toEqual([])
  })

  it('each inner door is still in the file that holds it', () => {
    const gone = Object.entries(INNER_DOORS).filter(([, d]) => !readFileSync(d.file, 'utf8').includes(d.needle)).map(([r]) => r)
    expect(gone).toEqual([])
  })

  it('lists no inner door for a page that does not exist', () => {
    expect(Object.keys(INNER_DOORS).filter((r) => !routes.includes(r))).toEqual([])
  })
})
