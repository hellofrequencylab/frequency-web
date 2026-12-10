// LIVE-3345: step 1 of Launch Your Business showed the handle as "frequency.community/<handle>", an address Frequency
// does not serve (the Space lives at frequencylocal.com/spaces/<handle>), and its "Free to use" chip shared the class of
// a retired page section, so it drew as a large empty glass panel at 390 and 1280. Fails while either can come back.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const steps = read('components/frequency/site/pages/create-space/create-space-steps.tsx')
const css = read('components/frequency/site/pages/create-space/create-space.css')
if (/frequency\.community/.test(steps)) bad.push('the builder still shows the frequency.community address')
if (!/frequencylocal\.com\/spaces\/<b>/.test(steps)) bad.push('the builder does not show the real Space address')
if (!/className="cs-handle-free"/.test(steps) || !/^\.cs-handle-free\{/m.test(css)) bad.push('the Free to use chip does not have its own class')
if (/className="cs-free"/.test(steps)) bad.push('the Free to use chip still wears the section class cs-free')

if (bad.length) {
  console.error('LIVE-3345 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3345 ok: the builder shows the real Space address and a plain Free to use chip')
