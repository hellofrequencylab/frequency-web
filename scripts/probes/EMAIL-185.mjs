// EMAIL-185: the Email side nav ends with the Space switcher (screens D1-D9).
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const nav = read('components/spaces/email/space-email-tabs.tsx')
const sw = read('components/spaces/email/email-space-switcher.tsx')
const fails = []
if (!/<EmailSpaceSwitcher slug=\{slug\} \/>[\s\S]{0,80}<\/nav>/.test(nav)) fails.push('the side nav has no Space switcher at its foot')
if (!/listOperatedSpaces\(/.test(sw) || !/Switch Space/.test(sw) || !/\/settings\/email`/.test(sw)) fails.push('the switcher does not list your Spaces into their Email')
if (fails.length) {
  console.error('EMAIL-185: ' + fails.join('; '))
  process.exit(1)
}
console.log('EMAIL-185: the Email side nav ends with the Space switcher')
