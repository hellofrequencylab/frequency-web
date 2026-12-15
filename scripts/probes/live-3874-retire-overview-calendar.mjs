#!/usr/bin/env node
// LIVE-3874 (owner 2026-12-15: "remove executive overview and yearly cal", "from admin menu", "but from the
// site as well", then "If a theme has that keep it"). The Executive Overview and the Yearly Calendar stay
// only on the theme that carries them (Bold); Wildheart's Vision and Calendar links, which never opened a page,
// are gone too (owner: "remove them"). Every other website's admin
// links list the Website builder alone and point at the Space console home, and the Space console menu has
// no Leadership row. The Leadership page itself stays, opened from those themes' admin footer.
//
// It also stands in for LIVE-862, whose probe asked for the Leadership menu row the owner removed; the rest
// of that probe (the page is gated, edits the overview, opens the website pages; the website has an Admin
// link; the public projection drops the overview) is checked here unchanged.
import { existsSync, readFileSync } from 'node:fs'

const r = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const bar = r('components/sites/site-admin-bar.tsx')
const builder = bar.match(/if \(theme === 'builder'\) return [^\n]*/)?.[0] ?? ''
if (!builder || !/label: 'Website builder'/.test(builder) || /Executive Overview|Yearly Calendar|overview|calendar/.test(builder)) bad.push('a theme without the two pages does not list the Website builder alone')
if (!/label: 'Executive Overview'/.test(bar) || !/label: 'Yearly Calendar'/.test(bar)) bad.push('the Bold theme lost its Executive Overview or Yearly Calendar link')

const page = r('components/sites/site-page.tsx')
if (!page.includes("boldSite ? siteAdminLinks(origin, space.slug, siteBase, null) : siteAdminLinks(origin, space.slug, siteBase, null, 'builder')")) bad.push('the website does not keep the two pages to the Bold theme')
if (/label: '(Vision|Calendar)'/.test(bar)) bad.push('Wildheart still links Vision or Calendar')
if (!/theme === 'network' \|\| theme === 'builder' \? `\$\{origin\}\/spaces\/\$\{slug\}\/manage`/.test(page)) bad.push('a builder-only site still links the Leadership page')

if (/id: 'space\.leadership'/.test(r('lib/admin/modules/space-modules.ts'))) bad.push('the Space console menu still has a Leadership row')

// LIVE-862's remaining consequences.
const lead = r('app/(main)/spaces/[slug]/manage/leadership/page.tsx')
if (!/resolveSpaceManageAccess\(/.test(lead) || !/if \(!canManage && !staffViewing\) notFound\(\)/.test(lead)) bad.push('the Leadership page is not gated like a console page')
if (!/readProgramOverview\(/.test(lead) || !/siteAdminHandoffPath\(/.test(lead)) bad.push('the Leadership page does not edit the overview and open the website admin pages')
if (!/siteAdminHandoffPath\(/.test(page) || !/hs-nav-admin/.test(r('components/sites/site-chrome.tsx') + r('components/sites/house-header.tsx') + bar)) bad.push('the website has no Admin link')
if (!/withoutLeadershipPreferences\((?:withoutWebsiteDrafts\()?space\.preferences\)(?:\))?/.test(r('lib/spaces/profile-modules.ts'))) bad.push('the public profile projection still carries the overview')

if (bad.length) {
  console.error('LIVE-3874:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3874 ok: the Executive Overview and Yearly Calendar stay on Bold only, and left the console menu')
