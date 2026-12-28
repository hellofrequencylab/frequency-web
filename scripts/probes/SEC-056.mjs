#!/usr/bin/env node
// SEC-056: the Vercel preview bypass secret only ever goes to OUR preview hosts, and the workflows that
// hold secrets or write tokens run GitHub's own actions from a fixed commit (Aikido AI code audit,
// 2026-12-28: "Unvalidated deployment URL leaks the Vercel bypass secret", "Manual E2E workflow leaks
// the Vercel bypass credential to a caller-selected host", "Mutable GitHub Action tags execute in a
// privileged production migration workflow"). Consequences measured:
//  1. playwright.config.ts attaches the bypass header only when PW_BASE_URL is a hellofrequencylab
//     Vercel preview, and that check refuses a foreign host;
//  2. both Lighthouse steps in e2e.yml refuse a non-team preview host before building the header;
//  3. every `uses:` in the workflows is a 40-character commit SHA, except the three files whose bytes
//     are hashed by the migration-readiness gate (db-tests.yml, migration-readiness*.yml): changing
//     them re-hashes every pending registration, so they move in their own reviewed change.
import { readFileSync, readdirSync } from 'node:fs'
const fail = []

const pw = readFileSync('playwright.config.ts', 'utf8')
if (!/VERCEL_AUTOMATION_BYPASS_SECRET\s*&&\s*bypassAllowedFor\(process\.env\.PW_BASE_URL\)/.test(pw))
  fail.push('playwright.config.ts sends the bypass header without checking the host')
const hostRe = pw.match(/OUR_PREVIEW_HOST\s*=\s*\/(.+)\/;/)
if (!hostRe) fail.push('playwright.config.ts has no OUR_PREVIEW_HOST pattern')
else {
  const re = new RegExp(hostRe[1])
  if (!re.test('frequency-21glp0akk-hellofrequencylab-5611s-projects.vercel.app')) fail.push('OUR_PREVIEW_HOST refuses a real preview host')
  for (const bad of ['evil.example.com', 'frequency-x-hellofrequencylab-5611s-projects.vercel.app.evil.com', 'frequency-abc.vercel.app'])
    if (re.test(bad)) fail.push(`OUR_PREVIEW_HOST accepts ${bad}`)
}

const e2e = readFileSync('.github/workflows/e2e.yml', 'utf8')
const lh = [...e2e.matchAll(/- name: Lighthouse[^\n]*\n([\s\S]*?)(?=\n      - (?:name|uses):|\n  [\w-]+:\n|$)/g)]
if (lh.length < 2) fail.push(`expected two Lighthouse steps in e2e.yml, found ${lh.length}`)
for (const [, body] of lh) {
  const guard = body.indexOf('hellofrequencylab-5611s-projects')
  const header = body.indexOf('x-vercel-protection-bypass')
  if (header >= 0 && (guard < 0 || guard > header)) fail.push('a Lighthouse step builds the bypass header before checking the preview host')
}

const HASHED = new Set(['db-tests.yml', 'migration-readiness.yml', 'migration-readiness-fallback.yml'])
for (const name of readdirSync('.github/workflows').filter((f) => /\.ya?ml$/.test(f))) {
  if (HASHED.has(name)) continue
  const text = readFileSync(`.github/workflows/${name}`, 'utf8')
  for (const m of text.matchAll(/uses:\s*([\w.-]+\/[\w./-]+)@(\S+)/g))
    if (!/^[0-9a-f]{40}$/.test(m[2])) fail.push(`${name}: ${m[1]}@${m[2]} is not pinned to a commit SHA`)
}

if (fail.length) {
  console.error(`SEC-056 FAIL (${fail.length}):\n- ` + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-056 ok: bypass secret stays on our preview hosts; workflow actions are pinned')
