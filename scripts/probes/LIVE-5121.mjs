import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
const watcher = read('lib/site-watch/run.ts')
const calls = read('lib/crm/creator-deal.ts')
assert.ok(watcher.includes('if (opts.dry) return result') && watcher.indexOf('await recordHostMilestones(') > watcher.indexOf('if (opts.dry) return result'))
assert.ok(calls.includes('if (!moved?.length)') && calls.indexOf('recordCallResult(dealId') > calls.indexOf('if (!moved?.length)'))
for (const name of ['walkthrough.outcome', 'host.first_outside_rsvp', 'host.repeat_attendee']) {
  assert.ok(read('lib/analytics/events.ts').split('\n').some(line => line.includes(name) && line.includes('clientEmittable: false')))
  assert.ok(read('lib/analytics/sanitize.ts').includes(name) && read('lib/ops/creator-milestones.ts').includes(name))
}
