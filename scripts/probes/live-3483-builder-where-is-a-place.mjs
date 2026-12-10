#!/usr/bin/env node
// LIVE-3483 probe: Where in the event builders keeps only Online or a real place, and the builder checks it on Next.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const draft = readFileSync('lib/feature-builder/draft.ts', 'utf8')
const studio = readFileSync('components/frequency/site/pages/feature-builder/feature-studio.tsx', 'utf8')
assert.equal((draft.match(/key: 'place', max: \d+, required: true, shape: 'place'/g) ?? []).length, 2, 'event and series Where are not both shape-checked')
assert.ok(/shape === 'place'/.test(draft), 'no place shape rule')
assert.ok(/Pick a place from the list/.test(studio) && /cleanDraft\(feature, draft\)/.test(studio), 'Next does not check the Where shape')
console.log('LIVE-3483 ok')
