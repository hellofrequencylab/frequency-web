// EMAIL-158: Moments on Email Home (plan 3.2, screens S1 / S1b). Fails when Home has no moments, when Not now is
// not remembered behind the editor gate, or when the switch is missing from .env.example.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
if (!/loadEmailMoments\(space\.id, space\.preferences\)/.test(page) || !/<EmailMoments spaceId=\{space\.id\}/.test(page)) bad.push('Home has no moments')
if (!/envFlag\('EMAIL_MOMENTS_ENABLED'\)/.test(read('lib/spaces/email-moments.ts'))) bad.push('moments are not behind their switch')
const act = read('lib/spaces/email-moments-actions.ts')
if (!/canEditProfile/.test(act) || !/patchSpacePreferences\(spaceId, notNowPatch\(/.test(act)) bad.push('Not now is not remembered behind the editor gate')
if (!/^EMAIL_MOMENTS_ENABLED=$/m.test(read('.env.example'))) bad.push('EMAIL_MOMENTS_ENABLED is not in .env.example')
if (!read('lib/spaces/email-moments-core.test.ts').includes('EMAIL-158')) bad.push('the EMAIL-158 test is missing')
if (bad.length) {
  console.error('EMAIL-158: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-158: Home offers moments; Not now is remembered behind the editor gate')
