// EMAIL-199: with the Email app on, no old Space email screen is reachable; each old address opens the app.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-199: ${m}`)
  process.exit(1)
}
const core = read('lib/spaces/email-app-core.ts')
if (!core.includes('export function appAddressForOldEmail(')) fail('no map from old email addresses to the app')
if (core.includes('/settings/automation?sequence=')) fail('sequence links still open the old Automation page')
const doors = {
  'app/(main)/spaces/[slug]/settings/email/page.tsx': "appAddressForOldEmail(slug, 'email'",
  'app/(main)/spaces/[slug]/marketing/page.tsx': "appAddressForOldEmail(slug, 'marketing'",
  'app/(main)/spaces/[slug]/settings/email-style/page.tsx': "appAddressForOldEmail(slug, 'email-style')",
  'app/(main)/spaces/[slug]/settings/automation/page.tsx': '/email/sequences/${sequence}',
  'components/spaces/marketing/space-marketing.tsx': 'redirect(`/spaces/${slug}/email`)',
}
for (const [file, line] of Object.entries(doors)) {
  const s = read(file)
  if (!s.includes('emailAppTakesOver(slug)') || !s.includes(line)) fail(`${file} still draws its old screen with the app on`)
}
if (!read('lib/spaces/email-app.ts').includes('return Boolean(app && !app.locked)')) fail('a plan-locked Space would loop between the two pages')
if (read('components/frequency/email/home.tsx').includes('/settings/email`}>Turn on email')) fail('Home sends Turn on email to the old page')
console.log('EMAIL-199: old Space email pages open the Email app')
