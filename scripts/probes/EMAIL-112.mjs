#!/usr/bin/env node
// EMAIL-112: Automations shows each outreach inbox: warm-up, sends today, bounces, paused.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const panel = read('components/spaces/automation/outreach-inboxes.tsx')
need(/warm-?up/i.test(panel) && /bounce/i.test(panel) && /paused/i.test(panel), 'the panel does not show warm-up, bounces and paused state')
need(read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx').includes('outreach-inboxes'), 'Automations does not render the outreach inbox panel')
if (bad.length) { console.error(`EMAIL-112: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-112: ok')
