// LIVE-2931: a cold personal email ends with a friendly way out (reply or one-click unsubscribe) and carries
// the List-Unsubscribe header, so a reader who is not interested leaves instead of reporting.
import { readFileSync } from 'node:fs'
const personal = readFileSync('lib/spaces/drip-personal.ts', 'utf8')
const runner = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }
need(/export function personalOptOutLine\(unsubscribeUrl: string\)/.test(personal), 'no personalOptOutLine(url)')
need(personal.includes('reply "no thanks" or unsubscribe here'), 'the opt-out line does not offer both a reply and an unsubscribe link')
need(!/UNSUBSCRIBE|spam/.test(personal.slice(personal.indexOf('export function personalOptOutLine'), personal.indexOf('export function personalOptOutLine') + 400)), 'the opt-out line shouts or says spam')
need(/buildSpaceUnsubscribeUrl\(\{ baseUrl: SITE_URL, spaceId, email \}\)/.test(runner), 'the personal send builds no unsubscribe URL')
need(/extraHeaders: listUnsubscribeHeaders\(unsubscribeUrl\)/.test(runner), 'the personal send carries no List-Unsubscribe header')
if (fails.length) { console.error('LIVE-2931 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2931 ok: cold personal emails end with a friendly way out and carry one-click unsubscribe.')
