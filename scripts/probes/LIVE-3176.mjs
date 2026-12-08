// LIVE-3176: every Book link on the Jack Up the Vibe site lands on a page the site serves. Jack's Space takes no bookings
// yet, so a site Book page would 404; the kit's Book buttons open its own Contact page (ask) instead, and the header
// button is a site path (the chrome CTA is prefixed with the site base, so a /spaces/ path would 404 on his address).
import { readFileSync, existsSync } from 'node:fs'

const path = 'lib/sites/kits/jack-up-the-vibe-site.ts'
const src = existsSync(path) ? readFileSync(path, 'utf8') : ''
const failures = []
if (!src) failures.push('the kit is missing')
if (/'~\/book'/.test(src)) failures.push('a Book link still points at the site Book page, which 404s while the Space takes no bookings')
if (/cta:\s*\{[^}]*href:\s*'\/spaces\//.test(src)) failures.push('the header Book button is a Frequency path, which 404s on the site address')
if (!/cta:\s*\{\s*label:\s*'Book',\s*href:\s*'\/ask'\s*\}/.test(src)) failures.push('the header Book button does not open the Contact page')
if (/Set a length/.test(src)) failures.push('the session cards still show the placeholder chip Set a length')
if (/You book a time\./.test(src)) failures.push('the first step still says you book a time, which the site cannot take yet')
if (/reminder the day before/.test(src)) failures.push('the Contact page still promises booking reminders the site cannot send yet')
const page = existsSync('components/sites/site-page.tsx') ? readFileSync('components/sites/site-page.tsx', 'utf8') : ''
if (!/const contactInMenu = hasContact && !pages\.some\(/.test(page) || !/if \(contactInMenu\) pageLinks\.push/.test(page) || !/hasContact: contactInMenu/.test(page)) failures.push('a site with its own Contact page still gets a second Contact link in its menu')
if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3176: every Book link on the Jack Up the Vibe site opens a page the site serves, and its menu has one Contact')
