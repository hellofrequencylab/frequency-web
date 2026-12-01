// LIVE-2633: console pages (Admin console, a Space's manage / CRM / settings) show no Vault footer dock. The
// member shell re-mounted the right rail's foot tab (Vera orb + streak, Zaps, Gems) as a fixed corner dock on
// every console route. Passes when rail-layout.tsx renders the tab only inside the right rail and the corner
// dock styles are gone. Fails on 2026-12-01 main.
import { readFileSync } from 'node:fs'

const bad = []
const layout = readFileSync('components/frequency/members/shell/rail-layout.tsx', 'utf8')
const css = readFileSync('app/themes/frequency/members-shell.css', 'utf8')
if (layout.includes('fqm-console-dock')) bad.push('rail-layout.tsx still mounts the console corner dock')
if ((layout.match(/\{right\.tab\}/g) ?? []).length !== 1) bad.push('the right rail tab renders outside the rail')
if (css.includes('fqm-console-dock')) bad.push('members-shell.css still styles the console corner dock')
if (bad.length) {
  console.error('LIVE-2633: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2633: no Vault dock on console pages')
