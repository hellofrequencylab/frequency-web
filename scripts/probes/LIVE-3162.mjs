// LIVE-3162: danieltyack.com can wear the private Daniel Tyack kit live, with real links, live events and working forms.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const failures = []
const site = read('components/sites/daniel-tyack-site.tsx')
const server = read('components/sites/daniel-tyack-public.tsx')
const page = read('components/sites/site-page.tsx')
const style = read('lib/theme/site-style.ts')

if (!site || !server) failures.push('no public Daniel Tyack site component')
if (!/danielTyackPageOf\(siteStyle\.theme, space\.slug, pageSlug\)/.test(page) || !/<DanielTyackPublicPage /.test(page)) failures.push('SitePage never hands a daniel-tyack page to the public kit')
if (!/danielTyackMeta\(kitPage\)/.test(page)) failures.push('kit pages have no titles or descriptions of their own')
if (!/mayWearTheme\('daniel-tyack', slug\)/.test(server)) failures.push('public kit is not gated to the Spaces allowed to wear the private theme')
if (!/'daniel-tyack': \['danieltyack'\]/.test(style)) failures.push('private theme is no longer limited to the danieltyack Space')
if (!/loadMensworkLive\(spaceId, \{ events: true/.test(server)) failures.push('public kit does not read the Space\'s own upcoming events')
if ((site.match(/submitContactForm\(/g) ?? []).length < 2) failures.push('contact form and letter signup do not both post through the public contact door')
if ((site.match(/name="company"/g) ?? []).length < 2) failures.push('a public form is missing its honeypot')
if (/\bdisabled(?!=\{pending\})/.test(site) || /needed|placeholder section|DraftTag|previewNotice|Preview only/i.test(site)) failures.push('public site still carries preview placeholders or disabled actions')
if (/<button[^>]*onClick=\{\(\) => (go|open)/.test(site) || !/href=\{hrefOf\(siteBase/.test(site)) failures.push('site navigation is not real page links')
// A value imported from the 'use client' kit into the server half is a client reference, not the value (the 12-08 500).
if (/import \{[^}]*DANIEL_TYACK_PAGES[^}]*\} from '\.\/daniel-tyack-site'/.test(server) || /export const /.test(site)) failures.push('server half imports a value from the client kit; keep shared values in daniel-tyack-pages.ts')
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3162: public Daniel Tyack kit routed for danieltyack only, live events, two working forms with honeypots, real links, no placeholders')
