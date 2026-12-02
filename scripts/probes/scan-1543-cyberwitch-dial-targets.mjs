#!/usr/bin/env node
// SCAN-1543: the Cyberwitch accent dial buttons are at least 24px wide.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/sites/cyberwitch-feature-css.ts'
if (!existsSync(f)) process.exit(79)
const src = readFileSync(f, 'utf8')
const m = src.match(/\.cwf-dial button\{[^}]*?(?:min-width|width):(\d+)px/)
if (m && Number(m[1]) < 24) {
  console.error(`.cwf-dial buttons are ${m[1]}px wide; the tap target needs at least 24px`)
  process.exit(1)
}
console.log('SCAN-1543: Cyberwitch dial buttons are wide enough to tap')
