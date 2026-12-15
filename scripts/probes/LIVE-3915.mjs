#!/usr/bin/env node
// LIVE-3915: the public Week 1 page of a course is a preview, not the whole week (owner 2026-12-15, "This is pretty
// bad... A better preview, maybe 'Preview the first week' with a truncated version"). Checks the consequence in source:
//   1. The page draws the week's steps as an outline and ONE short taste (partPreview), never every step body.
//   2. The taste is cut by a pure, tested helper.
//   3. The doors to it say "Preview the first week", not "Read Week 1 free".
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const week = read('components/frequency/site/pages/courses/course-week.tsx')
if (!week.includes('partPreview(part)')) bad.push('the Week 1 page does not cut a preview')
if (/HelpMarkdown/.test(week) || /s\.body\s*\?/.test(week)) bad.push('the Week 1 page still prints every step body')
if (!week.includes('Preview the first week of')) bad.push('the Week 1 hero does not say it is a preview')

const lib = read('lib/courses/first-part.ts')
if (!/export function partPreview\(/.test(lib)) bad.push('no partPreview helper')
if (!read('lib/courses/first-part.test.ts').includes("describe('partPreview'")) bad.push('partPreview has no test')

for (const f of ['components/frequency/site/pages/courses/business-of-community.tsx', 'components/frequency/site/pages/courses/course.tsx']) {
  const s = read(f)
  if (s.includes('Read Week 1 free')) bad.push(`${f} still says "Read Week 1 free"`)
  if (!s.includes('Preview the first week')) bad.push(`${f} has no "Preview the first week" door`)
}

if (bad.length) {
  console.error('LIVE-3915 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3915 PASS: the Week 1 page is a preview with an outline and one short taste')
