import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const page = name => readFileSync('components/frequency/site/pages/feature-builder/'+name+'.tsx','utf8')
const event = page('post-your-event-studio')
const studio = page('feature-studio')
assert.match(event,/key: 'title'[\s\S]+key: 'date'[\s\S]+key: 'place'[\s\S]+id: 'save'/)
assert.match(studio,/feature === 'event' \|\| feature === 'spotlight'/)
assert.match(studio,/useState\(!optionalTimer\)/)
assert.match(event,/key: 'capacity'/)
assert.match(readFileSync('lib/feature-builder/apply.ts','utf8'),/fd.set\('capacity', draft.capacity\)/)
