#!/usr/bin/env node
// SEC-062: hosts see only their own circles' held completions and series counts, and member reports are
// validated. Aikido AI code audit 2026-12-28. Consequences measured:
//  1. the crew-tasks page scopes the held-completion queue (platform staff 'all', a host their circles);
//  2. the series refund count only counts dates the viewer may cancel (per-date event.editSettings);
//  3. a marketplace report is throttled and checks a product, order or profile exists before filing.
import { readFileSync } from 'node:fs'
const fail = []
const queue = readFileSync('lib/crew/verification-queue.ts', 'utf8')
const page = readFileSync('app/(main)/admin/crew-tasks/page.tsx', 'utf8')
if (!/circleIds/.test(queue) || !/listHeldCompletions\(admin,\s*[^)]*circleIds/.test(page)) fail.push('the held-completion queue is not scoped to the host\'s circles')
const ev = readFileSync('app/(main)/events/admin-actions.ts', 'utf8')
const fn = ev.slice(ev.indexOf('export async function getCancelRefundCount'), ev.indexOf('export async function cancelEventSeries'))
if (!/plan\.upcoming[\s\S]*getEventCapabilities\(o\.id\)/.test(fn)) fail.push('the series refund count includes dates the viewer cannot cancel')
const rep = readFileSync('app/(main)/marketplace/report-actions.ts', 'utf8')
if (!/rateLimitOk\(/.test(rep)) fail.push('marketplace reports have no rate limit')
if (!/commerce_products[\s\S]*commerce_orders[\s\S]*profiles/.test(rep)) fail.push('product, order and profile reports file without checking the target exists')
if (fail.length) {
  console.error(`SEC-062 FAIL (${fail.length}):\n- ` + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-062 ok')
