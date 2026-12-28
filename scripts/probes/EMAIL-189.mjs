// EMAIL-189: "Design an email" on Email Settings opens the new Emails tab, not the older designer list at /marketing.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const ui = read('components/spaces/email/email-settings.tsx')
const line = ui.split('\n').find((l) => l.includes('>Design an email<')) ?? ''
if (!line.includes('/settings/email?view=emails') || line.includes('/marketing`')) {
  console.error('EMAIL-189: "Design an email" still opens the older designer list')
  process.exit(1)
}
console.log('EMAIL-189: "Design an email" opens the new Emails tab')
