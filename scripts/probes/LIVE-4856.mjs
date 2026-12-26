// LIVE-4856 (ADR-2041): the Circle is the hub, and its page says so. The side panel "What this Circle
// does" lists the Program it runs, the Channels it follows, the Journey it is doing and its Practice.
// Run: node scripts/probes/LIVE-4856.mjs
import fs from 'node:fs'

const read = (p) => fs.readFileSync(p, 'utf8')
const bad = []
const shell = read('components/frequency/members/circle/circle-shell.tsx')
for (const [re, what] of [
  [/What this Circle does/, 'the panel title'],
  [/Runs this Program/, 'the Program line'],
  [/Follows this Channel/, 'the Channel lines'],
  [/Doing this Journey together/, 'the Journey line'],
  [/Shared Practice/, 'the Practice line'],
]) if (!re.test(shell)) bad.push(`Circle panel is missing ${what}`)
const layout = read('app/(main)/circles/[slug]/(circle)/layout.tsx')
if (!/runs=\{programChip \?/.test(layout) || !/doing=\{activeRun \?/.test(layout) || !/practice=\{sharedPractice\?\.title/.test(layout)) bad.push('the Circle layout does not fill the panel')
if (!/channels=\{followed\}/.test(layout)) bad.push('the Program still sits in the Channels list on the Circle')
if (!/## See what a Circle does/.test(read('content/help/getting-started/what-is-a-circle.md'))) bad.push('help does not explain the panel')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4856: the Circle page shows what it runs, follows, does and practises')
