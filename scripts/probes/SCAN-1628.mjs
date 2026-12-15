#!/usr/bin/env node
// SCAN-1628: the business doors' search titles fit in a result (about 60 characters with " · Frequency" appended).
import { readFileSync } from 'node:fs'

const seo = readFileSync('lib/seo/frequency-pages.ts', 'utf8')
const forPage = readFileSync('app/(marketing)/for/page.tsx', 'utf8')
const SUFFIX = ' · Frequency'.length
const bad = []
for (const path of ['/free-spotlight', '/launch-your-website', '/post-your-event', '/launch-your-business']) {
  const m = new RegExp(`path: '${path}',[\\s\\S]*?title: '([^']+)'`).exec(seo)
  if (!m) bad.push(`${path} has no title`)
  else if (m[1].length + SUFFIX > 62) bad.push(`${path} title runs ${m[1].length + SUFFIX} characters: ${m[1]}`)
}
const t = /const TITLE = '([^']+)'/.exec(forPage)?.[1] ?? ''
if (!t || t.length + SUFFIX > 62) bad.push(`/for title runs ${t.length + SUFFIX} characters`)
if (bad.length) {
  console.error(`SCAN-1628: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1628: the builder and /for titles fit a search result.')
