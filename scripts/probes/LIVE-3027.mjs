// LIVE-3027: the walkthrough books on Daniel's own page (/walkthrough), not a Space's Book tab. Dark for a visitor,
// light for a member, the same booking engine locked to the one service, and the old Book links redirect there.
import { readFileSync, existsSync } from 'node:fs'
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const call = read('lib/events/creator-call.ts')
const layout = read('app/walkthrough/layout.tsx')
const body = read('components/frequency/site/pages/funnel/frequency-walkthrough.tsx')
const book = read('app/(main)/spaces/[slug]/(profile)/book/page.tsx')
const member = read('components/spaces/booking-member.tsx')
need(/CREATOR_CALL_PATH = '\/walkthrough'/.test(call), 'outreach links do not point at /walkthrough')
need(/surface=\{signedIn \? 'commons' : 'stage'\}/.test(layout), 'no dark-for-visitor, light-for-member shell')
need(/only=\{\{ serviceId: CREATOR_CALL_SERVICE_ID/.test(body), 'the page does not lock the booking card to the walkthrough')
need(/CREATOR_CALL_SERVICE_ID/.test(body) && /readPublicBookingSetup/.test(body), 'the page does not find the Space that holds the walkthrough service')
need(/serviceId === CREATOR_CALL_SERVICE_ID\) redirect\(walkthroughRedirect/.test(book), 'old Book links do not redirect to /walkthrough')
need(/only\?: \{ serviceId: string/.test(member), 'the booking engine has no single-service mode')
if (fails.length) { console.error('LIVE-3027 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-3027 ok: the walkthrough books on /walkthrough, dark signed out, light signed in.')
