// EMAIL-175: the Emails list matches screen D2: a table with Email, Status, When, Clicked and Replied, the row menu in
// its own column, and Ask Vera to draft beside New email. Fails on the stacked list.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const list = read('components/spaces/email/emails-list.tsx')
if (!/<DataTable/.test(list)) bad.push('no table')
for (const h of ['Email', 'Status', 'When', 'Clicked', 'Replied']) if (!new RegExp(`header: '${h}'`).test(list)) bad.push(`no ${h} column`)
if (!/key: 'actions'[^\n]*<EmailRowMenu/.test(list)) bad.push('the menu is not its own column')
if (!/Ask Vera to draft/.test(list)) bad.push('no Ask Vera to draft')
if (!/id="vera"/.test(read('components/spaces/email/email-home.tsx'))) bad.push('Home has no Vera anchor')
if (bad.length) {
  console.error('EMAIL-175: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-175: the Emails list is the D2 table')
