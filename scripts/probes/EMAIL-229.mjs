// EMAIL-229: Frequency's own root Space never sees the "you have used N sends, See plans" upgrade note on Email Home.
// The meter's words come back empty for the platform Space before any count is read. Fails when the guard goes away.
import { readFileSync, existsSync } from 'node:fs'
const p = 'components/frequency/email/meter.tsx'
const src = existsSync(p) ? readFileSync(p, 'utf8') : ''
const bad = []
if (!/import \{ isPlatformSpace \} from '@\/lib\/spaces\/platform-email'/.test(src)) bad.push('meter does not know the platform Space')
if (!/async function meterCopy\([\s\S]{0,120}?if \(await isPlatformSpace\(spaceId\)\) return null/.test(src)) bad.push('the root Space still gets the upgrade note')
if (bad.length) {
  console.error('EMAIL-229: ' + bad.join(' | '))
  process.exit(1)
}
console.log("EMAIL-229: Frequency's own Space gets no plan upgrade note on Email Home")
