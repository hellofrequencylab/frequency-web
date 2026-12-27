// LIVE-4861: a house Program's home Circle is not one of its Chapters. Consequence: the Program page
// takes the home Circle out of the Chapter count, the Home strip and the Chapters list, and names it on
// its own Home Circle line (the home wears no Chapter badge, lib/programs/house-programs.ts).
// Run: node scripts/probes/LIVE-4861.mjs
import fs from 'node:fs'

const page = fs.readFileSync('app/(main)/channels/[id]/page.tsx', 'utf8')
const bad = []
if (!/const homeChapter = house \? chapters\.find\(\(c\) => c\.slug === house\.homeCircleSlug\)/.test(page)) bad.push('the Program page does not find its home Circle among the Chapters')
if (!/const groupCount = isProgramChannel \? memberChapters\.length/.test(page)) bad.push('the Chapter count still includes the home Circle')
if (!/<ChaptersNearMe chapters=\{memberChapters\} \/>/.test(page)) bad.push('the Chapters list still includes the home Circle')
if (!/Home Circle:\{' '\}/.test(page)) bad.push('the home Circle has no line of its own')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4861: a Program page counts only member-led Circles as Chapters')
