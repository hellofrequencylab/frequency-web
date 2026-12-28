#!/usr/bin/env node
// SEC-065: a listing seeder operator acts only on their OWN intake (a platform admin on any), and a
// published intake keeps the photos its live listing shows. Aikido AI code audit 2026-12-28 (split
// from SEC-061): every per-row action read the intake by id alone, and the delete removed an applied
// intake's photos. Consequence measured in the action source: no exported action reads by id alone,
// the owned read compares created_by and admits only web_role admin / janitor, publish reads the owned
// row first, and the delete refuses an applied intake in the same statement that deletes it.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/admin/listing-seeder/actions.ts', 'utf8')
const fail = []
const owned = src.slice(src.indexOf('async function readOwnedRow'), src.indexOf('async function readOwnedRow') + 900)
if (!/createdBy\s*===\s*caller\.id/.test(owned)) fail.push('the owned read does not compare created_by with the caller')
if (!/webRole === 'admin' \|\| caller\.webRole === 'janitor'/.test(owned)) fail.push('the owned read admits more than platform admins')
for (const m of src.matchAll(/export async function (\w+)\(intakeId[^]*?\n}\n/g)) {
  if (/await getRow\(/.test(m[0])) fail.push(`${m[1]} reads an intake by id alone`)
  if (!/readOwnedRow\(intakeId\)/.test(m[0])) fail.push(`${m[1]} never checks the caller owns the intake`)
}
if (!/\.delete\(\)\.eq\('id', intakeId\)\.neq\('status', 'applied'\)/.test(src)) fail.push('the delete can remove a published intake')
if (!/if \(row\.status !== 'applied'\) await removeStoredImages/.test(src)) fail.push("dropping a photo from a published intake deletes the listing's file")
if (fail.length) {
  console.error('SEC-065 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-065 ok')
