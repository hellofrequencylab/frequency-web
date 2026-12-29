// SEC-085: CodeQL alert 529 (polynomial regular expression on uncontrolled data). Inbound email html comes
// from anyone who can mail us, and the quote-trail patterns in lib/comms/inbound-html.ts used open-ended
// [^>]* runs, so a body of many unclosed <div tags took seconds. Fails while a quote pattern has an
// unbounded run inside a tag, or the inbound-html tests (which time a crafted body) fail.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SEC-085: ${m}`); process.exit(1) }
const src = readFileSync('lib/comms/inbound-html.ts', 'utf8')
const block = /const HTML_QUOTE_START[\s\S]*?\n\]/.exec(src)?.[0] ?? ''
if (!block) fail('no HTML_QUOTE_START list in lib/comms/inbound-html.ts')
if (/\[\^>\]\*|\[\^"\]\*/.test(block)) fail('a quote-trail pattern still has an unbounded run inside a tag')
if (!/QUOTE_SCAN_CHARS/.test(src)) fail('the quote search is not limited to the start of the body')
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/comms/inbound-html.test.ts'], { stdio: 'inherit' })
} catch { fail('the inbound-html tests fail') }
console.log('SEC-085: a crafted inbound email body no longer stalls the email reader')
