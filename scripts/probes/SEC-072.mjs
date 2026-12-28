#!/usr/bin/env node
// SEC-072: a reviewer can reject only a completion that is waiting for review. Aikido AI code audit
// 2026-12-28 (split from SEC-061): rejectVerification deleted any completion with verified_at null, but a
// task without requires_verification credits its Zaps at once and never stamps verified_at (the hold
// trigger, coalesce(requires_verification, false)), so a credited completion could be deleted with its
// ledger row left behind. Consequence measured: the reject reads the task's requires_verification and
// refuses before the delete unless it is true, and a delete that removed nothing is reported.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/admin/actions.ts', 'utf8')
const fail = []
const scope = src.slice(src.indexOf('async function loadCompletionScope('), src.indexOf('export async function approveVerification('))
if (!/crew_tasks!task_id \( circle_id, requires_verification \)/.test(scope)) fail.push('the completion read does not load the task\'s requires_verification')
if (!/requiresVerification: row\.task\?\.requires_verification === true/.test(scope)) fail.push('requires_verification is not read fail-closed (only true holds)')
const rej = src.slice(src.indexOf('export async function rejectVerification('))
const refuse = rej.indexOf('if (!requiresVerification) throw')
const del = rej.indexOf('.delete()')
if (refuse < 0 || del < 0 || refuse > del) fail.push('a completion of a task that needs no verification can still be deleted')
if (!/if \(!removed \|\| removed\.length === 0\) throw/.test(rej.slice(0, 3000))) fail.push('a reject that removed nothing still reports success')
if (fail.length) {
  console.error('SEC-072 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-072 ok')
