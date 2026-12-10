// LIVE-3485 probe: the Post Your Event and Start a Series preview draws the member event page Daniel pointed at (the
// app bar, the wide cover, the kicker and title, the facts, the Starts in countdown beside them, RSVP and Share, Activity,
// the map card, the RSVP box and Event Details), and the real public event page is left as it was. Fails on main: the
// preview drew the public poster-and-backdrop hero.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const preview = read('components/frequency/site/pages/feature-builder/event-page-preview.tsx')
const body = read('components/frequency/members/event/public-event-body.tsx')

assert.ok(/<FqEventCover/.test(preview) && /className="fqm-evh-cd"/.test(preview) && /Starts in/.test(preview), 'the preview has no wide cover or Starts in countdown')
assert.ok(/Activity/.test(preview) && /Event Details/.test(preview) && /Add to calendar/.test(preview), 'the preview has no Activity or Event Details')
assert.ok(/fb-evp-bar/.test(preview) && /APP_MENU/.test(preview), 'the preview has no app bar')
assert.ok(!/FqPublicEventHero/.test(preview), 'the preview still draws the public poster hero')
// LIVE-3486 (owner decision card 2026-12-10, "Use the signed-in event page look"): the public page now wears the same look.
assert.ok(/<EventDetailTemplate/.test(body) && !/fqm-pe-backdrop/.test(body), 'the public event page is not in the signed-in event page look')
console.log('LIVE-3485 ok')
