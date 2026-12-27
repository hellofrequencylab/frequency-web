// LIVE-053 after EMAIL-171 (2026-12-27): the weekly-digest half of this row was deleted with the Sunday digest, so the
// row now measures the site that is left. The messages popover must call rpc bound to its client; a detached
// supabase.rpc loses `this` and throws "Cannot read properties of undefined (reading 'rest')" in production.
import { readFileSync } from 'node:fs'

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const pop = strip(readFileSync(new URL('../../app/(main)/messages/popover-actions.ts', import.meta.url), 'utf8'))
const bad = []
if (/=\s*supabase\.rpc\s+as\s+unknown/.test(pop)) bad.push('popover-actions aliases supabase.rpc without bind')
if (!/\bsupabase\.rpc\.bind\(supabase\)/.test(pop)) bad.push('popover-actions rpcAll no longer binds rpc')
if (bad.length) {
  console.error('LIVE-053: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-053 PASS')
