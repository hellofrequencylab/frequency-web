#!/usr/bin/env node
// SEC-071: approving a dispute moves money only when payments are live, and two approvals refund once.
// Aikido AI code audit 2026-12-28 (split from SEC-061): resolveDisputeAction refunded with
// host_payouts_enabled off (the switch lived only in a comment) and closed the dispute AFTER the refund,
// so two operators approving at once both refunded. Consequence measured: the action reads payoutsLive()
// before refunding, and claims the dispute out of the queue (compare-and-set on open/reviewing) before
// refundCommerceOrder runs, stopping when the claim fails.
import { readFileSync } from 'node:fs'
const act = readFileSync('app/(main)/admin/marketplace/actions.ts', 'utf8')
const lib = readFileSync('lib/commerce/disputes.ts', 'utf8')
const body = act.slice(act.indexOf('export async function resolveDisputeAction('))
const fn = body.slice(0, body.indexOf('\n}\n'))
const fail = []
if (!/await payoutsLive\(\)/.test(fn)) fail.push('the payments switch is not read before a dispute refund')
const claim = fn.indexOf("claimDisputeResolution(id, 'resolved_refund'")
const refund = fn.indexOf('refundCommerceOrder(')
if (claim < 0 || refund < 0 || claim > refund) fail.push('the dispute is not claimed before the refund runs')
if (!/if \(!\(await claimDisputeResolution\(id, 'resolved_refund'[^]*?throw new Error/.test(fn)) fail.push('a lost claim does not stop the refund')
const c = lib.slice(lib.indexOf('export async function claimDisputeResolution('))
if (!/\.in\('status', \[\.\.\.OPEN_DISPUTE_STATUSES\]\)\s*\n\s*\.select\('id'\)/.test(c.slice(0, 1200))) fail.push('the claim is not compare-and-set on the open queue')
if (fail.length) {
  console.error('SEC-071 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-071 ok')
