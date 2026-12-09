// LIVE-3273: the home page keeps its promise. The visitor hero says "find a class, a walk or a weekly Circle
// near you"; its main button must open this week's events (guest RSVP, no account), with Join the beta second.
// The location pill opens the events too, the launch market reads North County (home and the Thursday
// subject), and the Browse / Host label's dark ink follows the side, not the post-hydration aria-pressed.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
const home = read('components/frequency/site/pages/home/frequency-home.tsx')
const links = read('components/frequency/site/pages/shared/links.ts')

if (!/happening:\s*'\/discover\/events'/.test(links)) bad.push('SITE has no events door')
const ctas = home.slice(home.indexOf('<div className="ctas">'), home.indexOf('</div>', home.indexOf('<div className="ctas">')))
const pOnly = [...ctas.matchAll(/<Link className="([^"]*p-only[^"]*)" href=\{SITE\.(\w+)\}/g)].map((m) => [m[1], m[2]])
if (!pOnly.length || pOnly[0][1] !== 'happening' || !/fq-iri-btn/.test(pOnly[0][0]) || /btn-ghost/.test(pOnly[0][0])) {
  bad.push('the visitor hero main button does not open this week’s events: ' + JSON.stringify(pOnly))
}
if (!pOnly.some(([c, h]) => h === 'join' && /btn-ghost/.test(c))) bad.push('Join the beta is not the second (ghost) button in the visitor hero')
if (!/SEE_WEEK_CTA = 'See what’s happening this week'/.test(home)) bad.push('the main button does not say See what’s happening this week')
if (!/<LocPill href=\{SITE\.happening\} city=\{areaLabel\(on\.city\)\}/.test(home)) bad.push('the home location pill still opens /join or shows the raw town')

const region = read('lib/onboarding/home-region.ts')
if (!/LAUNCH_AREA_LABEL = 'North County'/.test(region)) bad.push('no North County label for the launch market')
if (!/regionName:\s*regionLabel\(bundle\.region\)/.test(read('app/api/cron/this-week/route.ts'))) bad.push('the Thursday subject still reads the raw region name (This week in Encinitas)')

const css = read('app/themes/frequency/kit-site.css')
if (!/\[data-side="p"\] \.sw button\[data-set="p"\]/.test(css)) bad.push('the Browse label ink waits for hydration (pale on cyan)')

if (bad.length) {
  console.error('LIVE-3273: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-3273 ok: home main button opens this week, Join second, North County label, readable pill')
