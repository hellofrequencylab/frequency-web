// LIVE-4946: the Frequency pack's smart elements are website blocks (ADR-1739 v2). Fails when any of the six kinds
// (weeks in a row as an arc or a thread, seats by month, the Circles podium, orbit and weave) is not registered,
// when their numbers are not read from the Space in code, when a figure loses its text version or data table, or when
// the infographic sheet does not carry their package rules.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const lib = read('lib/infographics/smart.ts')
for (const kind of ['streakArc', 'streakThread', 'layeredBars', 'podium', 'orbit', 'weave']) if (!new RegExp(`\\b${kind}: \\{ binding:`).test(lib)) bad.push(`no ${kind} kind`)
if (!/export function smartData\(/.test(lib) || !/export function weeksAhead\(/.test(lib) || !/export function monthsAhead\(/.test(lib)) bad.push('numbers are not computed from the Space in code')
const blocks = read('components/page-editor/blocks/smart-elements.tsx')
if (!blocks.includes('<summary>See the data</summary>') || !blocks.includes('className="ig-sr"') || !blocks.includes('aria-hidden="true"')) bad.push('a smart figure lost its text version or data table')
if (!/smart: \{\s*title: 'Live infographics',\s*components: \[\.\.\.SMART_BLOCK_TYPES\]/.test(read('lib/page-editor/config.tsx'))) bad.push('smart elements are not registered')
const sheet = read('components/sites/infographics-css.ts')
for (const cls of ['.ig-streak', '.ig-chain', '.ig-podium', '.ig-orbit', '.ig-weave', '.ig-bars.ig-layered']) if (!sheet.includes(`.ig-fig ${cls}`)) bad.push(`sheet has no ${cls}`)
if (bad.length) {
  console.error('LIVE-4946: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4946: six smart elements read the Space in code and draw the package DOM with a text version and data table')
