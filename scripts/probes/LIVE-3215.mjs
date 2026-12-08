#!/usr/bin/env node
// LIVE-3215 (funnel repair 2026-12-08): every builder page's closing band offers a person, not only Founding Year
// pricing and the free builder. A host who would rather not build alone gets the free 15-minute walkthrough at
// /walkthrough. Fails while the shared closer has no walkthrough link.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const step = readFileSync('components/frequency/site/pages/feature-builder/paid-step.tsx', 'utf8')
assert.ok(/import \{ CREATOR_CALL_PATH \} from '@\/lib\/events\/creator-call'/.test(step), 'the closer does not read the walkthrough path')
assert.ok(/<Link href=\{CREATOR_CALL_PATH\}>\{PAID_STEP_WALKTHROUGH\}<\/Link>/.test(step), 'the closer has no walkthrough link')
assert.ok(/15-minute walkthrough/.test(step), 'the walkthrough line does not name the free 15-minute walkthrough')
console.log('LIVE-3215: every builder closer offers the free 15-minute walkthrough')
