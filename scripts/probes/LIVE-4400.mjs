// LIVE-4400: a project shows Team chemistry to platform staff (owner 2026-12-17, Birth Chart Resonance "Team first").
// Fails when the pure planner stops reading how to ask, the mix, pairs and partners, when the project page stops
// drawing it or stops gating it to staff with the two-step check, when the to-do box loses the ask hint, or when
// the help article stops explaining it.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const core = read('lib/team/project-chemistry.ts')
for (const n of ['export function projectChemistry(', 'supportGuide(', 'teamWiring(', 'teamChemistry(', 'FULL_LOAD', 'asks[c.id]']) {
  if (!core.includes(n)) bad.push(`the planner lost ${n}`)
}
if (/venus|mars/i.test(core.replace(/never Venus or Mars/g, ''))) bad.push('the planner reads Venus or Mars')

if (!read('lib/team/team.ts').includes('export async function loadProjectChemistry(')) bad.push('no server loader')

const page = read('app/(main)/spaces/[slug]/settings/plans/[planId]/page.tsx')
if (!/isStaff\(caller\?\.webRole\) && !collaborator/.test(page)) bad.push('the panel is not gated to platform staff')
if (!page.includes("requireStaffAal2({ mode: 'throw' })")) bad.push('the panel skips the staff two-step check')
if (!page.includes('<ProjectTeamChemistry chemistry={chemistry} />')) bad.push('the project page does not draw the panel')

const client = read('app/(main)/spaces/[slug]/settings/plans/[planId]/project-page.tsx')
if (!client.includes('{teamPanel}')) bad.push('the project page drops the panel')
if (!client.includes('data-project-ask-hint')) bad.push('the to-do box lost the how-to-ask hint')

const ui = read('components/team/project-team-chemistry.tsx')
for (const n of ['How to ask them', 'The mix', 'Best partner to bring in', 'Only staff see this']) {
  if (!ui.includes(n)) bad.push(`the panel lost "${n}"`)
}
if (!/## Team chemistry on a project/.test(read('content/help/leading/your-team-profile.md'))) bad.push('the help article does not explain it')

if (bad.length) {
  console.error('LIVE-4400 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4400 PASS')
