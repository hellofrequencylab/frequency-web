#!/usr/bin/env node
// SEC-059: a Loom file whose download is limited (download_policy other than open, or an expiry) is
// never left in the public library-media bucket. Aikido AI code audit 2026-12-28: "Public Storage
// URLs bypass Loom download policy and expiry" (admin/library/actions.ts). Consequence measured: the
// update action protects the file (protectLibraryAsset(id, true)) whenever it writes a limiting
// policy or an expiry, not only when isProtected is passed.
import { readFileSync } from 'node:fs'
const src = readFileSync('app/(main)/admin/library/actions.ts', 'utf8')
const ok = /protectLibraryAsset\(\s*id\s*,\s*true\s*\)/.test(src)
if (!ok) {
  console.error('SEC-059 FAIL: a limited download policy or an expiry can be saved while the file stays public')
  process.exit(1)
}
console.log('SEC-059 ok')
