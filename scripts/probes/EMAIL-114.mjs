#!/usr/bin/env node
// EMAIL-114: new FlowWeb leads are enrolled each weekday up to free Gmail capacity.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const intake = read('lib/crm/outreach-intake.ts')
need(/export async function enrollDailyOutreach\(/.test(intake), 'no daily intake')
need(intake.includes('outreachCapacityToday(') && intake.includes('checkDripDraft('), 'the intake does not respect inbox capacity or the email check')
need(intake.includes("envFlag('OUTREACH_GMAIL_ENABLED')"), 'the intake is not dark behind the Gmail switch')
if (bad.length) { console.error(`EMAIL-114: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-114: ok')
