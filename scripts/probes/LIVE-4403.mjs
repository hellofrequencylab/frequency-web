// LIVE-4403: Birth Chart Resonance M1, the member's own chart (owner 2026-12-17: "off for members for now").
// Fails when /profile/chart, the chart chip, the time-confidence window or the remove action go missing, when any
// of them stops sitting behind CHART_RESONANCE_MEMBERS_ENABLED, or when the chip starts naming the Chinese animal
// or a slow planet.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const flag = read('lib/resonance/chart-flag.ts')
if (!flag.includes("envFlag('CHART_RESONANCE_MEMBERS_ENABLED')")) bad.push('the member switch is not an envFlag')
if (!/^CHART_RESONANCE_MEMBERS_ENABLED=$/m.test(read('.env.example'))) bad.push('.env.example does not list the switch blank')
if (!read('docs/RUNBOOKS.md').includes('## Birth Chart Resonance for members')) bad.push('RUNBOOKS has no gate for the switch')

const page = read('app/(main)/profile/chart/page.tsx')
if (!page.includes('if (!chartResonanceMembersOn()) notFound()')) bad.push('/profile/chart is not behind the switch')
if (!page.includes('<MemberChartEditor')) bad.push('/profile/chart lost the editor')
const actions = read('app/(main)/profile/chart/actions.ts')
for (const fn of ['saveMyChartAction', 'removeMyBirthDetailsAction']) {
  const body = actions.slice(actions.indexOf(`export async function ${fn}`))
  if (!body.includes("if (!chartResonanceMembersOn()) return fail(")) bad.push(`${fn} does not refuse while the switch is off`)
}
if (!actions.includes(".eq('profile_id', me)") || !actions.includes('profile_id: me,')) bad.push('the chart actions are not scoped to the caller')
if (!actions.includes('chart_resonance_opt_in: false') || !actions.includes('birth_sky: null')) bad.push('remove no longer clears the chart and the switches')

const chip = read('lib/astrology/chart-chip.ts')
if (!chip.includes('export function stableAcross(') || !chip.includes('export const TIME_WINDOW_MINUTES = 90')) bad.push('the time window check is gone')
if (/chinese|saturn|jupiter|uranus|neptune|pluto/i.test(chip.slice(chip.indexOf('export function chipLine')))) bad.push('the chip names a slow planet or the Chinese year')
if (!read('lib/astrology/birth-input.ts').includes("input.timeConfidence === 'about'")) bad.push('the save no longer checks an "about right" time')

const profile = read('app/(main)/people/[handle]/page.tsx')
if (!profile.includes('chartResonanceMembersOn() ? profileChartChip(profileId)')) bad.push('the profile chip is not behind the switch')
const prefs = read('lib/match/prefs.ts')
if (!prefs.includes('if (!p.astrologyOptIn || !p.chartPublic) return null')) bad.push('the chip shows without the member turning it on')
if (!read('content/help/connecting/matching-and-romance.md').includes('## Your chart page')) bad.push('help does not explain Your chart')

if (bad.length) {
  console.error('LIVE-4403 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4403 ok')
