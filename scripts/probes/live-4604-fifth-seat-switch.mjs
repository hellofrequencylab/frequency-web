// LIVE-4604: the Fifth Seat reservation switch. Fails until FIFTH_SEAT_RESERVE_OPEN is read through envFlag
// in one module, listed blank in .env.example with its gate, and gated in docs/RUNBOOKS.md, and until the
// five Fifth Seat events are registered with every one but the page view kept first-party.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
const KEY = 'FIFTH_SEAT_RESERVE_OPEN'

const flag = read('lib/fifth-seat/switch.ts')
if (!flag.includes(`envFlag('${KEY}')`)) fail('the switch is not read through envFlag in lib/fifth-seat/switch.ts')

const env = read('.env.example')
if (!new RegExp(`^${KEY}=$`, 'm').test(env)) fail(`${KEY} is not listed blank in .env.example`)
const gateLine = env.split('\n')[env.split('\n').indexOf(`${KEY}=`) - 1] ?? ''
if (!gateLine.startsWith('#') || !gateLine.includes('docs/RUNBOOKS.md')) fail(`${KEY} has no one-line gate above it in .env.example`)

const runbook = read('docs/RUNBOOKS.md')
const at = runbook.indexOf('## Fifth Seat reservations')
if (at < 0) fail('docs/RUNBOOKS.md has no "Fifth Seat reservations" section')
const section = runbook.slice(at, runbook.indexOf('\n## ', at + 5) === -1 ? undefined : runbook.indexOf('\n## ', at + 5))
for (const part of [KEY, 'Gate before turning it on', 'approved the words', 'Ten people have reserved', 'matches the table', 'Turn it off']) {
  if (!section.includes(part)) fail(`the runbook section is missing: ${part}`)
}

// Nothing reads the variable by hand: every reader goes through the one module.
const READS = new RegExp(`process\\.env\\.${KEY}|process\\.env\\[['"]${KEY}|env\\w*\\(\\s*['"]${KEY}`)
const byHand = []
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (entry.isDirectory()) walk(path)
    else if (/\.(ts|tsx|mjs)$/.test(name) && path !== 'lib/fifth-seat/switch.ts' && READS.test(readFileSync(path, 'utf8'))) byHand.push(path)
  }
}
for (const dir of ['app', 'lib', 'components']) walk(dir)
if (byHand.length) fail(`${KEY} is read outside lib/fifth-seat/switch.ts: ${byHand.join(', ')}`)

const events = read('lib/analytics/events.ts')
const firstParty = read('lib/analytics/sanitize.ts')
const names = ['fifthseat.viewed', 'fifthseat.invite_opened', 'fifthseat.reserve_started', 'fifthseat.reserved', 'fifthseat.released']
for (const name of names) {
  if (!events.includes(`name: '${name}'`)) fail(`${name} is not a registered event`)
  const listed = firstParty.includes(`'${name}',`)
  if (name === 'fifthseat.viewed' ? listed : !listed) fail(`${name} is on the wrong side of the first-party list`)
}
if (!existsSync('lib/fifth-seat/events.test.ts')) fail('the Fifth Seat event test is missing')
console.log('ok')
