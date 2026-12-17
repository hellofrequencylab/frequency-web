// LIVE-4373 probe: team onboarding is a few large categories of sectioned study blocks, not 165 one-screen tasks.
// Six tracks, 32 blocks of 3 to 7 sections, every kept task in exactly one block, and the block card draws sections.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4373: ${m}`); process.exit(1) }
const contract = readFileSync('lib/team/onboarding/contract.ts', 'utf8')
const tracks = contract.match(/\{ slug: 'team-[a-z0-9-]+', code: /g)?.length ?? 0
if (tracks !== 6) fail(`expected 6 onboarding tracks, found ${tracks}`)
const tasks = readFileSync('lib/team/onboarding/tasks.ts', 'utf8')
const blocks = [...tasks.matchAll(/^\s*b\('(\d\.\d+)', '[^']+', '([^']+)'\),$/gm)]
if (blocks.length !== 32) fail(`expected 32 study blocks, found ${blocks.length}`)
const placed = blocks.flatMap((m) => m[2].split(' '))
for (const m of blocks) {
  const n = m[2].split(' ').length
  if (n < 3 || n > 7) fail(`block ${m[1]} has ${n} sections (3 to 7 allowed)`)
}
const keys = [...tasks.matchAll(/^\s*t\('([A-Z0-9.]+)',/gm)].map((m) => m[1])
if (new Set(placed).size !== placed.length) fail('a task sits in two blocks')
const loose = keys.filter((k) => !placed.includes(k))
if (loose.length) fail(`tasks in no block: ${loose.join(', ')}`)
for (const f of ['components/team/onboarding/task-panel.tsx', 'components/journey/v3/focus/task-beats.tsx']) {
  if (!/task\.sections\.map/.test(readFileSync(f, 'utf8'))) fail(`${f} does not draw a block's sections`)
}
console.log(`LIVE-4373: ${tracks} tracks, ${blocks.length} study blocks, ${keys.length} sections`)
