// LIVE-4406: Birth Chart Resonance S1, chemistry for a Space's admins on their own projects (owner 2026-12-17).
// Fails when the Space panel runs without the members' switch, counts someone who did not share their chart chip
// and turn on Birth Chart Resonance, reaches a non-admin or a Collaborator, or claims who has room.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const lib = read('lib/team/space-chemistry.ts')
if (!lib.startsWith("import 'server-only'")) bad.push('the Space chemistry loader is not server-only')
if (!lib.includes('if (!chartResonanceMembersOn() || team.length === 0) return null')) bad.push('the Space panel runs with the members switch off')
if (!lib.includes('!p.astrologyOptIn || !p.chartResonanceOptIn || !p.chartPublic')) bad.push('someone who kept their chart private can be in it')
if (!lib.includes('showLoad: false')) bad.push('the Space panel talks about load it does not know')

const page = read('app/(main)/spaces/[slug]/settings/plans/[planId]/page.tsx')
if (!page.includes('const spaceChemistry = !chemistry && caps.isAdmin && !collaborator')) bad.push('the Space panel is not limited to the Space admins')
if (!page.includes('scope="space"')) bad.push('the page does not draw the Space version')
if (!read('components/team/project-team-chemistry.tsx').includes("Only this Space&apos;s admins see this.")) bad.push('the Space panel lost its who-sees-this line')
if (!read('docs/RUNBOOKS.md').includes('Human Design trademark terms')) bad.push('the trademark check left the gate')

if (bad.length) {
  console.error('LIVE-4406 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4406 ok')
