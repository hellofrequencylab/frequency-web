import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(path, 'utf8')
const page = read('app/(marketing)/start/host/page.tsx')
const slot = read('lib/onboarding/host-invitation.ts')
assert.ok(page.includes(".eq('starts_at', TASTER_START).eq('time_zone', TASTER_ZONE)"))
assert.ok(page.includes('tasterWindow(Date.now())'))
assert.ok(slot.includes("TASTER_START = '2027-01-19T10:00:00Z'"))
assert.ok(slot.includes("TASTER_ZONE = 'America/Los_Angeles'"))
assert.ok(slot.includes('eventInstant(TASTER_START, TASTER_ZONE)'))
assert.ok(read('components/frequency/site/pages/funnel/host-hero.tsx').includes('tasterWindow(now.getTime())'))
