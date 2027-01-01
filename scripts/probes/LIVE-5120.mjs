import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
const page = read('app/(marketing)/start/host/page.tsx')
const hero = read('components/frequency/site/pages/funnel/host-hero.tsx')
assert.ok(page.includes('eventHref={gatheringHref(ctx)}'))
assert.ok(hero.includes('href={eventHref}') && hero.includes('href={CREATOR_CALL_PATH}'))
assert.ok(guestPath())
function guestPath() {
  return hero.includes('january && beforeTaster && preview') &&
    [".eq('starts_at', TASTER_START)", ".is('removed_at', null)", ".eq('is_cancelled', false)", ".eq('visibility', 'public')", ".eq('status', 'published')"].every(s => page.includes(s))
}
assert.ok(read('lib/onboarding/host-invitation.ts').includes("return '/post-your-event'"))
assert.ok(read('components/frequency/site/pages/funnel/host-form.tsx').includes('captureLead('))
