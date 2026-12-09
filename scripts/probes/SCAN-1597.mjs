#!/usr/bin/env node
// SCAN-1597: no two indexed pages share a title or a description because they share a name. On 2026-12-09
// "Meld · Frequency" titled a Program page, a Circle page and a Space page; the home page and six /spaces/hq
// pages shared one description.
import { readFileSync } from 'node:fs'
const bad = []
const circle = readFileSync('app/discover/circles/[id]/page.tsx', 'utf8')
if (!/`\$\{circle\.name\} Circle`/.test(circle)) bad.push('the public Circle title does not say Circle')
const topic = readFileSync('app/discover/topics/[slug]/page.tsx', 'utf8')
if (/title: channel\.name,/.test(topic)) bad.push('the topic page title is the bare name')
const meta = readFileSync('lib/spaces/profile-metadata.ts', 'utf8')
if (!/\$\{tab\.label\}, from \$\{brandName\}/.test(meta)) bad.push('a Space page with no description of its own repeats the profile snippet')
if (bad.length) { console.error('SCAN-1597: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1597: ok')
