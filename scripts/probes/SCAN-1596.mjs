#!/usr/bin/env node
// SCAN-1596 (open): a 404 under a member route keeps its scripts. With CSP_NONCE_ENFORCE on, the proxy sends
// the strict nonce policy for any /spaces/<slug>/<x> path, but an unmatched URL renders the prebuilt static
// not-found page, which carries no nonce: all 51 of its scripts were blocked (measured on production
// 2026-12-09, /spaces/hq/manage/calendar-sync). The fix renders app/not-found.tsx per request so Next
// stamps the nonce (node_modules/next/dist/docs: nonces need dynamic rendering).
import { readFileSync } from 'node:fs'
const s = readFileSync('app/not-found.tsx', 'utf8')
if (!/\bconnection\(\)|\bheaders\(\)/.test(s)) {
  console.error('SCAN-1596: app/not-found.tsx is static, so a member-route 404 gets the strict policy with no nonce')
  process.exit(1)
}
console.log('SCAN-1596: ok')
