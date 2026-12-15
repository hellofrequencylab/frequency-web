// LIVE-3881. Pins the consequence: a Space with a live website sends every Spotlight door to that website, not to
// Frequency. The Spotlight wraps its layouts in SiteLinkScope with the map the site chrome uses (one builder).
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const spot = read('components/spotlight/space-spotlight.tsx')
const scope = read('components/spotlight/site-link-scope.tsx')
const page = read('components/sites/site-page.tsx')
const fails = []
if (!/liveSiteLinkMap\(space\)/.test(spot) || (spot.match(/toSite\(/g) ?? []).length < 2) fails.push('the Spotlight does not send its doors to the website')
if (!/siteLocalHref\(href, map\)/.test(scope)) fails.push('the scope does not map through the site link map')
if (!/siteLinkMapFor\(space, siteBase\)/.test(page)) fails.push('the site chrome and the Spotlight build their maps apart')
if (fails.length) {
  console.error(`LIVE-3881 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3881 ok: a Spotlight sends its doors to the Space website')
