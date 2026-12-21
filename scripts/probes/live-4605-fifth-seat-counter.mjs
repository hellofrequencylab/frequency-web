// LIVE-4605: the Fifth Seat counter and the list of who sat next to you. Fails until the number the public
// page may show is the real-person count from tallySeats, held to the one written floor; the counter block
// draws nothing for a null count; and the list names only listed people who came through the holder's own
// link, asked for with the signed-in holder's own id and by nothing a browser can call.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
// Code only. A rule that is described in a comment and not written must not pass.
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const code = (f) => strip(read(f))
// One top-level function, from its name to its closing brace.
const fn = (src, name) => {
  const at = src.search(new RegExp(`function ${name}\\b`))
  const end = at < 0 ? -1 : src.indexOf('\n}', at)
  return at < 0 || end < 0 ? '' : src.slice(at, end)
}

const COUNTER = 'lib/fifth-seat/counter.ts'
const BLOCKS = 'components/frequency/site/pages/fifth-seat'
const counter = code(COUNTER)
if (!counter) fail(`${COUNTER} is missing`)
if (!read(COUNTER).startsWith("import 'server-only'")) fail(`${COUNTER} is not server-only`)
if (/supabase\/admin|createAdminClient/.test(counter)) fail(`${COUNTER} opens the database itself: every read goes through lib/fifth-seat/reservations.ts`)

// The floor is written once, in core.ts. The counter reads it from there and holds no copy of the number.
const floor = read('lib/fifth-seat/core.ts').match(/^export const COUNTER_FLOOR = (\d+)$/m)?.[1]
if (!floor) fail('lib/fifth-seat/core.ts no longer states COUNTER_FLOOR as one number')
if (!/import \{[^}]*\bCOUNTER_FLOOR\b[^}]*\} from '\.\/core'/.test(counter)) fail(`${COUNTER} does not read the floor from COUNTER_FLOOR in ./core`)
const floorRule = fn(counter, 'counterValue')
if (!/realCount < COUNTER_FLOOR\) return null/.test(floorRule)) fail('counterValue does not answer null below COUNTER_FLOOR')
if (new RegExp(`\\b${floor}\\b`).test(counter)) fail(`${COUNTER} holds a second copy of the floor (${floor})`)

