#!/usr/bin/env node
// EMAIL-124 (owner 2026-12-16): a second check on the person before a founder cold note sends. Each
// first note needs a real first name, a personal line that names something specific they run (not a
// stock "I came across ... and love what you're up to"), and, when the step says {{event_name}}, a
// thing to invite them about. A note that misses any of these is held for the owner, not sent.
// Fails on the tree before: no recipient check, and the runner sent whatever the merge fields held.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const check = read('lib/crm/recipient-check.ts')
need(/export function checkFounderRecipient/.test(check), 'no checkFounderRecipient')
need(/no real first name/.test(check), 'no check for a real first name')
need(/personal line is generic/.test(check) && /MIN_SPECIFIC_WORDS/.test(check), 'no check that the personal line is specific')
need(/nothing to invite them about/.test(check), 'no check for the event to invite them about')
need(existsSync('lib/crm/recipient-check.test.ts'), 'no unit test for the recipient check')

const runner = read('lib/spaces/drip-runner.ts')
need(/import \{ checkFounderRecipient \} from '@\/lib\/crm\/recipient-check'/.test(runner), 'the runner does not use the recipient check')
need(/founderLane && !step\.reply_in_thread[\s\S]{0,400}checkFounderRecipient[\s\S]{0,300}holdForCheck/.test(runner), 'a failed recipient check does not hold the first note')

if (bad.length) { console.error('EMAIL-124 failing:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('EMAIL-124 ok')
