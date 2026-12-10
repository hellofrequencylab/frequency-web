#!/usr/bin/env node
// SCAN-1596: a 404 under a member route keeps its scripts. With CSP_NONCE_ENFORCE on, the proxy sent the
// strict nonce policy to any member-SHAPED path, but an unmatched URL answers 404 at routing with the
// prebuilt not-found page, which carries no nonce: all 51 of its scripts were blocked (production
// 2026-12-09, /spaces/hq/manage/calendar-sync). The nonce rule now also requires a real app/(main) page.
// (The first draft of this probe asked for a per-request not-found page; that would bring back the
// signed-out 307 the (main) catch-all closes, see app/(main)/[...catchAll]/page.tsx.)
import { readFileSync, existsSync } from 'node:fs'
const bad = []
const csp = readFileSync('lib/security/csp-nonce.ts', 'utf8')
if (!/shaped && matchesMemberRoute\(path, first\)/.test(csp)) bad.push('isNonceRoute still sends the strict policy to any member-shaped path')
if (!existsSync('lib/security/member-routes.generated.ts')) bad.push('no generated member route list')
else {
  const gen = readFileSync('lib/security/member-routes.generated.ts', 'utf8')
  if (!gen.includes('"^/feed$"')) bad.push('the generated list is missing /feed')
  if (/manage\/calendar-sync/.test(gen)) bad.push('the generated list names a page that does not exist')
}
if (bad.length) { console.error('SCAN-1596: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1596: ok')
