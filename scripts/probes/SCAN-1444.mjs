#!/usr/bin/env node
// SCAN-1444: an admin rail label and the page it opens say the same thing (owner 2026-12-01, settings
// audit, "All 14, low risk first"; this is the label and name pass). Fails when a pair drifts apart
// again, or when a retired name returns to an operator page.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const studio = read('lib/nav/studio.ts')
const fails = []
const pair = (leafId, label, page, title) => {
  const row = studio.split('\n').find((l) => l.includes(`{ id: '${leafId}',`)) ?? ''
  if (!row.includes(`label: '${label}'`) && !row.includes(`label: "${label}"`)) fails.push(`rail label for ${leafId} is not "${label}"`)
  if (!read(page).includes(`title="${title}"`)) fails.push(`${page} is not titled "${title}"`)
}
pair('members', 'Members', 'app/(main)/admin/members/page.tsx', 'Members')
pair('sms', 'Text messages', 'app/(main)/admin/sms/page.tsx', 'Text messages')
pair('entry-points', 'Entry points', 'app/(main)/admin/entry-points/page.tsx', 'Entry points')
pair('marketplace', 'Market', 'app/(main)/admin/marketplace/page.tsx', 'Market')
pair('content-tips', "Vera's tips", 'app/(main)/admin/content/tips/page.tsx', "Vera's tips")

const never = (file, re, why) => { if (re.test(read(file))) fails.push(`${file}: ${why}`) }
never('app/(main)/admin/marketplace/page.tsx', /Shop (product|catalog)|first-party Shop/, 'the first-party store is the Frequency Store, never "Shop" (NAMING.md)')
never('components/admin/theme-studio/theme-editor.tsx', />midnight</i, 'the theme editor shows the retired look name to operators')
never('app/(main)/admin/business-seeder/page.tsx', /unlisted demo/, 'the seeder calls a seeded Space a demo')
never('app/(main)/admin/spaces/page.tsx', /unlisted as a demo/, 'the Spaces page calls a seeded Space a demo')

if (fails.length) {
  console.error('SCAN-1444 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1444 ok: admin rail labels match their page titles')
