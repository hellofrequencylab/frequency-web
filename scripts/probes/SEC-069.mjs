#!/usr/bin/env node
// SEC-069: a decision can only be recorded as signed by people on the Team, and two staff reversing or
// editing one decision at once cannot both land. Aikido AI code audit 2026-12-28 (split from SEC-061):
// saveDecision wrote whatever profile ids the form posted into decided_by. Consequence measured: both the
// insert and the update pass decided_by through signersAllowed (Team today, or already a signer of that
// decision), which reads lib/ops/people.ts, and both writes report 'locked' when their status filter
// matched no row.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/ops/decisions.ts', 'utf8')
const fail = []
const guard = src.slice(src.indexOf('async function signersAllowed('), src.indexOf('async function signersAllowed(') + 600)
if (!/readOpsPeople\(db\)/.test(guard)) fail.push('signers are not checked against the Team')
const save = src.slice(src.indexOf('export async function saveDecision('), src.indexOf('export async function reverseDecision('))
const insertAt = save.indexOf('.insert(')
const updateAt = save.indexOf('.update(')
const checks = [...save.matchAll(/await signersAllowed\(/g)].map((m) => m.index)
if (!checks.some((i) => i < insertAt)) fail.push('a new decision is written before its signers are checked')
if (!checks.some((i) => i > insertAt && i < updateAt)) fail.push('an edited decision is written before its signers are checked')
if (!/\.in\('status', \['proposed', 'decided'\]\)\.select\('id'\)[^]*?if \(changed\.length === 0\) return \{ ok: false, reason: 'locked' \}/.test(save)) fail.push('an edit racing a reversal can still land')
const rev = src.slice(src.indexOf('export async function reverseDecision('))
if (!/if \(changed\.length === 0\) return \{ ok: false, reason: 'locked' \}/.test(rev)) fail.push('a second reversal racing the first still reports a reversal')
if (fail.length) {
  console.error('SEC-069 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-069 ok')
