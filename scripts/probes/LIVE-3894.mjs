// LIVE-3894. Pins the consequence: an owner who links a website block to one of the site's item pages the way the editor
// says to (`~/shop/<id>`, `~/events/<slug>`, `~/journal/<slug>`, `~/join/<id>`) keeps the visitor on the website. The role
// blocks turn `~/` into `/spaces/<slug>/`, and siteLocalHref used to accept only one segment after the slug, so the link fell
// through to the Space's page on Frequency. The fact that makes it true: siteLocalHref reads this Space's spelling of an
// item page as the bare item path before its item checks.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const src = read('lib/sites/house-theme.ts')
const fn = src.slice(src.indexOf('export function siteLocalHref'))
const unwrap = fn.indexOf('(?:events|shop|journal|join)')
const firstItem = fn.indexOf('const event =')
const checks = [
  [unwrap > 0 && firstItem > unwrap, 'siteLocalHref still sends ~/shop/<id> and the other item pages to Frequency'],
  [/=== m\.slug\) path = own\[2\]/.test(fn), 'another Space\'s item page could be taken for this site\'s'],
  [/LIVE-3894/.test(read('lib/sites/house-theme.test.ts')), 'no test pins the ~/ spelling of an item page'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3894 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3894 ok: a ~/ link to an item page stays on the website')
