// LIVE-4610: Fifth Seat copy calls a seatholder a Founder (ADR-2032). Fails while member-facing Fifth Seat copy
// still says "seatholder", or while the naming canon loses the rule and its Founding Year guard.
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error(`LIVE-4610: ${m}`); process.exit(1) }
const read = (f) => readFileSync(f, 'utf8')
// Strings only: comments and identifiers may keep the internal word.
const strings = (src) => (src.match(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g) ?? []).join('\n')
for (const f of ['components/frequency/site/pages/fifth-seat/frequency-fifth-seat.tsx', 'app/(brief)/build/founding/calculators.tsx']) {
  if (/seatholder/i.test(strings(read(f)))) fail(`${f} still says "seatholder" in copy`)
}
if (!read('app/(brief)/build/founding/calculators.tsx').includes("'Founders'")) fail('the season split does not name the Founders')
const naming = read('docs/NAMING.md')
if (!/\*\*Member-facing copy calls them Founders\*\*[^\n]*ADR-2032/.test(naming)) fail('NAMING.md lost the Founders rule (ADR-2032)')
if (!/Founding Year's Founder seats and badge/.test(naming)) fail('NAMING.md lost the guard against the Founding Year meaning of Founder')
console.log('LIVE-4610: Fifth Seat copy says Founders')
