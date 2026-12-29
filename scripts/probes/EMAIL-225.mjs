// EMAIL-225: Email settings has the canvas D9 Heading font choice (the display face or the body face) and a Sign-off
// that goes under every email from the Space, and the email shell draws both. Fails when the choice or the field
// goes, when the shell stops drawing them, or when the sign-off is not sanitized on the server.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const ui = read('components/frequency/email/settings.tsx')
const shell = read('lib/email-studio/shell.ts')
const colors = read('lib/spaces/email-colors.ts')
const bad = []
if (!/>Heading font</.test(ui) || !/setSpaceEmailVoice\(slug, \{ headingFont: f, signOff: voice\.signOff \}\)/.test(ui)) bad.push('no Heading font choice')
if (!/>Sign-off</.test(ui) || !/setSpaceEmailVoice\(slug, \{ headingFont: voice\.headingFont, signOff: value \}\)/.test(ui)) bad.push('no Sign-off field')
if (!/\$\{input\.body\}\$\{signOffHtml\(brand\.signOff, colors\)\}/.test(shell) || !/brand\.headingFont === 'sans' \? doc\.split\(DISPLAY_STACK\)\.join\(FONT_STACK\)/.test(shell)) bad.push('the email does not draw them')
if (!/export function sanitizeSpaceEmailVoice/.test(colors) || !/\.\.\.emailVoiceBrand\(readSpaceEmailVoice\(space\.preferences\)\)/.test(colors)) bad.push('the voice is not sanitized or not on the Space brand')
if (!/const voice = sanitizeSpaceEmailVoice\(raw\)/.test(read('lib/spaces/email-style-actions.ts'))) bad.push('the save trusts the wire')
if (bad.length) {
  console.error('EMAIL-225: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-225: Heading font and Sign-off are set in Email settings and drawn in every Space email')
