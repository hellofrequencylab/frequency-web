// SCAN-1636 probe: a live course's Course JSON-LD states its time as the sessions it runs, not the lessons'
// reading estimates. The Business of Community 101 said timeRequired PT107M beside a courseSchedule of four
// 90-minute meetings in the same node, a contradiction a search or answer engine reads as a 107-minute course.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1636: ${m}`); process.exit(1) }
const src = readFileSync('lib/jsonld.ts', 'utf8')
const at = src.indexOf('export function journeyCourseSchema')
if (at < 0) fail('journeyCourseSchema moved; re-check the Course node')
const body = src.slice(at, src.indexOf('\nexport ', at + 10))
if (!/timeRequired: `PT\$\{opts\.run!\.sessions \* opts\.run!\.sessionMinutes\}M`/.test(body)) {
  fail('a live Run still states timeRequired from the lessons\' estimates, not sessions x session length')
}
console.log('SCAN-1636: a live course states its time as sessions x session length')
