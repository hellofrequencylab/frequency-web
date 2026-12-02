// LIVE-1862, retimed by the owner 2026-12-02 (decision card "Close it, fix the double copy"): theme CSS was
// measured and a linked file made the first visit slower, so Sites stay inline. This probe holds both halves:
// the measurement stays on the row, and production keeps the inline sheet (the static file is preview-only).
import { readFileSync } from 'node:fs'
import { loadBacklog } from '../lib/ledger.mjs'

const bad = []
const backlog = loadBacklog()
const rows = backlog.entries ?? []
const row = rows.find((r) => r.id === 'LIVE-1862')
if (!row) bad.push('row LIVE-1862 is missing')
else if (!/MEASURED[\s\S]*FIRST VISIT REGRESSES/.test(row.detail ?? '')) bad.push('the first-visit measurement is not on the row')
const sheet = readFileSync('components/sites/site-theme-stylesheet.ts', 'utf8')
if (!/process\.env\.VERCEL_ENV === 'production'[^\n]*\) return undefined/.test(sheet)) bad.push('production no longer keeps the inline theme sheet')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-1862: measured; Sites keep the inline theme sheet in production')
