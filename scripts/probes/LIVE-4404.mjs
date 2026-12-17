// LIVE-4404: Birth Chart Resonance M2, the chart term in Resonance matching (owner 2026-12-17: one signal up to
// 30 percent; pool = shared Circle or metro; off for members for now). Fails when the term outgrows 30 percent,
// runs without the member switch or both people's opt-in, leaves the pool rule, or names a private placement.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const score = read('lib/resonance/score.ts')
if (!score.includes('const W_CHART = 0.3')) bad.push('the chart weight is not 30 percent')
if (!score.includes('(1 - W_CHART) * blended + W_CHART * chart')) bad.push('the chart term is not a capped blend')
if (!score.includes("if (aff.chartWhy) reasons.push({ kind: 'chart'")) bad.push('the chart why-line is gone')

const cand = read('lib/resonance/candidates.ts')
if (!cand.includes('if (!chartResonanceMembersOn()) return')) bad.push('the chart term runs with the member switch off')
if (!cand.includes('!anchorPrefs.astrologyOptIn || !anchorPrefs.chartResonanceOptIn')) bad.push('the anchor need not opt in')
if (!cand.includes('if (aff.sharedCircles <= 0 && !metro.has(pid)) continue')) bad.push('the pool rule (shared Circle or metro) is gone')
if (!cand.includes('await applyChartTerm(anchorId, affinityByCandidate)') || cand.indexOf('await applyChartTerm(') > cand.indexOf('const consent = await readConsent(candidateIds)')) bad.push('chart candidates skip the matching consent check')

const fit = read('lib/resonance/chart-fit.ts')
if (!fit.includes('if (!anchor.optedIn || !other.optedIn')) bad.push('chartFit reads a chart without both opt-ins')
if (!fit.includes('const chip = other.chartPublic ? chartChip(other.sky, other.birth) : null')) bad.push('the why-line can name a private placement')
if (!read('lib/astrology/chart-chip.ts').includes('export function skyForMatching(')) bad.push('matching leans on unsure placements')

if (bad.length) {
  console.error('LIVE-4404 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4404 ok')
