// LIVE-3254: a Founding Year paid by December 31 comes with The Business of Community, so the Space owner
// is enrolled in the course the moment the Founding Year is recorded (the course's free door closed with LIVE-3253).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []
const src = read('lib/billing/founding-year-record.ts')
const fn = (src.match(/async function enrolFoundingYearInBoc\([\s\S]*?\n\}/) || [])[0] || ''
if (!fn) bad.push('no course-seat step in the Founding Year recorder')
if (!fn.includes('bocBonusLive(')) bad.push('the course seat ignores the December 31 cut-off')
if (!/from\('journey_enrollments'\)\.insert\(/.test(fn)) bad.push('the course seat never writes an enrollment')
if ((src.match(/await enrolFoundingYearInBoc\(/g) || []).length < 2) bad.push('the seat is not given on both the first record and a redelivery')

if (bad.length) {
  console.error('LIVE-3254 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3254 PASS: a Founding Year paid by Dec 31 enrols its owner in The Business of Community')
