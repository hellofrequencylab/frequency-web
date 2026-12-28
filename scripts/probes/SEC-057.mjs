#!/usr/bin/env node
// SEC-057: when staff two-step codes are on, a staff server action needs a two-step session wherever
// it is posted from. Aikido AI code audit 2026-12-28: Next dispatches a server action by its id, so a
// POST to /feed reaches an /admin action and skips proxy.ts's /admin-only check. The audit named the
// economy, season and admin/actions guards. Consequence measured: each of those guards proves aal2
// itself (requireStaffAal2), so the proxy's path is no longer the only lock.
import { readFileSync } from 'node:fs'
const FILES = [
  'app/(main)/admin/members/economy-actions.ts',
  'app/(main)/admin/gamification/season-actions.ts',
  'app/(main)/admin/actions.ts',
]
const fail = FILES.filter((f) => !/requireStaffAal2\(/.test(readFileSync(f, 'utf8')))
if (fail.length) {
  console.error('SEC-057 FAIL: these staff action guards do not prove a two-step session:\n- ' + fail.join('\n- '))
  process.exit(1)
}
console.log('SEC-057 ok')
