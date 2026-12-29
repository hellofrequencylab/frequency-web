// LIVE-4895: a Space website serves its own Give page (/give) while the Space has an open fund that can take a gift, names
// it in the site menu, and a gift made there is paid on the site with an email and comes back to the site. Fails when the
// site page no longer serves the Give page, when the give action is gone or stops building its return pages from the
// Space's own site address, or when the gift checkout ignores the site's return pages or the guest email.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const page = read('components/sites/site-page.tsx')
const give = read('lib/sites/site-give.ts')
const action = read('lib/sites/site-give-actions.ts')
const checkout = read('lib/billing/space-donation-checkout.ts')
const form = read('components/sites/site-give-form.tsx')

if (!/export const SITE_GIVE_SLUG = 'give'/.test(give)) bad.push('lib/sites/site-give.ts does not name the Give page')
if (!/!ask\?\.id \|\| !ask\.isActive \|\| !canGive/.test(give)) bad.push('the Give page is not limited to an open fund that can take a gift')
if (!/<SiteGive /.test(page)) bad.push('the site page never draws the Give page')
if (!/pageSlug === SITE_GIVE_SLUG && !!give && !websitePage/.test(page)) bad.push('the site page does not serve /give (or lets it beat an owner page named give)')
if (!/label: 'Give' \}\)/.test(page)) bad.push('the site menu does not name the Give page')
if (!/^'use server'/.test(action)) bad.push('lib/sites/site-give-actions.ts is not a server action module')
if (!/siteBaseUrl\(space\.slug, await boundSiteDomain\(space\)/.test(action)) bad.push('the give action does not build its return pages from the site address')
if (!/guestEmail: donorProfileId \? null : email/.test(action)) bad.push('a signed-out visitor cannot give with an email')
if (!/rateLimitOk\('site_give_checkout'/.test(action) || !/company/.test(action)) bad.push('the give door lost its rate limit or honeypot')
if (!/customer_email: guestEmail/.test(checkout)) bad.push('the gift checkout ignores the guest email')
if (!/checkoutReturnFields\(ui, opts\.returnTo \?\?/.test(checkout)) bad.push('the gift checkout ignores the site return pages')
if (!/result\.data\.clientSecret/.test(form) || !/result\.data\.url/.test(form)) bad.push('the give form does not branch on both on-page and hosted checkout')

if (bad.length) {
  console.error('LIVE-4895 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4895 ok: the Space website serves /give, names it in the menu, and takes the gift on the site with an email')
