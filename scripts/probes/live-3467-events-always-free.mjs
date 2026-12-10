#!/usr/bin/env node
// LIVE-3467: posting an event or a weekly series is always free (owner 2026-12-10: "events are always free to post.
// They only have to pay if they are taking tickets"). The Post Your Event and Start a Series builders must not say
// "Free during the beta", and their cost answers must not read the beta-dated Space line.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
const fb = 'components/frequency/site/pages/feature-builder/'
const bad = []
const need = (ok, msg) => { if (!ok) bad.push(msg) }

need(/export const POST_EVENT_COST = 'Always free to post'/.test(read('lib/core/launch-dates.ts')), 'launch-dates has no POST_EVENT_COST line')
const studio = read(`${fb}feature-studio.tsx`)
need(/feature === 'event' \|\| feature === 'series'/.test(studio), 'the builder does not single out the event and series builders')
need(/postsEvents\(feature\) \? POST_EVENT_COST : newSpacePlanLine\(\)/.test(studio), 'the builder kicker still shows the beta Space line on event builders')
need(/postsEvents\(feature\) \? `\$\{POST_EVENT_COST\}\. No card\.`/.test(studio), 'the builder sign-in fine print still shows the beta Space line on event builders')
for (const f of ['start-a-series.tsx']) {
  const s = read(fb + f)
  need(!/openSpaceLine/.test(s), `${f} cost answer still reads the beta-dated Space line`)
  need(/is always free, and so is joining/.test(s), `${f} cost answer does not say posting is always free`)
}

if (bad.length) {
  console.error('LIVE-3467 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3467: posting an event or a series reads as always free, never free only during the beta')
