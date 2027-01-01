import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
for (const doc of ['docs/NAMING.md', 'docs/CONTENT-VOICE.md', 'docs/marketing/voice-and-language-guide.md']) {
  const text = readFileSync(doc, 'utf8')
  assert.ok(text.includes('ADR-2052') && text.includes('Creator Beta'), doc)
}
const decision = readFileSync('docs/ledger/adr/ADR-2052.md', 'utf8')
for (const term of ['/start/host', 'March 31', 'April 1', 'Start free', 'March 20']) assert.ok(decision.includes(term))
