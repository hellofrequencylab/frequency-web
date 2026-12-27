// EMAIL-173: every email designer door (they all render ComposeFields) shows the new writer's envelope: Subject and
// Preview line, the writer's Checks, and the sender, type and replies under More options. Fails on the old stack.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const t = read('components/admin/email-studio/compose-toolbar.tsx')
const fields = t.slice(t.indexOf('export function ComposeFields'), t.indexOf('function DesignerChecks') > 0 ? t.indexOf('function DesignerChecks') : undefined)
if (!/data-email-envelope/.test(fields)) bad.push('no envelope')
if (!/>Preview line</.test(fields) || />\s*Preheader\s*</.test(fields)) bad.push('the preview line is still labelled Preheader')
if (!/<DesignerChecks subject=\{subject\} preheader=\{preheader\} \/>/.test(fields)) bad.push('no Checks on the designer')
if (!/>More options</.test(fields)) bad.push('From name, type and replies are not under More options')
if (!/export function designerChecks/.test(read('lib/spaces/email-writer-core.ts'))) bad.push('no shared designer checks')
if (bad.length) {
  console.error('EMAIL-173: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-173: every designer door uses the new writer envelope')
