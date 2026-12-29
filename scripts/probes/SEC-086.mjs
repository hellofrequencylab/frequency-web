// SEC-086: CodeQL js/log-injection alerts 357, 358, 584, 585 and Dependabot 104, 117, 118. The SMS webhooks
// (Twilio and Sent) wrote caller-supplied values and whole phone numbers into free-text log lines, and the
// mobile lockfile held semver and terser versions with published advisories. Fails while a webhook log line
// interpolates a phone number or a payload value, or while the mobile lockfile resolves a vulnerable
// semver (<6.3.2, 7.x <7.8.6) or terser (<5.51.3).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SEC-086: ${m}`); process.exit(1) }
for (const f of ['app/api/webhooks/sent/route.ts', 'app/api/webhooks/twilio/route.ts']) {
  const src = readFileSync(f, 'utf8')
  if (/console\.(info|log|warn|error)\(\s*`[^`]*\$\{/.test(src)) fail(`${f} still interpolates a value into a free-text log line`)
  if (/failed for \$\{(phone|from)\}/.test(src)) fail(`${f} still logs a whole phone number`)
  if (!/phone_tail/.test(src)) fail(`${f} does not reduce the phone number to its last four digits`)
}
const lock = readFileSync('mobile/pnpm-lock.yaml', 'utf8')
const versions = (name) => [...lock.matchAll(new RegExp(`^  ${name}@(\\d+)\\.(\\d+)\\.(\\d+):`, 'gm'))].map((m) => m.slice(1).map(Number))
const below = ([a, b, c], [x, y, z]) => a < x || (a === x && (b < y || (b === y && c < z)))
for (const v of versions('semver')) {
  if ((v[0] === 6 && below(v, [6, 3, 2])) || (v[0] === 7 && below(v, [7, 8, 6]))) fail(`mobile lockfile resolves semver ${v.join('.')}`)
}
for (const v of versions('terser')) if (v[0] === 5 && below(v, [5, 51, 3])) fail(`mobile lockfile resolves terser ${v.join('.')}`)
console.log('SEC-086: SMS webhook logs carry no phone numbers or raw payload text, and mobile semver/terser are patched')
