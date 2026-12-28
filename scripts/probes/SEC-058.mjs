#!/usr/bin/env node
// SEC-058: saved staff access limits (capability_permissions, /admin/roles) hold everywhere, and a
// failed read of them never widens access. Aikido AI code audit 2026-12-28: "Capability lookup
// failures bypass persisted staff restrictions" (lib/permissions.ts), "Moderation server actions
// ignore configured staff capability overrides" (feed/report-actions.ts), "Role-management actions
// bypass persisted Roles capability denials" (admin/actions.ts). Consequences measured:
//  1. getCapabilityOverrides checks the query's error and does not answer {} (= code defaults) for it;
//  2. resolveModerator passes the saved overrides to staffCan;
//  3. the role-management actions in admin/actions.ts read the saved overrides.
import { readFileSync } from 'node:fs'
const fail = []
const perm = readFileSync('lib/permissions.ts', 'utf8')
const caps = perm.slice(perm.indexOf('export const getCapabilityOverrides'))
if (!/\berror\b/.test(caps.slice(0, caps.indexOf('\n})')))) fail.push('getCapabilityOverrides ignores the query error')
if (/catch\s*\{\s*return \{\}\s*\}/.test(caps.slice(0, caps.indexOf('\n})') + 3))) fail.push('getCapabilityOverrides answers {} (code defaults) when the read fails')
const rep = readFileSync('app/(main)/feed/report-actions.ts', 'utf8')
const rm = rep.slice(rep.indexOf('async function resolveModerator'), rep.indexOf('async function resolveModerator') + 900)
if (!/getCapabilityOverrides/.test(rm)) fail.push('resolveModerator checks staff access without the saved limits')
const adm = readFileSync('app/(main)/admin/actions.ts', 'utf8')
if (!/getCapabilityOverrides/.test(adm)) fail.push('admin/actions.ts role actions never read the saved limits')
if (fail.length) {
  console.error(`SEC-058 FAIL (${fail.length}):\n- ` + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-058 ok')
