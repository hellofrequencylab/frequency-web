// LIVE-2661: the admin "Gates start" picker saves and shows the day in Pacific, so a re-save cannot pull
// the beta end back to midnight UTC (4 PM Pacific the day before). Owner 2026-12-01: the beta ends at
// midnight Pacific on Jan 31.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const miss = []
const beta = read('lib/pricing/beta.ts')
if (!/export function graceUntilFromGatesDay\(/.test(beta)) miss.push('no graceUntilFromGatesDay in lib/pricing/beta.ts')
if (!/wallClockInstant\(`\$\{raw\}T00:00`, HOME_TZ\)/.test(beta)) miss.push('the picked day is not read as 00:00 in HOME_TZ')
if (!/export function gatesDayFromGraceUntil\(/.test(beta)) miss.push('no gatesDayFromGraceUntil in lib/pricing/beta.ts')
const actions = read('app/(main)/admin/pricing/actions.ts')
if (!/setPricingSetting\('beta_grace', \{ until: raw \? graceUntilFromGatesDay\(raw\) : null \}/.test(actions)) miss.push('saveBetaGrace stores the raw day (midnight UTC)')
const load = read('app/(main)/admin/pricing/load.ts')
if (!/graceDay: gatesDayFromGraceUntil\(grace\.until\)/.test(load)) miss.push('load does not hand the console the Pacific day')
const consoleSrc = read('app/(main)/admin/pricing/pricing-console.tsx')
if (/toISOString\(\)\.slice\(0, 10\)/.test(consoleSrc.slice(consoleSrc.indexOf('function BetaGraceRow')))) miss.push('BetaGraceRow still derives the day in UTC')
if (/gates begin on[^`]*00:00 UTC/.test(consoleSrc)) miss.push('console copy still says 00:00 UTC')
if (miss.length) { console.error('LIVE-2661: ' + miss.join('; ')); process.exit(1) }
console.log('LIVE-2661 holds: the admin gates-start day is saved and shown in Pacific.')
