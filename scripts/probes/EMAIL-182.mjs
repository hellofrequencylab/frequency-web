// EMAIL-182: a designed draft opened from the Emails list (?open=) lights the Emails tab, not Settings.
import { readFileSync, existsSync } from 'node:fs'
const p = 'app/(main)/spaces/[slug]/marketing/page.tsx'
const page = existsSync(p) ? readFileSync(p, 'utf8') : ''
if (!/openId && envFlag\('EMAIL_HOME_V2_ENABLED'\) \? \(\s*<SpaceEmailTabs slug=\{space\.slug\} view="emails" \/>/.test(page)) {
  console.error('EMAIL-182: an opened draft does not light Emails')
  process.exit(1)
}
console.log('EMAIL-182: an opened draft lights Emails')
