// LIVE-4955: every in-page link the Frequency site menus and shared links point at lands on a real section.
// Fails while a `/the-community#x` or `/spaces#x` target named in lib/frequency/site-nav.ts or
// components/frequency/site/pages/shared/links.ts has no matching id="x" on that page's body (the menus'
// "Your first gathering" link pointed at #first-night after the 12-02 strip-down removed that section).
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const PAGES = {
  '/the-community': 'components/frequency/site/pages/people/frequency-people.tsx',
  '/spaces': 'components/frequency/site/pages/spaces/frequency-spaces.tsx',
}
const nav = read('lib/frequency/site-nav.ts')
const links = read('components/frequency/site/pages/shared/links.ts')
const targets = new Set()
for (const m of nav.matchAll(/\$\{ROUTES\.(people|spaces)\}#([\w-]+)/g)) targets.add(`${m[1] === 'people' ? '/the-community' : '/spaces'}#${m[2]}`)
for (const m of links.matchAll(/'(\/the-community|\/spaces)#([\w-]+)'/g)) targets.add(`${m[1]}#${m[2]}`)
const bad = []
for (const t of targets) {
  const [path, id] = t.split('#')
  if (!read(PAGES[path]).includes(`id="${id}"`)) bad.push(`${t} has no section`)
}
if (!targets.size) bad.push('no in-page targets found (the parser no longer matches the files)')
if (bad.length) {
  console.error('LIVE-4955: ' + bad.join(' | '))
  process.exit(1)
}
console.log(`LIVE-4955: all ${targets.size} in-page menu targets land on a section`)
