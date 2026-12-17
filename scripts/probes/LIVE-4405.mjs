// LIVE-4405: Birth Chart Resonance M3, seasons (owner 2026-12-17). Fails when the solar return or the month's sky
// note goes missing, stops being for the person themselves (/team and /profile/chart only), or the help drops it.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const s = read('lib/astrology/seasons.ts')
if (!s.includes('export function solarReturnNote(') || !s.includes('if (d === null || d > 7 || d < -3) return null')) bad.push('the solar return window is gone')
if (!s.includes('export function monthSkyNote(') || !s.includes("const basis = sky.angles ? 'rising' : 'sun'")) bad.push('the month sky note is gone')
if (!read('app/(main)/team/page.tsx').includes('<SeasonNotes sky={prefs.birthSky}')) bad.push('/team lost Your season')
if (!read('app/(main)/profile/chart/page.tsx').includes('<SeasonNotes sky={sky}')) bad.push('/profile/chart lost Your season')
for (const p of ['app/(main)/team/people/[id]/page.tsx', 'app/(main)/admin/team/person/[id]/page.tsx']) {
  if (read(p).includes('SeasonNotes')) bad.push(`${p} shows someone else's season`)
}
if (!read('content/help/leading/your-team-profile.md').includes('## Your season')) bad.push('help lost Your season')

if (bad.length) {
  console.error('LIVE-4405 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4405 ok')
