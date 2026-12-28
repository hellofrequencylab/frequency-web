// EMAIL-208: the old Space email writer is deleted. ComposerShell, the phone and desktop writers, writer review, the
// template picker and the campaign list are gone; the Email app writer (editor.tsx) is the one place a Space email is
// written, checked, tested, reviewed and sent with undo.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-208: ${m}`)
  process.exit(1)
}
const OLD = 'components/spaces/email/'
const gone = ['composer-shell.tsx', 'use-email-writer.ts', 'writer-switch.tsx', 'desktop-writer.tsx', 'phone-writer.tsx', 'writer-review.tsx', 'template-picker.tsx', 'campaign-list.tsx', 'cancel-scheduled-send.tsx']
const left = gone.filter((f) => existsSync(OLD + f))
if (left.length) fail(`old writer files remain: ${left.join(', ')}`)
const editor = read('components/frequency/email/editor.tsx')
if (!editor.includes('Review and send') || !editor.includes('Send me a test')) fail('the app writer lost Review and send or the test send')
if (!editor.includes('Preview line')) fail('the app writer has no Preview line')
if (!editor.includes("ed.setLook('plain')")) fail('the app writer has no Plain or Theme look')
if (!read('components/frequency/email/send-queue.tsx').includes('UNDO_SECONDS')) fail('the app send has no undo')
if (!read('components/frequency/email/results.tsx').includes('Duplicate this email')) fail('a sent email cannot be the start of a new one')
console.log('EMAIL-208: the old Space email writer is gone; the Email app writer is the one writer')
