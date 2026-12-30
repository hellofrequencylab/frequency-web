import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const event = readFileSync('components/frequency/site/pages/feature-builder/post-your-event-studio.tsx', 'utf8')
const studio = readFileSync('components/frequency/site/pages/feature-builder/feature-studio.tsx', 'utf8')
assert.match(event,/key: 'title'[\s\S]+key: 'date'[\s\S]+key: 'place'[\s\S]+id: 'save'/)
assert.match(studio,/feature === 'event' \|\| feature === 'spotlight'/)
assert.match(studio,/useState\(!optionalTimer\)/)
assert.match(event,/key: 'capacity'/)
assert.match(readFileSync('lib/feature-builder/apply.ts','utf8'),/fd.set\('capacity', draft.capacity\)/)
