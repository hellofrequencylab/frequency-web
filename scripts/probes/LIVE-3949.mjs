#!/usr/bin/env node
// LIVE-3949 (owner 2026-12-15: "Make sure that doesn't happen again."): posting an event from Post Your Event or Start
// a Series never makes a Space. Three of three hosts from the Dec local-groups post ended up owning a business Space
// named for their event. Fails while the event finish can make a Space, while a person with no Space cannot land on the
// done card (it waited on a Space), or while the event finish still pitches Launch Your Business.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []

const apply = read('lib/feature-builder/apply.ts')
const postEvent = /async function postEvent\([\s\S]*?\n\}/.exec(apply)?.[0] ?? ''
if (!postEvent) bad.push('apply.ts has no postEvent')
if (/spaceFor\(|newSpace\(|makeSpace\(/.test(postEvent)) bad.push('postEvent can make a Space')
if (!/fd\.set\('scopeType', 'public'\)/.test(postEvent)) bad.push('postEvent has no standalone (no Space) path')

for (const page of ['app/(marketing)/post-your-event/page.tsx', 'app/(marketing)/start-a-series/page.tsx']) {
  const src = read(page)
  if (!/newestPostedEventSlug\(finished\)/.test(src)) bad.push(`${page}: ?done=1 does not read the posted event back`)
  if (/const posted = newest/.test(src)) bad.push(`${page}: the done card still waits on a Space`)
}

const next = read('components/frequency/site/pages/feature-builder/next-steps.tsx')
if (!/const eventOnly = done === 'event' \|\| done === 'series'/.test(next) || !/eventOnly \? null :/.test(next)) bad.push('the event finish still pitches Launch Your Business')

for (const f of ['post-your-event.tsx', 'start-a-series.tsx', 'post-your-event-studio.tsx', 'start-a-series-studio.tsx']) {
  const src = read(`components/frequency/site/pages/feature-builder/${f}`)
  if (/We set one up to hold it|We make one with your/.test(src)) bad.push(`${f} still says a Space is made`)
}

if (bad.length) { console.error(`LIVE-3949 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3949 ok: posting an event never makes a Space, and the finish opens on the event.')
