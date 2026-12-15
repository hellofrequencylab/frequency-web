// LIVE-3884. Pins the consequence: every door on the Shear Karma site stays on the site. The kit names no GlossGenius,
// shearkarma.com/post or Frequency address; Book is the site's own booking door; the letter takes the email in its card;
// the journal has a page of its own; and a Book or Contact door lands on the page that holds the form when the site has
// no reserved Contact page. The rendered check lives in lib/sites/kits/shear-site.links.test.tsx.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const kit = read('lib/sites/kits/shear-site.ts')
const code = kit.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')
const fails = []
const lower = code.toLowerCase()
if (['glossgenius', 'shearkarma.com/post', 'frequencylocal'].some((name) => lower.includes(name))) fails.push('the kit names an address off the site')
if (!/const BOOK = '~\/book'/.test(code)) fails.push('Book does not go to the site\'s own booking door')
if (!/role\('RoleLetter', \{[\s\S]{0,400}form: true/.test(code)) fails.push('the letter does not take the email on the site')
if (!/slug: 'journal'/.test(code) || !/RoleLibrary/.test(code)) fails.push('the kit has no journal page')
if (!/cta: \{ label: 'Book', href: '\/book' \}/.test(code)) fails.push('the header Book button does not go to the Book page')
if (!/m\.formHref/.test(read('lib/sites/house-theme.ts')) || !/contactFormPageSlug/.test(read('lib/sites/site-link-map.ts'))) fails.push('a Book or Contact door has no form page to land on')
if (!/doors\.formHref/.test(read('lib/sites/editor/state.ts'))) fails.push('the header Book button has no door before the Space takes bookings')
const test = read('lib/sites/kits/shear-site.links.test.tsx')
if (!/glossgenius/.test(test) || !/shearkarma\\\.com\\\/post/.test(test) || !/frequencylocal/.test(test)) fails.push('no test reads every drawn href')
if (fails.length) {
  console.error(`LIVE-3884 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3884 ok: every door on the Shear Karma site stays on the site')
