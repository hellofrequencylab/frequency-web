// LIVE-3131 probe (owner 2026-12-07, "We just started Conscious Copper Armory and nothing populated for blocks. Please make
// it the same blocks as the Daniel Tyack space"): a new Space page is born as the standard page, the same blocks as the
// danieltyack Space page with sample words, not a list of data sections that draw nothing until the Space has records.
import fs from 'node:fs'
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')
const bad = []
const std = read('lib/spaces/standard-page.ts')
const order = ['editorial', 'cardGrid', 'offerings', 'booking', 'zigzag', 'features', 'memberships', 'faq', 'contactForm', 'accentBeat', 'contact', 'business']
let at = -1
for (const type of order) {
  const i = std.indexOf(`type: '${type}'`, at + 1)
  if (i < 0) { bad.push(`the standard page has no ${type} block where the danieltyack page has one`); break }
  at = i
}
if (!/export function standardPageDocument\(name: string, slug: string\)/.test(std)) bad.push('there is no standard Space page')
const guard = read('lib/spaces/page-blocks.ts')
if (!/sanitizeNodeLayout\(standardPageDocument\(space\.brandName \|\| space\.name, space\.slug\), 'space'\)/.test(guard)) bad.push('a new Space page is not born as the standard page')
if (!/export function isBareBirthSeed\(/.test(guard) || !/const bare = isBareBirthSeed\(prefs\.profileLayout\) && !prefs\.profileLayoutDraft/.test(guard)) bad.push('a page left with only the bare birth seed is never upgraded')
if (bad.length) { console.error('LIVE-3131:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3131: a new Space page is born with the same blocks as the danieltyack Space page')
