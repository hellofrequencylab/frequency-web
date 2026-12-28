// LIVE-4958: Emails list rows open the Email app itself, and Home's "Needs you" line stacks under its title.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const core = read('lib/spaces/email-list-core.ts')
if (core.includes('/settings/email')) bad.push('list rows still link the old Settings > Email address')
if (core.includes('/settings/automation')) bad.push('sequence rows still link the old Automation page')
if (!/emailWriteHref\(slug, \{ edit: c\.id \}\)/.test(core)) bad.push('a draft row does not open the writer')
if (!/emailResultHref\(slug, c\.id\)/.test(core)) bad.push('a sent row does not open its results')
if (!/emailSequenceHref\(slug, seq\.id\)/.test(core)) bad.push('a sequence row does not open its sequence')
if (!/\.em-clear \.g\{display:flex;flex-direction:column/.test(read('app/themes/frequency/email-pages.css'))) bad.push('the Needs you title and line still run together')
if (bad.length) {
  console.error(`LIVE-4958: ${bad.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-4958 ok')
