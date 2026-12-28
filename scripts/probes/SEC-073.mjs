#!/usr/bin/env node
// SEC-073: a staff role check and the write it allows cannot be split by a top-role grant. Aikido AI code
// audit 2026-12-28 (split from SEC-061): /admin/roles checked "not Owner / not Janitor" in one request and
// upserted or deleted team_members in another, and assignWebRole checked "not staff" then wrote web_role,
// so a Janitor's Owner or Site Admin grant landing in between was overwritten. Consequence measured: a
// non-Janitor staff-role write is bound to the team role checked (update/delete filtered on it, a first
// grant inserts and refuses a conflict), and the moderator grant is compare-and-set on the web_role it read.
import { readFileSync } from 'node:fs'
const roles = readFileSync('app/(main)/admin/roles/actions.ts', 'utf8')
const admin = readFileSync('app/(main)/admin/actions.ts', 'utf8')
const fail = []
const w = roles.slice(roles.indexOf('async function writeStaffRole('), roles.indexOf('export async function setStaffRole('))
if (!w) fail.push('no bound staff-role writer')
if (!/\.delete\(\)\.eq\('profile_id', profileId\)\.eq\('role', expect\.teamRole\)\.select/.test(w)) fail.push('a removal is not bound to the checked team role')
if (!/\.update\(\{ role \}\)\.eq\('profile_id', profileId\)\.eq\('role', expect\.teamRole\)\.select/.test(w)) fail.push('a change is not bound to the checked team role')
if (!/\.insert\(\{ profile_id: profileId, role \}\)[^]*?23505/.test(w)) fail.push('a first grant can overwrite a row created after the check')
for (const fn of ['export async function setStaffRole(', 'export async function addStaffMember(']) {
  const b = roles.slice(roles.indexOf(fn), roles.indexOf(fn) + 2500)
  if (/from\('team_members'\)\s*\n?\s*\.upsert\(/.test(b) || /from\('team_members'\)\.delete\(\)/.test(b)) fail.push(`${fn.slice(22, -1)} still writes the team role outright`)
  if (!/writeStaffRole\(db, /.test(b)) fail.push(`${fn.slice(22, -1)} does not use the bound writer`)
}
const a = admin.slice(admin.indexOf('export async function assignWebRole('), admin.indexOf('export async function assignWebRole(') + 2500)
if (!/write\.is\('web_role', null\) : write\.eq\('web_role', stored\)\)\.select\('id'\)/.test(a)) fail.push('the moderator grant is not compare-and-set on the web_role it checked')
if (fail.length) {
  console.error('SEC-073 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-073 ok')
