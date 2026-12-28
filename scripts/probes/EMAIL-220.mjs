// EMAIL-220: Tell your people is drawn in the email kit (canvas S3, S3a with undo, S3b, S3c, S3d, S3e), on the event
// and shop item pages. Fails when the sheet goes back to the old DAWN dialog, drops the kit wrapper or its CSS,
// loses the scheduled-email Undo, or stops scheduling through the gated campaign actions.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const sheet = read('components/spaces/tell-people-sheet.tsx')
const bad = []
if (!/<div data-kit="email" className="em-tell">/.test(sheet) || !/import '@\/app\/themes\/active\/kit-email'/.test(sheet)) bad.push('the sheet is not in the email kit')
if (/@\/components\/ui\/dialog|@\/components\/ui\/button/.test(sheet)) bad.push('the old dialog or button is back')
if (!/className="sheet" role="dialog" aria-modal="true"/.test(sheet) || !/useDialogFocusTrap\(open, panel\)/.test(sheet)) bad.push('the kit bottom sheet or its focus trap is missing')
if (!/cancelScheduledSpaceCampaign\(plan\.spaceId, plan\.spaceSlug, id\)/.test(sheet) || !/>Undo</.test(sheet)) bad.push('S3a has no Undo')
if (!/That did not go through\./.test(sheet)) bad.push('S3e is missing')
if (!/scheduleSpaceCampaign\(plan\.spaceId, plan\.spaceSlug, created\.data\.id, plan\.sendAt, \{\}\)/.test(sheet)) bad.push('the email skips the gated schedule')
if (!/\.em-tell\{display:contents/.test(read('app/themes/frequency/email-pages.css'))) bad.push('the kit wrapper paints the page')
if (bad.length) {
  console.error('EMAIL-220: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-220: Tell your people is the canvas S3 sheet in the email kit')
