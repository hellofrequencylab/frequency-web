// LIVE-4517: the Daniel Tyack Space's Spotlight wears its own private theme (the danieltyack.com kit) instead of falling back
// to the plain frame: links in the owner's order with the main one as the big button, the About, and a working contact form.
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const need = (ok, words) => { if (!ok) fails.push(words) }
const page = 'components/spotlight/daniel-tyack-spotlight.tsx'
need(existsSync(page) && existsSync('components/spotlight/daniel-tyack-spotlight.module.css'), 'no Daniel Tyack Spotlight component')
const kit = existsSync(page) ? readFileSync(page, 'utf8') : ''
need(/data-house-theme="daniel-tyack"/.test(kit), 'the Spotlight does not wear the daniel-tyack root')
need(/link\.main/.test(kit) && /submitContactForm/.test(kit), 'the main link or the contact form is missing')
const frame = readFileSync('components/spotlight/space-spotlight.tsx', 'utf8')
need(/siteTheme === 'daniel-tyack' && mayWearTheme\('daniel-tyack', space\.slug\)/.test(frame), 'SpaceSpotlight does not route the daniel-tyack theme to its own look')
need(/<DanielTyackSpotlight\b/.test(frame) && /CountedLinkScope/.test(frame), 'the Daniel Tyack Spotlight is not drawn, or its links are not counted')

if (fails.length) {
  console.error('LIVE-4517 not done:\n  ' + fails.join('\n  '))
  process.exit(1)
}
console.log('LIVE-4517: the Daniel Tyack Spotlight wears its own theme')
