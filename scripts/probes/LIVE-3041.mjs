// LIVE-3041: founder outreach signs "Daniel Tyack / Founder, Frequency / frequencylocal.com" (owner 2026-12-03),
// so loading the founder sequences from code matches the copy already live on the Frequency Space.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/crm/founder-outreach-copy.ts', 'utf8')
if (!src.includes("const SIGN_OFF = 'Daniel Tyack\\nFounder, Frequency\\nfrequencylocal.com'")) {
  console.error('founder outreach still signs without "Founder, Frequency / frequencylocal.com"')
  process.exit(1)
}
console.log('ok: founder outreach carries the full signature')
