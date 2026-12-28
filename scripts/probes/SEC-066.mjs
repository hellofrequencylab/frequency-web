#!/usr/bin/env node
// SEC-066: two staff moving the same persona claim at once cannot both land, and the loser runs no
// side effects. Aikido AI code audit 2026-12-28 (split from SEC-061): transitionPersona read the
// state, validated the move, then updated by (profile, persona) alone, so a lost race still wrote and
// re-ran the audit, trust signal and listing take-down. Consequence measured: the update is bound to
// the validated state (.eq('state', from)) and a write that matched no row returns before any side effect.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/admin/personas/actions.ts', 'utf8')
const body = src.slice(src.indexOf('export async function transitionPersona'))
const upd = body.indexOf(".from('profile_personas')\n    .update(")
const write = body.slice(upd, upd + 600)
const fail = []
if (upd < 0) fail.push('the persona update was not found')
if (!/\.eq\('state', from\)/.test(write)) fail.push('the update is not bound to the state it validated')
const stop = body.search(/if \(!moved \|\| moved\.length === 0\) return fail\(/)
const audit = body.indexOf('logAdminAction(')
if (stop < 0 || audit < 0 || stop > audit) fail.push('a write that matched no row still runs the audit and side effects')
if (fail.length) {
  console.error('SEC-066 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-066 ok')
