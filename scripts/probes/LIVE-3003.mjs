#!/usr/bin/env node
// LIVE-3003: Post Your Event and Start a Series are their own quick builders (owner 2026-12-02: first outreach to local
// hosts sends them into an event funnel). Fails while either page is missing or is not its builder, while the catalog
// or the drafts lose the two ids or their fields, while either builder posts its event anywhere but through createEvent
// (the one event writer), or while no migration widens feature_drafts to admit the two drafts.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')

for (const [page, body] of [['app/(marketing)/post-your-event/page.tsx', 'PostYourEventPage'], ['app/(marketing)/start-a-series/page.tsx', 'StartASeriesPage']]) {
  assert.ok(existsSync(page) && read(page).includes(`<${body}`), `${page} is not its builder`)
}

const catalog = read('lib/feature-builder/catalog.ts')
assert.ok(/export type FeatureId = [^\n]*'event' \| 'series'/.test(catalog), 'FeatureId does not name event and series')
assert.ok(/id: 'event', name: 'Post Your Event', href: '\/post-your-event', minutes: 3,[^\n]*made: 'event', open: true/.test(catalog), 'Post Your Event is not offered')
assert.ok(/id: 'series', name: 'Start a Series', href: '\/start-a-series', minutes: 4,[^\n]*made: 'series', open: true/.test(catalog), 'Start a Series is not offered')

const draft = read('lib/feature-builder/draft.ts')
const fieldsOf = (id) => (new RegExp(`\\n  ${id}: \\[([\\s\\S]*?)\\n  \\]`).exec(draft)?.[1] ?? '')
for (const [id, keys] of [['event', ['title', 'date', 'time', 'place', 'line']], ['series', ['title', 'day', 'time', 'place', 'line']]]) {
  const block = fieldsOf(id)
  for (const k of keys) assert.ok(block.includes(`key: '${k}'`), `the ${id} draft has no ${k} field`)
}
assert.ok(/shape: 'date'/.test(fieldsOf('event')) && /shape: 'day'/.test(fieldsOf('series')), 'the date or the weekday is not shape-checked')

const apply = read('lib/feature-builder/apply.ts')
assert.ok(/event: applyEvent/.test(apply) && /series: applySeries/.test(apply), 'the two builders are not wired to the finish')
assert.ok(/import \{ createEvent \} from '@\/app\/\(main\)\/events\/actions'/.test(apply) && /await createEvent\(fd\)/.test(apply), 'the builders do not post through createEvent')
assert.ok(/fd\.set\('scopeType', 'space'\)/.test(apply) && /spaceFor\(profileId/.test(apply), 'the event is not placed on the person\'s Space')
assert.ok(/fd\.set\('recurrenceRule', recurrenceRule\)/.test(apply) && /freq: 'WEEKLY'/.test(apply), 'a series is not posted as a weekly repeat')
assert.ok(!/from\('events'\)/.test(apply), 'the builders write events a second way')

const dir = 'supabase/migrations'
const widened = readdirSync(dir).filter((f) => f.endsWith('.sql')).some((f) => {
  const sql = read(`${dir}/${f}`)
  return /alter table public\.feature_drafts add constraint feature_drafts_feature_check/.test(sql) && /'event', 'series'/.test(sql)
})
assert.ok(widened, 'no migration widens feature_drafts to admit event and series drafts')

console.log('LIVE-3003: Post Your Event and Start a Series are their own builders, posted through createEvent')
