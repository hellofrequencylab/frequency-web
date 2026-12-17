#!/usr/bin/env node
// EMAIL-126 (owner 2026-12-17: "Validate every path and strategy. Make sure this system is dialed in."). Right
// before a founder note sends, the runner checks the event behind its claim link again: taken down, deleted or
// already published stops the note, a date that has gone by holds it. The alcohol and religious screen also reads
// the name on the contact card, not only the address and context.name.
// Fails on the tree before: a nudge went out three days later whatever had happened to the draft, and a
// hand-enrolled lead with no context.name was screened by its address alone.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const check = read('lib/crm/claim-event-check.ts')
need(/export function claimTokenFromLink/.test(check), 'no claimTokenFromLink')
need(/export function claimEventVerdict/.test(check), 'no claimEventVerdict')
need(/eventInstant\(/.test(check), 'the passed check does not read the stored time as the event wall clock')
need(existsSync('lib/crm/claim-event-check.test.ts'), 'no unit test for the event re-check')

const runner = read('lib/spaces/drip-runner.ts')
need(/from '@\/lib\/crm\/claim-event-check'/.test(runner), 'the runner does not use the event re-check')
need(/claimEventVerdict\(facts, now\)[\s\S]{0,200}'removed'\)[\s\S]{0,80}kind: 'stop'/.test(runner), 'a taken-down or deleted draft does not stop the note')
need(/verdict === 'passed'\)[\s\S]{0,80}holdForCheck/.test(runner), 'a passed event does not hold the note')
need(/isReligiousInstitution\(\[email, name, contact\.displayName\]\)/.test(runner), 'the religious screen does not read the contact name')
need(/isAlcoholVenue\(\[email, name, contact\.displayName/.test(runner), 'the alcohol screen does not read the contact name')

if (bad.length) { console.error('EMAIL-126 failing:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('EMAIL-126 ok')
