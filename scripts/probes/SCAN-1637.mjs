// SCAN-1637 probe: Creator Lab stops calling itself free while it sells The Business of Community 101 at
// $398. /courses' title and description, llms.txt's /courses line, the week-1 preview description and the
// course page's library note each said "free training" or "Free courses", which search and AI answers
// repeat about the paid workshop.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1637: ${m}`); process.exit(1) }
const files = {
  'app/(marketing)/courses/page.tsx': /free training/,
  'app/llms.txt/route.ts': /label: 'Free courses'|Free courses from Frequency/,
  'app/(marketing)/courses/[slug]/week-1/page.tsx': /free training library/,
  'components/frequency/site/pages/courses/course.tsx': /free training library/,
}
for (const [path, bad] of Object.entries(files)) if (bad.test(readFileSync(path, 'utf8'))) fail(`${path} still pitches the whole library as free`)
if (!/one paid live workshop/.test(readFileSync('app/(marketing)/courses/page.tsx', 'utf8'))) fail('/courses does not say it holds a paid live workshop')
console.log('SCAN-1637: Creator Lab says free courses and one paid live workshop')
