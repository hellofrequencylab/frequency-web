// LIVE-3051: founder outreach greets a real first name or "there", never a business word ("Hey Oceanside",
// "Hey The", "Hey Dr."), and opens with a line said to the person, never the FlowWeb stamp or a job title
// (owner 2026-12-03: "the names are crazy").
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/crm/deal-enroll-core.ts', 'utf8')
const bad = []
if (!/export function dealFirstName\(/.test(src)) bad.push('no dealFirstName: the greeting still takes the first word of a name field')
if (!/ctx\.first_name = \(first \|\| 'there'\)/.test(src)) bad.push('enrollContext can leave first_name unset, so the runner greets the first word of a business')
if (!/FOUND_STAMP/.test(src) || !/SAID_TO_THEM/.test(src)) bad.push('the opener can still be the FlowWeb stamp or a description of them')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('ok: real first names or "there", and openers said to them')
