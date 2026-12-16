// HYG-271: the backlog test shard ran `playwright install --with-deps`, whose apt-get update failed on
// the runner image's packages.microsoft.com source (403, "no longer signed") and reddened `test` on main.
// Proves the required ci workflow drops that source before every --with-deps install.
import { readFileSync } from 'node:fs'

const lines = readFileSync('.github/workflows/ci.yml', 'utf8').split('\n')
const bad = []
lines.forEach((line, i) => {
  if (!line.includes('playwright install --with-deps')) return
  const before = lines.slice(Math.max(0, i - 6), i).join('\n')
  if (!/sudo rm -f \/etc\/apt\/sources\.list\.d\/microsoft\*/.test(before)) bad.push(`ci.yml:${i + 1} installs with deps without dropping the Microsoft apt source first`)
})
if (!lines.some((l) => l.includes('playwright install --with-deps'))) bad.push('ci.yml no longer installs Playwright with deps; re-check this probe')
if (bad.length) { console.error('HYG-271 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-271 ok: ci drops the flaky Microsoft apt source before installing Chromium deps')
