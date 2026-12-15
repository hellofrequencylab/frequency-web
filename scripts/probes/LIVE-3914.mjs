// LIVE-3914. Pins the consequence: an offering, library or chapter card photo can carry a description, and it is drawn as the
// photo's alt text. Before, the editor had no field for it and three card renderers drew alt="" (Shear Karma's home cards).
import { existsSync, readFileSync } from 'node:fs'
const roles = existsSync('components/page-editor/blocks/roles.tsx') ? readFileSync('components/page-editor/blocks/roles.tsx', 'utf8') : ''
const checks = [
  [!roles.includes('<Media src={img(s.image)} />'), 'a card photo is still drawn with no description'],
  [/image, alt: text\('Photo description', 'For screen readers\.'\), title: text\('Name'\), body: area/.test(roles), 'an offering card has no Photo description field'],
  [/image, alt: text\('Photo description', 'For screen readers\.'\), title: text\('Name'\), kind:/.test(roles), 'a library card has no Photo description field'],
  [/image, alt: text\('Photo description', 'For screen readers\.'\), name: text\('Name'\), place:/.test(roles), 'a chapter card has no Photo description field'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3914 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3914 ok: offering, library and chapter card photos carry a description')
