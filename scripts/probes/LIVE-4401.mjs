// LIVE-4401: the Team acts on charts week to week (owner 2026-12-17, Birth Chart Resonance T2): role fit on every
// team profile, a suggested onboarding buddy, and pairs to sync on the Team page. Fails when the rules stop reading
// charts, when a page stops drawing them, or when the help article stops explaining them.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const core = read('lib/team/team-rhythm.ts')
for (const n of ['export function suggestBuddy(', 'export function frictionWatch(', 'export function roleFit(', 'FULL_LOAD', 'A 15-minute sync helps.', "label: 'Steward'", "label: 'Anchor'", "label: 'Connector'", "label: 'Keeper'"]) {
  if (!core.includes(n)) bad.push(`the rules lost ${n}`)
}
if (!/teamChemistry\(me, astro\.get\(c\.id\)/.test(core)) bad.push('the buddy no longer ranks by chart fit')
if (!/!c\.pending/.test(core)) bad.push('the buddy can be someone with no account')

const roleFit = read('components/team/role-fit.tsx')
if (!roleFit.includes('not a decision')) bad.push('role fit no longer says it is not a decision')
for (const p of ['app/(main)/team/page.tsx', 'app/(main)/team/people/[id]/page.tsx', 'app/(main)/admin/team/person/[id]/page.tsx']) {
  if (!read(p).includes('<RoleFit ')) bad.push(`${p} lost role fit`)
}
const onboarding = read('app/(main)/admin/team/onboarding/page.tsx')
if (!onboarding.includes('suggestBuddy(') || !onboarding.includes('data-onboarding-buddy-suggestion')) bad.push('onboarding lost the buddy suggestion')
const team = read('app/(main)/admin/team/page.tsx')
if (!team.includes('frictionWatch(board.cards, board.pairs)') || !team.includes('data-team-friction')) bad.push('the Team page lost pairs to sync')
const help = read('content/help/leading/your-team-profile.md')
for (const h of ['## Seats you are wired for', '## Onboarding buddy (admins)', '## Pairs to sync (admins)']) {
  if (!help.includes(h)) bad.push(`help lost ${h}`)
}

if (bad.length) {
  console.error('LIVE-4401 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4401 PASS')
