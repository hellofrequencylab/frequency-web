// EMAIL-222: "Where people clicked" on one email's Results is the email itself, as it went out, with a count beside
// each clicked link (canvas D8 / P8c), drawn in a sandboxed frame with its links and scripts taken out. Fails when the
// map goes back to a bare list, the frame loses its sandbox, or the marking stops stripping scripts and links.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const ui = read('components/frequency/email/results.tsx')
const core = read('lib/spaces/email-result-core.ts')
const bad = []
if (!/<iframe className="em-rmapf" title=[\s\S]{0,120}? sandbox="" srcDoc=\{view\.mapHtml\}/.test(ui)) bad.push('no sandboxed email map')
if (!/export function markClicks\(/.test(core) || !core.includes("for (let prev = ''; prev !== safe; )") || !core.includes('.replace(/<\\/?script\\b[^>]*>?/gi') || !/aria-disabled="true" tabindex="-1"/.test(core)) bad.push('the map keeps scripts or live links')
if (!/const mapHtml = await clickMap\(spaceId, id, fold\.links\)/.test(read('lib/spaces/email-result.ts'))) bad.push('the email is not drawn')
if (!/export async function sentCampaignContent[\s\S]{0,200}canReadSpaceEmail\(spaceId\)/.test(read('lib/spaces/email-analytics.ts'))) bad.push('the email read is not gated')
if (bad.length) {
  console.error('EMAIL-222: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-222: Where people clicked is the email with a count beside each link')
