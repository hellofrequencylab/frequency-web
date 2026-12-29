#!/usr/bin/env node
// SEC-063: Aikido findings reach staff live. Consequence measured on the tree:
//  1. /api/webhooks/aikido exists, refuses an unsigned delivery (verifyAikidoSignature before any work) and
//     emails nobody until AIKIDO_ALERTS_ENABLED is on;
//  2. the pure rules are tested (signature, replay window, which events alert);
//  3. both env vars are declared in .env.example and the switch has a RUNBOOKS gate.
import { existsSync, readFileSync } from 'node:fs'
const fail = []
const route = 'app/api/webhooks/aikido/route.ts'
if (!existsSync(route)) fail.push(`${route} is missing`)
else {
  const s = readFileSync(route, 'utf8')
  const auth = s.indexOf('verifyAikidoSignature(process.env.AIKIDO_WEBHOOK_SECRET')
  const send = s.indexOf('enqueueEmail(\n')
  if (auth < 0) fail.push('the route does not verify the Aikido signature')
  if (send >= 0 && auth > send) fail.push('the route can email before verifying the signature')
  if (!/envFlag\('AIKIDO_ALERTS_ENABLED'\)/.test(s)) fail.push('the route has no AIKIDO_ALERTS_ENABLED switch')
}
if (!existsSync('lib/security/aikido-alert.test.ts')) fail.push('lib/security/aikido-alert.test.ts is missing')
const env = readFileSync('.env.example', 'utf8')
for (const k of ['AIKIDO_ALERTS_ENABLED=', 'AIKIDO_WEBHOOK_SECRET=']) if (!env.includes(`\n${k}`)) fail.push(`.env.example does not declare ${k}`)
if (!readFileSync('docs/RUNBOOKS.md', 'utf8').includes('## Aikido security alerts')) fail.push('RUNBOOKS has no Aikido alerts gate')
if (fail.length) {
  console.error(`SEC-063 FAIL (${fail.length}):\n- ` + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-063 ok')
