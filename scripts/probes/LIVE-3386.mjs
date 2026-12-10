// LIVE-3386: the contact form's send button sits on its own row, not inline beside the consent checkbox.
import { readFileSync } from 'node:fs'
const src = readFileSync('components/spaces/contact-form-block.tsx', 'utf8')
const row = src.indexOf('<div data-contact-send-row>')
const button = src.indexOf('type="submit"')
if (row < 0 || button < 0 || button < row) {
  console.error('LIVE-3386: the contact form send button is not wrapped in its own row')
  process.exit(1)
}
console.log('LIVE-3386: the send button has its own row')
