// LIVE-3663, revised for Creator Beta. Host invitations start at /start/host.
// The explicit builder link and the historical beta_hosts tag are unchanged.
import { readFileSync } from 'node:fs'

const home = readFileSync('components/frequency/site/pages/home/frequency-home.tsx', 'utf8')
const fails = []

if (!home.includes("const hostHref = '/start/host'") || !home.includes("const hostCta = 'Start free'"))
  fails.push('home: the primary host invitation must start at /start/host')
const uses = home.match(/href=\{hostHref\}/g) ?? []
if (uses.length < 2) fails.push(`home: only ${uses.length} of the 2 host buttons use the beta-aware link`)
if (!/<Link className="pd r" href=\{SITE\.createSpace\}>[\s\S]{0,600}?<span className="dg">Open your Space →<\/span>/.test(home))
  fails.push('home: the Path two builder door does not say Open your Space')
if (/href=\{SITE\.createSpace\}>\s*\{hostCta\}/.test(home) || /href=\{SITE\.createSpace\}>[\s\S]{0,400}?\{hostCta\} →/.test(home))
  fails.push('home: a button showing the beta label still opens the Space builder')

const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const dates = code(readFileSync('lib/core/launch-dates.ts', 'utf8'))
if (!/export function opensInHostsBeta/.test(dates) || !/betaPhaseOn\(pacificDay\(at\)\)\?\.id === 'hosts'/.test(dates)) fails.push('no Pacific-day Creator Beta window read from BETA_PHASES')
if (!/HOSTS_BETA_TAG = 'beta_hosts'/.test(dates)) fails.push('no Creator Beta tag key')
if (!/key: 'beta_hosts'/.test(code(readFileSync('lib/traits/registry.ts', 'utf8')))) fails.push('beta_hosts is not a registered tag')
const prov = code(readFileSync('lib/spaces/provision.ts', 'utf8'))
if (!/opensInHostsBeta\(new Date\(\)\)/.test(prov) || !/assignTag\(profileId, HOSTS_BETA_TAG/.test(prov)) fails.push('createSpace does not tag a Creator Beta owner')

if (fails.length) {
  console.error('LIVE-3663 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3663 ok: the Start free buttons open /start/host, and December Spaces still tag their owners beta_hosts')
