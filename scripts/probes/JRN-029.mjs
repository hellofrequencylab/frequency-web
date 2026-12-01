#!/usr/bin/env node
// JRN-029: Frequency's Core Courses (Creator Lab) are found apart from the community's Journeys
// (owner 2026-12-01: "Creator Lab, with a Core Course badge").
//   1. The member menu has its own Creator Lab door to /courses (a Community card and a rail-foot row).
//   2. The Journeys index draws the Core Courses on their own shelf and takes them out of the community library.
//   3. Every course card, on /journeys and on /courses, wears the Core Course badge, and the lesson page says
//      "Creator Lab · Core Course".
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const fails = []
const tracks = read('lib/courses/tracks.ts')
if (!/CORE_COURSE_LABEL = 'Core Course'/.test(tracks)) fails.push('no Core Course badge label in lib/courses/tracks.ts')
const nav = read('components/frequency/members/shell/nav.ts')
if (!/kicker: 'Creator Lab'[^\n]*href: '\/courses'/.test(nav)) fails.push('the Community menu has no Creator Lab card')
if (!/group: 'Creator Lab'[^\n]*href: '\/courses'/.test(nav)) fails.push('the rail foot has no Creator Lab door')
const page = read('app/(main)/journeys/page.tsx')
if (!/courses=\{library\.filter\(core\)\}/.test(page) || !/!core\(p\)/.test(page)) fails.push('/journeys does not split Core Courses from the community library')
const body = read('components/frequency/members/journey/journeys-index-body.tsx')
if (!/\{CORE_COURSE_LABEL\}/.test(body) || !/Core Courses/.test(body)) fails.push('the Journeys index has no badged Core Courses shelf')
if (!/tags=\{\[CORE_COURSE_LABEL/.test(read('components/frequency/site/pages/courses/courses.tsx'))) fails.push('/courses cards carry no Core Course badge')
if (!read('app/(main)/journeys/[slug]/learn/page.tsx').includes("'Creator Lab · Core Course'")) fails.push('the lesson page does not name a Frequency course a Core Course')
if (fails.length) {
  console.error(`JRN-029 failing:\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log('JRN-029 ok: Core Courses have their own door, their own shelf and their badge')
