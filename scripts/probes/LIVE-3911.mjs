// LIVE-3911. Pins the consequence: a Space's hours on its website keep one day per line. Before, the Locations block joined
// the owner's lines with a middle dot, so Shear Karma's five lines of hours ran together into one wrapped line on a phone.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const roles = read('components/page-editor/blocks/roles.tsx')
const css = read('components/sites/role-blocks-css.ts')
const checks = [
  [/const hours = str\(prof\.hours\)[\s\S]{0,120}\.join\('\\n'\)/.test(roles), 'the hours lines are still joined onto one line'],
  [css.includes('[data-role="locations"] [data-part="value"]{color:var(--c-text);white-space:pre-line}'), 'the hours value does not keep its line breaks'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3911 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3911 ok: a Space\'s hours keep one day per line on its website')
