// LIVE-3592: a bare /join is a beta OFFER, not a form in a box (owner 2026-12-11: "This is seriously bad"). It leads
// with a promise headline, puts Google and the form right under it on a phone, then says what you get, shows live
// proof (this week's gatherings, active Circles, real events) and why now (open beta, Jan 1 launch). Desktop
// splits offer left, form right. No prices and no plan names: the page stays offer-agnostic.
import { readFileSync } from 'node:fs'

const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const join = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
const fails = []

if (!/const offer = current\.id === 'join' && !claimFor/.test(join)) fails.push('join: no offer mode on step 1')
const head = join.indexOf('className="jb-offer-head"')
const card = join.indexOf('<div className="jb-card">')
const body = join.indexOf('className="jb-offer-body"')
if (head < 0 || card < 0 || body < 0) fails.push('join: offer head, card or body missing')
else if (!(head < card && card < body)) fails.push('join: phone order is not headline, form, then the offer body')
if (/<h1 id=\{headingId\}>Join the beta<\/h1>/.test(join)) fails.push('join: the headline is still "Join the beta"')
const offerBody = join.slice(body)
if ((offerBody.match(/<li>\s*<FqIcon name="/g) ?? []).length < 3) fails.push('join: fewer than three things you get')
if (!/Listing your event is always free/.test(offerBody)) fails.push('join: no free listing line for hosts')
if (!/activeCircles/.test(offerBody) || !/whatsOnWeek/.test(offerBody)) fails.push('join: no live proof counts')
if (!/official launch is Jan 1/.test(offerBody)) fails.push('join: no why-now line')
if (/\$\d|Founding Year|per month|\/mo\b/.test(join)) fails.push('join: money talk on the offer')
if (!/activeCircles=\{activeCircles \?\? undefined\}/.test(page)) fails.push('page: active Circles not passed')
if (!/\.jb-stage\[data-offer\]\{[^}]*grid-template-areas:"head card" "body card"/.test(css)) fails.push('css: no desktop split')

if (fails.length) {
  console.error('LIVE-3592 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3592 ok: /join leads with the offer, form first on a phone, proof and why-now after')
