// LIVE-3080 (2026-12-03 beta signup audit): on the beta join's town step, a town typed but not picked from the
// suggestion list was dropped. The suggestions come from a third-party lookup (Photon) that can be slow or blocked,
// and the button then read Skip, so the person moved on with no town. A typed town is now kept as typed.
import { readFileSync } from 'node:fs'

const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const bad = []
if (!/const chosenPlace: Place \| null = place \?\? \(typedTown\.length >= 2/.test(join)) bad.push('a typed town that was not picked from the list is not kept')
if (!/if \(chosenPlace\) \{\s*await park\(\{[^}]*place: chosenPlace/.test(join)) bad.push('the town step parks only a picked suggestion')
if (!/chosenPlace \? 'Continue' : 'Skip'/.test(join)) bad.push('the town step button reads Skip while a town is typed')
if (bad.length) {
  console.error(`LIVE-3080 open:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3080 ok: a town typed on the beta join is kept, picked from the list or not.')
