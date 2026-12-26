// LIVE-4855 (ADR-2041): ONE belonging rule and an AUTOMATIC Chapter badge. A Circle runs a Program when
// the Program is one of its Channels; starting from the Program's Starter adds that Channel; every
// published Circle running a Program (not its home) wears "[Program] Chapter" on its cover.
// Run: node scripts/probes/LIVE-4855.mjs
import fs from 'node:fs'

const read = (p) => fs.readFileSync(p, 'utf8')
const bad = []
const hp = read('lib/programs/house-programs.ts')
if (!/channelSlugs\?: readonly string\[\]/.test(hp) || !/houseProgramByChannel\(slug\)/.test(hp)) bad.push('programForCircle does not read the Circle’s Channels')
if (!/chapter: PUBLISHED\.has\(c\.status/.test(hp)) bad.push('the Chapter badge is not automatic on publish')
if (/Daniel links Chapters by hand/.test(hp)) bad.push('house-programs still says Chapters are linked by hand')
const loader = read('lib/programs/circle-program.ts')
if (!/from\('circle_channels'\)/.test(loader)) bad.push('loadCircleProgram ignores the Circle’s Channels')
const remix = read('lib/circles/remix.ts')
if (!/await carryProgramChannel\(/.test(remix) || !/\.eq\('template_id', templateId\)/.test(remix)) bad.push('starting from a Program Starter does not add the Program Channel')
if (!/chapter=\{program\?\.chapter \? chapterBadge\(program\.program\) : null\}/.test(read('app/(main)/circles/[slug]/(circle)/layout.tsx'))) bad.push('the Circle cover shows no Chapter badge')
if (!/data-chapter/.test(read('components/frequency/members/circle/circle-shell.tsx'))) bad.push('the Circle shell has no Chapter badge slot')
if (/Chapters are linked by hand/.test(read('app/(main)/admin/program-library/[slug]/page.tsx'))) bad.push('Program Library still says Chapters are linked by hand')
if (!/A Chapter is a badge/.test(read('content/help/groups/programs-and-chapters.md'))) bad.push('help does not explain the badge')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4855: one belonging rule, automatic Chapter badge')
