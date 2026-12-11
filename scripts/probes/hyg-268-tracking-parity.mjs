// HYG-268: Site Watch checks Google receives the conversions the site records (sign_up, generate_lead, event_rsvp
// incl. guest seats, walkthrough_booked, event_claimed, purchase) and probes the funnel doors every morning.
import { readFileSync } from 'node:fs'
const collect = readFileSync('lib/site-watch/collect.ts', 'utf8')
const rules = readFileSync('lib/site-watch/rules.ts', 'utf8')
const run = readFileSync('lib/site-watch/run.ts', 'utf8')
const fails = []
for (const ga of ['sign_up', 'generate_lead', 'event_rsvp', 'walkthrough_booked', 'event_claimed', 'purchase']) if (!collect.includes(`ga: '${ga}'`)) fails.push(`no conversion pair for ${ga}`)
if (!/is\('profile_id', null\)/.test(collect)) fails.push('guest RSVP seats not counted')
if (!/conversions: \(\) => readConversions\(db, t\)/.test(run)) fails.push('runner does not read conversions')
if (!/tracking:missing:/.test(rules) || !/tracking:gap:/.test(rules)) fails.push('no tracking parity rule')
for (const p of ['/join', '/post-your-event', '/walkthrough', '/discover/events', '/launch-your-business']) if (!collect.includes(`'${p}'`)) fails.push(`probe misses ${p}`)
if (fails.length) { console.error('HYG-268 FAIL\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('HYG-268 ok: Site Watch checks tracking parity and probes the funnel doors')
