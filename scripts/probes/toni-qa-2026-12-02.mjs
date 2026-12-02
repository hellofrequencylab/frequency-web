#!/usr/bin/env node
// Toni Pitruzzello's House of Fates QA items 32-35 (owner thread 2026-12-02). One probe per row:
// `node scripts/probes/toni-qa-2026-12-02.mjs <ID>`. Each reads the code a host runs through and exits
// 1 (FAIL) while the problem its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // QA 32: picking Active on a draft Circle showed "Minified React error #441" because the settings
  // action THREW its refusal (production redacts a thrown server-action message). Now the action
  // publishes the draft through publishCircle and returns any refusal, and the autosave shows it.
  'LIVE-2681': () => {
    const f = []
    const actions = code('app/(main)/circles/admin-actions.ts')
    const body = actions.slice(actions.indexOf('export async function updateCircleSettings'), actions.indexOf('function readableAccessError'))
    if (!body) f.push('updateCircleSettings is missing')
    if (/throw new Error/.test(body)) f.push('updateCircleSettings still throws a refusal the host cannot read')
    if (!/await publishCircleAction\(id\)/.test(body)) f.push('Active on a draft does not publish through publishCircle')
    const hook = code('components/admin/rail/use-rail-autosave.ts')
    if (!/refusalOf\(res\)/.test(hook)) f.push('the rail autosave shows "Saved" when an action returns { error }')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`no probe for ${id ?? '(none)'}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const fails = probe()
if (fails.length) {
  console.log(`FAIL ${id}\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
