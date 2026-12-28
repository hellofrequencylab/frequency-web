#!/usr/bin/env node
// SEC-077: with staff two-step codes on, a STAFF account's server action needs aal2 on every path, not
// only under /admin (Next runs an action by its id wherever it is posted). Consequence measured: proxy.ts
// refuses a one-factor action from a staff account behind actionNeedsStaffAal2Check + isStaffAuthUser,
// and the pure rule's tests pass.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const proxy = readFileSync('proxy.ts', 'utf8')
const fails = []
if (!/actionNeedsStaffAal2Check\(/.test(proxy)) fails.push('proxy.ts never asks actionNeedsStaffAal2Check')
if (!/await isStaffAuthUser\(/.test(proxy)) fails.push('proxy.ts never looks up whether the account is staff')
let lookup = ''
try { lookup = readFileSync('lib/auth/staff-by-uid.ts', 'utf8') } catch { fails.push('lib/auth/staff-by-uid.ts is missing') }
if (lookup && !/if \(error\) return true/.test(lookup)) fails.push('a failed staff lookup does not refuse')
if (lookup && !/team_members/.test(lookup)) fails.push('team members are not counted as staff')
if (fails.length) { for (const f of fails) console.error('SEC-077: ' + f); process.exit(1) }
try { execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/auth/mfa-policy.test.ts', '-t', 'SEC-077'], { stdio: 'inherit' }) } catch { console.error('SEC-077: the rule tests fail'); process.exit(1) }
console.log('SEC-077 ok')