// Real people only: the one count taken from the tally is `real`, and it passes through the floor.
if (!/await listClassedSeats\(\)/.test(counter)) fail('the public count does not read the classed seats')
const tallies = counter.match(/\btallySeats\(/g) ?? []
if (tallies.length !== 1 || !/counterValue\(tallySeats\([^\n]*\)\.real\)/.test(counter)) {
  fail('the public count is not the real-person count from tallySeats, held to the floor by counterValue')
}
if (!/if \(!signInsRead\)/.test(counter)) fail('the public count still answers when the sign-in records could not be read')
if (!/\bcatch\b/.test(fn(counter, 'readPublicSeatCount') || fn(counter, 'publicSeatCount'))) fail('a failed read of the public count would break the page')

// A seat made or let go makes that server read the count again at once, so the person who just reserved sees
// a number that includes them. The reserve flow drops the kept number in exactly two places (a seat made or
// brought back, a seat let go), and a read that was already out when a seat changed keeps nothing.
if (!/export function forgetPublicSeatCount\(\): void \{\s*seatChanges \+= 1\s*kept = null\s*\}/.test(counter)) {
  fail('forgetPublicSeatCount no longer drops the kept count and marks that a seat changed')
}
if (!/const changesAtStart = seatChanges\b[\s\S]*if \(changesAtStart === seatChanges\) \{\s*kept = /.test(fn(counter, 'publicSeatCount'))) {
  fail('publicSeatCount keeps an answer that was read before a seat changed')
}
const flowCode = code('lib/fifth-seat/reserve-flow.ts')
if ((flowCode.match(/\bforgetPublicSeatCount\(\)/g) ?? []).length !== 2) {
  fail('the reserve flow must refresh the count in exactly two places: when a seat is made or brought back, and when one is let go')
}
if (!/if \(released\) \{\s*forgetPublicSeatCount\(\)/.test(fn(flowCode, 'releaseForViewer'))) fail('letting a seat go no longer refreshes the count')
if (!/if \(!result\.created\) return[^\n]*\n\s*forgetPublicSeatCount\(\)/.test(fn(flowCode, 'reserveForViewer'))) fail('a new seat no longer refreshes the count, or refreshes it when no seat was made')

// The counter block: nothing at all for a null count, and never a target or a bar.
const counterBlock = code(`${BLOCKS}/seat-counter.tsx`)
if (!/export function SeatCounter\(\{ count \}: \{ count: number \| null \}\) \{\s*if \(count === null\) return null\b/.test(counterBlock)) {
  fail('SeatCounter does not answer nothing for a null count before it draws anything')
}
if (!counterBlock.includes('fst-count')) fail('SeatCounter draws no number')
if (/RESERVE_TEST_TARGET|<progress|<meter|progressbar/.test(counterBlock)) fail('SeatCounter shows a target or a bar')

// Who sat next to you: the seats that came through the given person's own link and still hold a place,
// a name only for a listed person, and nothing for a suspended one.
const next = fn(counter, 'satNextTo')
if (!/await listSeatsInvitedBy\(profileId\)/.test(next)) fail("satNextTo does not read the seats that came through the given person's own link")
if (!/holdsSeat\(seat\.status\)/.test(next)) fail('satNextTo keeps a seat that was let go')
if (!/\.suspended\b/.test(next)) fail('satNextTo does not skip a suspended account')
const cards = next.match(/\bseatPersonCard\(/g) ?? []
if (cards.length !== 1 || !/\.listed\)[^\n]*\bseatPersonCard\(/.test(next)) fail('satNextTo names a person without checking that they are listed')

// The list block draws what it is given and reads nobody itself. No rank, no score.
const listBlock = code(`${BLOCKS}/sat-next-to-you.tsx`)
if (!/export function SatNextToYou\(\{ people, unnamed \}: \{ people: SeatPersonCard\[\]; unnamed: number \}\)/.test(listBlock)) fail('SatNextToYou lost its props')
if (!/people\.map\(/.test(listBlock) || !listBlock.includes('fst-people')) fail('SatNextToYou does not draw the people it is given')
if (/fifth-seat\/(reservations|counter|reserve-flow)|lib\/supabase/.test(listBlock)) fail('SatNextToYou reads people itself: it may only draw the people it is given')
if (/<ol\b|\b(rank|score|badge|leaderboard)/i.test(listBlock)) fail('SatNextToYou ranks or scores people')

// Only the reserve flow asks who sat next to someone, and only for the signed-in holder's own id. No file
// a browser can call (one that holds a 'use server' line) reaches the counter module, by import or re-export.
const strays = []
const reachesCounter = (path, src) => /fifth-seat\/counter['"]/.test(src) || (path.startsWith('lib/fifth-seat/') && /['"]\.\/counter['"]/.test(src))
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (entry.isDirectory()) walk(path)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && path !== COUNTER) {
      const raw = readFileSync(path, 'utf8')
      if (!raw.includes('satNextTo') && !raw.includes('/counter')) continue
      const src = strip(raw)
      if (/^\s*['"]use server['"]/m.test(src) && reachesCounter(path, src)) strays.push(`${path} (a browser can call this file)`)
      for (const call of src.match(/\bsatNextTo\([^)]*\)/g) ?? []) {
        if (path !== 'lib/fifth-seat/reserve-flow.ts' || call !== 'satNextTo(caller.id)') strays.push(`${path}: ${call}`)
      }
    }
  }
}
for (const dir of ['app', 'lib', 'components']) if (existsSync(dir)) walk(dir)
if (strays.length) fail(`who sat next to someone may only be asked by the reserve flow, for the signed-in holder: ${strays.join(', ')}`)
if (!read('lib/fifth-seat/reserve-flow.ts').includes('satNextTo(caller.id)')) fail('the reserve flow no longer asks who sat next to the signed-in holder')

// The proofs, by name.
const proofs = {
  'lib/fifth-seat/counter.test.ts': [
    'shows nothing at 49 and the number at 50',
    'counts real people only',
    'shows nothing at 49 real people, however many others reserved',
    'when the sign-in records could not be read',
    'when the read throws',
    'reads again at once after a seat is made or let go on this server',
    'keeps nothing from a read that was already out when a seat changed',
    'id and no other',
    'leaves out a seat that was let go',
    'never names them',
    'neither names nor counts a suspended account',
  ],
  'lib/fifth-seat/reserve-flow.test.ts': ['is read again once a seat is made, brought back or let go', 'is left as it was when a press changed no seat'],
  [`${BLOCKS}/seat-counter.test.tsx`]: ['draws nothing at 49 real people and the number at 50'],
  [`${BLOCKS}/sat-next-to-you.test.tsx`]: ['names only the people it was given'],
}
for (const [file, names] of Object.entries(proofs)) {
  const tests = read(file)
  if (!tests) fail(`${file} is missing`)
  for (const proof of names) if (!tests.includes(proof)) fail(`${file} lost the proof: ${proof}`)
}
console.log('ok')
