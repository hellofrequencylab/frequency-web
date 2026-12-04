// LIVE-3084: staff can see the InstantCard (printed member card) account read only on /admin/cyberunicorn.
// The client signs in from server-only env, never orders, and the panel is mounted on the card console.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const lib = 'lib/cards/instantcard.ts'
if (!existsSync(lib)) bad.push('no InstantCard client at lib/cards/instantcard.ts')
else {
  const src = readFileSync(lib, 'utf8')
  if (!/INSTANTCARD_EMAIL/.test(src) || !/INSTANTCARD_PASSWORD/.test(src)) bad.push('the client does not read the InstantCard login from env')
  if (/print_jobs|\/finalize|method:\s*'(PATCH|DELETE)'/.test(src)) bad.push('the read-only client can order, finalize or change something')
  if (/NEXT_PUBLIC_INSTANTCARD/.test(src)) bad.push('the login is exposed to the browser')
}
const page = readFileSync('app/(main)/admin/cyberunicorn/page.tsx', 'utf8')
if (!/<InstantCardPanel\s*\/>/.test(page)) bad.push('the card console does not show the InstantCard panel')
const env = readFileSync('.env.example', 'utf8')
if (!/^INSTANTCARD_EMAIL=$/m.test(env) || !/^INSTANTCARD_PASSWORD=$/m.test(env)) bad.push('.env.example does not list the InstantCard login blank')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-3084: InstantCard account is readable by staff, read only')
