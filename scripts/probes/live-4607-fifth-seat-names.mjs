// LIVE-4607: the Fifth Seat's names in the naming canon. Fails until docs/NAMING.md has a Fifth Seat section
// that defines the Fifth Seat, a seat, a seatholder, a reservation and the First 500, and names the Sit next
// to me link, each with the guard that keeps it apart from the word it collides with; until the one "co-op"
// exception sits beside the one-meaning rule, which must still stand as it was; and until ADR-2030 records
// the ruling. It reads the defining lines, never a passing mention.
import { existsSync, readFileSync } from 'node:fs'
import { loadDecisions } from '../lib/ledger.mjs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }
// One line of prose however the file wraps it, without the bold marks.
const flat = (s) => s.replace(/\*/g, '').replace(/\s+/g, ' ').trim()

const naming = read('docs/NAMING.md')
if (!naming) fail('docs/NAMING.md is missing')

// The section, from its heading to the next one.
const head = naming.search(/^## The Fifth Seat\b/m)
if (head < 0) fail('docs/NAMING.md has no "The Fifth Seat" section')
const next = naming.indexOf('\n## ', head + 1)
const section = naming.slice(head, next === -1 ? undefined : next)
if (!section.split('\n')[0].includes('ADR-2030')) fail('the Fifth Seat section heading does not cite ADR-2030')

// An entry is a bullet that opens "- **Name** = ": that line is the definition. It runs to the next bullet
// or the next blank line, whichever comes first.
const entries = new Map()
for (const block of section.split(/\n(?=- \*\*)/)) {
  const name = /^- \*\*([^*]+)\*\* = \S/.exec(block)
  if (name) entries.set(name[1], flat(block.split(/\n[ \t]*\n/)[0]))
}

// Each name, and the one settled rule its entry must keep saying.
const MUST = [
  ['The Fifth Seat', /`fifth_seat`/, 'the code prefix `fifth_seat`'],
  ['The Fifth Seat', /`\/fifth-seat`/, 'the path `/fifth-seat`'],
  ['Seat', /"Fifth Seat seats"/, 'the phrase "Fifth Seat seats" for where a bare "seats" could mean another kind'],
  ['Seatholder', /never "member"/i, 'the rule that a seatholder is never a "member"'],
  ['Reservation', /`reserved`/, 'the status `reserved`'],
  ['Reservation', /takes no money/i, 'the rule that a reservation takes no money'],
  ['The First 500', /Founding Year/, 'the rule that Founding and Founder belong to the Founding Year'],
  ['Sit next to me', /earns the inviter nothing/i, 'the rule that it earns the inviter nothing'],
  ['Sit next to me', /`fq_ref`/, 'the rule that it never touches the `fq_ref` referral cookie'],
]
for (const [name, rule, what] of MUST) {
  const entry = entries.get(name)
  if (!entry) fail(`the Fifth Seat section does not define "${name}" (no "- **${name}** = ..." line)`)
  if (!rule.test(entry)) fail(`the "${name}" entry lost ${what}`)
}
// The legal body gets no product name: the section defines no entry for it.
for (const name of entries.keys()) {
  if (/co-?op/i.test(name)) fail(`the Fifth Seat section defines "${name}" as a product name; "co-op" stays a legal word`)
}

// The one-meaning rule stands exactly as it was, and so does the thing it means.
const RULE = '- **"co-op"**: one meaning only, a Circle **Run** of a Journey (cohort, ADR-252).'
const lines = naming.split('\n')
const at = lines.indexOf(RULE)
if (at < 0) fail('the "co-op" one-meaning rule is gone from Collision guards, or was reworded')
if (!/^- \*\*Co-op \/ Run\*\* = a Circle going through a Journey together/m.test(naming)) {
  fail('the Co-op / Run definition is gone, or was reworded')
}

// The exception sits beside the rule: the indented lines directly under it. It must stay narrow.
let end = at + 1
while (end < lines.length && /^ {2,}\S/.test(lines[end])) end += 1
const exception = flat(lines.slice(at + 1, end).join('\n'))
if (!exception) fail('there is no "co-op" exception beside the one-meaning rule')
for (const [rule, what] of [
  [/exception/i, 'that it is an exception'],
  [/ADR-2030/, 'which ruling made it (ADR-2030)'],
  [/in a legal line on a Fifth Seat surface/, 'its scope: in a legal line on a Fifth Seat surface'],
  [/legal body/, 'that the word names the legal body'],
  [/California cooperative/, 'what the legal body is'],
  [/everywhere else/i, 'that the rule stands everywhere else'],
]) {
  if (!rule.test(exception)) fail(`the "co-op" exception does not say ${what}`)
}

// The ruling is on record. The merged ledger (the folded file plus any fragment), never the fragment folder.
let decisions = ''
try {
  decisions = loadDecisions()
} catch (err) {
  fail(`the ADR ledger could not be read: ${err instanceof Error ? err.message : String(err)}`)
}
const adr = decisions.split(/^(?=#{2,3} ADR-)/m).find((a) => /^#{2,3} ADR-2030\b/.test(a))
if (!adr) fail('ADR-2030, the ruling behind these names, is not on record')
for (const part of ['Fifth Seat', 'seatholder', 'reservation', 'First 500', 'Sit next to me', 'co-op', 'legal line']) {
  if (!adr.includes(part)) fail(`ADR-2030 does not cover: ${part}`)
}
console.log('ok')
