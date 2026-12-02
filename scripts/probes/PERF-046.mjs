#!/usr/bin/env node
// PERF-046: the signed-out /events page (app/(public)/events-public) does not mount ViewerProvider, whose
// module pulls the member menus, nav registry and Studio draft code onto every signed-out phone.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const page = read('app/(public)/events-public/page.tsx')
const bad = []
if (/from '@\/components\/layout\/viewer-chrome'/.test(page)) bad.push('the public events page imports viewer-chrome')
if (/<ViewerProvider/.test(page)) bad.push('the public events page mounts ViewerProvider')
if (!/<FqEventsBody data=\{data\} params=\{sp\} \/>/.test(page)) bad.push('the public events page no longer draws the events body')
if (bad.length) {
  console.error(`PERF-046 FAIL: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('PERF-046 ok: the signed-out /events page ships no member menu code')
