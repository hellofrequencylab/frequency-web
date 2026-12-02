// LIVE-2646 (owner 2026-12-01, beta launch audit card "Real but light"): the Creator Beta is real. The home
// page's host path opens the Space builder instead of the member join, and a Space opened in the Creator Beta
// (December, Pacific) tags its owner beta_hosts. Each check reads code with comments stripped.
import { readFileSync } from 'node:fs'

const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const home = code(read('components/frequency/site/pages/home/frequency-home.tsx'))
if (!/className="pd r" href=\{SITE\.createSpace\}/.test(home)) bad.push('the home page host path still goes to the member join')
const dates = code(read('lib/core/launch-dates.ts'))
if (!/export function opensInHostsBeta/.test(dates) || !/betaPhaseOn\(pacificDay\(at\)\)\?\.id === 'hosts'/.test(dates)) bad.push('no Pacific-day Creator Beta window read from BETA_PHASES')
if (!/HOSTS_BETA_TAG = 'beta_hosts'/.test(dates)) bad.push('no Creator Beta tag key')
if (!/key: 'beta_hosts'/.test(code(read('lib/traits/registry.ts')))) bad.push('beta_hosts is not a registered tag')
const prov = code(read('lib/spaces/provision.ts'))
if (!/opensInHostsBeta\(new Date\(\)\)/.test(prov) || !/assignTag\(profileId, HOSTS_BETA_TAG/.test(prov)) bad.push('createSpace does not tag a Creator Beta owner')

if (bad.length) {
  console.error(`LIVE-2646 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2646 holds: the home host path opens the builder, and December Spaces tag their owners beta_hosts.')
