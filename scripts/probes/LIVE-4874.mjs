// LIVE-4874: entity pages share one back pattern, the breadcrumb with the real name (ADR-2047), the one
// Events and Spaces already draw. Fails while Practices, Channels, Circles or the Journey page still use a
// back link instead.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const fails = []
const practice = read('app/(main)/practices/[id]/page.tsx')
if (!/breadcrumb=\{\[\{ href: '\/practices', label: 'Practices' \}/.test(practice) || /back=\{\{ href: '\/practices'/.test(practice)) fails.push('practices/[id]: no Practices breadcrumb')
const channel = read('app/(main)/channels/[id]/page.tsx')
if (!/breadcrumb=\{\[\{ href: '\/channels', label: 'Channels' \}/.test(channel) || /back=\{\{ href: '\/channels'/.test(channel)) fails.push('channels/[id]: no Channels breadcrumb')
const circle = read('components/frequency/members/circle/circle-shell.tsx')
if (!circle.includes('<Breadcrumbs') || circle.includes('mu-back')) fails.push('circle-shell: still a back link, not the breadcrumb')
const journey = read('components/frequency/members/journey/journey-body.tsx')
if (!/<Breadcrumbs trail=\{\[\{ href: '\/journeys', label: 'Journeys' \}/.test(journey)) fails.push('journey-body: no Journeys breadcrumb')
if (fails.length) {
  console.error('LIVE-4874:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4874 ok: Practices, Channels, Circles and Journeys draw the breadcrumb like Events and Spaces')
