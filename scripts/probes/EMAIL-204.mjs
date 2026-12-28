// EMAIL-204: the Email app is the only email screen. Its rollout switch is retired and every old Space email mount
// opens it; only a plan-locked Space keeps the old page's notice.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-204: ${m}`)
  process.exit(1)
}
const app = read('lib/spaces/email-app.ts')
if (app.includes("envFlag('EMAIL_APP_ENABLED')") || !/export function emailAppEnabled\(\): boolean \{\s*return true\s*\}/.test(app)) fail('the app still waits on a switch')
if (/^EMAIL_APP_ENABLED=/m.test(read('.env.example'))) fail('.env.example still lists the retired switch')
const body = read('app/(main)/spaces/[slug]/settings/email/email-body.tsx')
if (!body.includes("if (await emailAppTakesOver(slug)) redirect(emailTabHref(slug, 'home'))")) fail('the old Email body still draws its screens')
if (!read('app/(main)/spaces/[slug]/settings/email/page.tsx').includes('if (await emailAppTakesOver(slug)) redirect(')) fail('the old Email page no longer hands over')
if (!read('components/spaces/marketing/space-marketing.tsx').includes('if (await emailAppTakesOver(slug)) redirect(')) fail('Manage Marketing no longer hands over')
console.log('EMAIL-204: the Email app is the only email screen')
