#!/usr/bin/env node
// LIVE-3874 (owner 2026-12-15: "remove executive overview and yearly cal", "from admin menu", "but from the
// site as well"): the Executive Overview and the Yearly Calendar are gone. No website admin link names them,
// the website's /admin routes no longer serve them, their page components are deleted, and the Space console
// has no Leadership page or menu row. The Website builder handoff (manage/leadership/open?to=editor) stays.
//
// It also stands in for the rows that built those pages (LIVE-862, LIVE-864, LIVE-868, LIVE-869): each of
// their probes now runs this one, the same way an owner ruling retires part of a row elsewhere in the ledger.
import { existsSync, readFileSync } from 'node:fs'

const r = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const gone = [
  'components/sites/admin/site-overview.tsx',
  'components/sites/admin/site-calendar.tsx',
  'lib/spaces/leadership-overview.ts',
  'app/(main)/spaces/[slug]/manage/leadership/page.tsx',
  'app/(main)/spaces/[slug]/manage/leadership/actions.ts',
]
for (const f of gone) if (existsSync(f)) bad.push(`${f} still exists`)

const bar = r('components/sites/site-admin-bar.tsx')
if (/label: '(Executive Overview|Yearly Calendar|Vision)'/.test(bar)) bad.push('the website admin links still name a retired page')
if (!/label: 'Website builder'/.test(bar)) bad.push('the website admin links lost the Website builder')

if (!/new Set\(\['editor', 'enter', 'session'\]\)/.test(r('lib/sites/host.ts'))) bad.push('the website still routes /admin/overview or /admin/calendar')
if (!/const SITE_ADMIN_VIEWS = \['editor'\] as const/.test(r('lib/sites/site-admin-pass.ts'))) bad.push('the admin pass still opens a retired view')
const view = r('app/hosted/[host]/admin/[view]/page.tsx')
if (/SiteOverview|SiteCalendar/.test(view) || !/siteAdminAllowed\(/.test(view)) bad.push('the website admin page still renders a retired page, or lost its gate')
if (!/signSiteAdminPass\(/.test(r('app/(main)/spaces/[slug]/manage/leadership/open/route.ts'))) bad.push('the Website builder handoff is gone')

if (/id: 'space\.leadership'/.test(r('lib/admin/modules/space-modules.ts'))) bad.push('the Space console menu still has a Leadership row')
if (/manage\/leadership\$/.test(r('lib/security/member-routes.generated.ts'))) bad.push('the retired Leadership page is still a member route')
if (!/withoutLeadershipPreferences\(/.test(r('lib/spaces/profile-modules.ts'))) bad.push('a leftover overview could reach the public profile projection')

if (bad.length) {
  console.error('LIVE-3874:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3874 ok: Executive Overview and Yearly Calendar are retired from the menus, the website and the console')
