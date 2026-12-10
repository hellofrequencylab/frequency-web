// HYG-263: Site Watch's first full read (2026-12-10) saw zero key events for 15 days and no Ads cost, and called
// a 14%-engaged crawler spike "real people". Reads the wiring: Ads cost and key-event reports skip the hostName
// filter (advertiser metrics refuse it; Measurement Protocol events carry no host), and the spike rule judges
// engagement against the site's own baseline rate.
import { readFileSync } from 'node:fs'
const google = readFileSync('lib/site-watch/google.ts', 'utf8')
const rules = readFileSync('lib/site-watch/rules.ts', 'utf8')
const bad = []
if (!/opts\.allHosts \? \{\} :/.test(google)) bad.push('runReport cannot skip the hostName filter')
if (!/advertiserAdCost[^\n]*\}, all\)/.test(google)) bad.push('the Ads cost report still filters by hostName')
if ((google.match(/metrics: \[\{ name: 'keyEvents' \}\], limit: 50 \}, all\)/g) ?? []).length < 3) bad.push('key-event reports still filter by hostName')
if (!/const botShaped = engagedRate < Math\.max\(0\.1, baseRate \/ 2\)/.test(rules)) bad.push('spike rule still uses a fixed 10% engaged cut')
if (bad.length) { console.error('HYG-263 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-263 ok: Site Watch reads Ads cost and server key events, and tells crawler spikes from real ones')
