#!/usr/bin/env node
// LIVE-4395: the house-kit Spotlight headings (story headline, profile name) read the kit's own ink, not the app's heading colour.
// The app sheet colours every h1 under [data-design="frequency"] (specificity 0,1,1), which beats a lone class: on Bold and Nocturne
// the story headline rendered near-black on a near-black canvas. The kit sheet must restate --hk-text on both headings at (0,2,0) or more.
import { readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4395 FAIL: ${m}`)
  process.exit(1)
}
const css = readFileSync('components/spotlight/house-kit-layouts-css.ts', 'utf8')
const rule = /\.hks\s+:is\(([^)]*)\)\s*\{[^}]*color:var\(--hk-text\)/.exec(css)
if (!rule) fail('no `.hks :is(...)` rule sets color:var(--hk-text) on the kit headings')
const names = rule[1].split(',').map((s) => s.trim())
for (const n of ['.hks-name', '.hks-display']) if (!names.includes(n)) fail(`${n} is not in the heading ink rule`)
const tsx = readFileSync('components/spotlight/house-kit-layouts.tsx', 'utf8')
const heads = [...tsx.matchAll(/<h[1-6] className="([\w-]+)"/g)].map((m) => `.${m[1]}`)
for (const h of heads) if (!names.includes(h)) fail(`heading ${h} in house-kit-layouts.tsx is not in the heading ink rule`)
console.log(`LIVE-4395 PASS: ${heads.length} house-kit headings read --hk-text`)
