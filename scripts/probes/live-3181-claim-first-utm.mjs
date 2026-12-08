// LIVE-3181: on the event claim path Claim is the first, primary action (above the cover and the RSVP
// action row on a phone), and the visitor's utm_* tags ride every redirect, link and action on the way
// to a finished claim. Fails while the claim landing drops the tags or the DAWN banner sits under RSVP.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const helper = read('lib/attribution/utm-carry.ts')
const landing = read('app/events/claim/[token]/page.tsx')
const action = read('app/events/claim/[token]/actions.ts')
const button = read('app/events/claim/[token]/claim-button.tsx')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')

for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
  if (!helper.includes(`'${k}'`)) bad.push(`the carry helper drops ${k}`)
}
if (!/export function withUtm\(/.test(helper) || !/export function utmFrom\(/.test(helper)) bad.push('no utmFrom / withUtm helper')

if (!/searchParams/.test(landing) || !/utmFrom\(sp\)/.test(landing)) bad.push('the claim landing never reads the incoming utm tags')
if (!/redirect\(withUtm\(`\/events\/\$\{ev\.slug\}\?claim=/.test(landing)) bad.push('the claim landing redirect drops the utm tags')

if (!/claimEventAction\(token: string, utmIn\?: UtmCarry\)/.test(action) || !/utmFrom\(utmIn/.test(action)) bad.push('the claim action takes no (sanitised) utm tags')
if (!/redirect\(withUtm\(`\/events\/\$\{res\.slug\}\?claimed=1`, utm\)\)/.test(action)) bad.push('the claimed redirect drops the utm tags')
if (!/claimEventAction\(token, utm\)/.test(button)) bad.push('the claim button does not pass the utm tags')

if (!page.includes('const claimUtm = utmFrom(sp)')) bad.push('the event page never reads the utm tags')
const buttons = page.match(/<ClaimButton [^>]*\/>/g) ?? []
if (buttons.length < 2 || buttons.some((b) => !b.includes('utm={claimUtm}'))) bad.push('a claim button on the event page drops the utm tags')
if (/href=\{`\/join\?seq=event-experience-hosts-copy/.test(page)) bad.push('a sign-up claim link is still built without the utm tags')
if (!/const claimJoinHref =[\s\S]{0,400}withUtm\([\s\S]{0,300}claimUtm\)[\s\S]{0,40}claimUtm,/.test(page)) bad.push('the sign-up claim link does not carry the tags on both /join and the return path')

// DAWN: the token banner is the first thing in `notices`, which renders above the cover and the action row.
const dawn = page.slice(page.indexOf('const eventPage = ('))
const notices = dawn.slice(dawn.indexOf('notices={'), dawn.indexOf('cover={'))
const bannerAt = notices.indexOf('<ClaimButton')
const cancelledAt = notices.indexOf('event.is_cancelled')
if (bannerAt < 0 || cancelledAt < 0 || bannerAt > cancelledAt) bad.push('the DAWN claim banner is not the first notice above the cover')
const dawnLead = dawn.slice(dawn.indexOf('bodyLead={'), dawn.indexOf('// Photo gallery'))
if (dawnLead.includes('<ClaimButton')) bad.push('the DAWN claim banner still sits in bodyLead, under the RSVP action row')
if (!/bodyLead=\{\s*claimViaToken \? null :/.test(dawn)) bad.push('the no-token doors can render beside the token banner')
// Frequency: bodyLead renders above the hero card and its join box.
const fqBody = read('components/frequency/members/event/event-body.tsx')
if (!(fqBody.indexOf('{bodyLead}') >= 0 && fqBody.indexOf('{bodyLead}') < fqBody.indexOf('className="card fqm-ev"'))) bad.push('the Frequency claim banner is not above the hero card')
if (/Claim This Event<|<\/Zap>\s*Claim This Event|\/> Claim This Event/.test(page)) bad.push('claim button copy is not sentence case')

if (bad.length) {
  console.error('LIVE-3181: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3181: Claim leads the claim page on every theme and the utm tags ride every hop to a finished claim')
