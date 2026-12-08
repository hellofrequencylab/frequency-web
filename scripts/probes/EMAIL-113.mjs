#!/usr/bin/env node
// EMAIL-113: new inboxes write first to the people most likely to reply.
import { readFileSync, existsSync } from 'node:fs'
const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const core = read('lib/comms/outreach-gmail-core.ts')
need(/export function warmupSendPriority\(/.test(core), 'no warm-up priority rule')
need(read('lib/spaces/drip-runner.ts').includes('warmupSendPriority('), 'the runner does not order by warm-up priority')
if (bad.length) { console.error(`EMAIL-113: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-113: ok')
