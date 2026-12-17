// LIVE-4420 probe: every team onboarding study block has a real screen picture to teach from.
// The pictures live in public/images/team-onboarding/<block>-<page>.jpg (block 2.3 -> 2-3-circles.jpg),
// so the lesson bodies in production can show /images/team-onboarding/... with no upload step.
import { readFileSync, readdirSync, statSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4420: ${m}`); process.exit(1) }
const dir = 'public/images/team-onboarding'
let files = []
try { files = readdirSync(dir).filter((f) => f.endsWith('.jpg')) } catch { fail(`${dir} does not exist`) }
const tasks = readFileSync('lib/team/onboarding/tasks.ts', 'utf8')
const blocks = [...tasks.matchAll(/^\s*b\('(\d\.\d+)', /gm)].map((m) => m[1])
if (blocks.length !== 32) fail(`expected 32 study blocks, found ${blocks.length}`)
const bare = blocks.filter((n) => !files.some((f) => f.startsWith(`${n.replace('.', '-')}-`)))
if (bare.length) fail(`blocks with no picture: ${bare.join(', ')}`)
const heavy = files.filter((f) => statSync(`${dir}/${f}`).size > 200 * 1024)
if (heavy.length) fail(`pictures over 200 KB: ${heavy.join(', ')}`)
console.log(`LIVE-4420: ${blocks.length} study blocks, ${files.length} pictures, all under 200 KB`)
