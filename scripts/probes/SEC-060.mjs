#!/usr/bin/env node
// SEC-060: only an approved practice can be public, and rejecting one takes it down. Aikido AI code
// audit 2026-12-28: "Practice visibility mutations bypass review-state enforcement"
// (admin/content/actions.ts). Consequence measured: the is_public write path checks
// status === 'approved', and the reject path writes is_public: false.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/admin/content/actions.ts', 'utf8')
const fail = []
if (!/status\s*!==?\s*'approved'|\.eq\(\s*'status'\s*,\s*'approved'\s*\)/.test(src)) fail.push('making a practice public never checks it is approved')
if (!/rejected[\s\S]{0,400}is_public:\s*false|is_public:\s*false[\s\S]{0,400}rejected/.test(src)) fail.push('rejecting a practice leaves its public flag as it was')
if (fail.length) {
  console.error(`SEC-060 FAIL (${fail.length}):\n- ` + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-060 ok')
