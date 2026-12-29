// EMAIL-235: Results carries the smart layer's S6 states (canvas S6, S6a, S6b, S6c): "Nudge the N who almost
// booked" with its already-written nudge sheet, "Give it a day" while it is too early, and "Nobody booked from
// this one" with a smaller group and Ask Vera for another angle. Fails while Results has none of them.
import { readFileSync } from 'node:fs'
const src = readFileSync('components/frequency/email/results.tsx', 'utf8')
const bad = []
if (!/almost booked/.test(src)) bad.push('no "Nudge the N who almost booked" (S6, S6b)')
if (!/Give it a day/.test(src)) bad.push('no too-early state (S6a)')
if (!/Nobody booked from this one/.test(src)) bad.push('no quiet state (S6c)')
if (bad.length) {
  console.error('EMAIL-235: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-235: Results draws S6, S6a, S6b and S6c')
