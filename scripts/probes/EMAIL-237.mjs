// EMAIL-237: Autopilot draws its two designed waits (canvas S2e "Vera is writing them", S2f "Vera needs a little
// more" when the Space page is too thin to write from). Fails while neither state exists.
import { readFileSync } from 'node:fs'
const src = readFileSync('components/frequency/email/autopilot.tsx', 'utf8')
const bad = []
if (!/Reading your Space page/.test(src)) bad.push('no writing state (S2e)')
if (!/Vera needs a little more/.test(src)) bad.push('no thin-page state (S2f)')
if (bad.length) {
  console.error('EMAIL-237: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-237: Autopilot draws S2e and S2f')
