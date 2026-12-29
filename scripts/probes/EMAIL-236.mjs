// EMAIL-236: an approval push carries Send and Review on the notification itself (canvas S4), and Send answers
// with "On its way" and a 10 second Undo (S4a). Fails while the service worker only offers Undo for other pushes.
import { readFileSync } from 'node:fs'
const sw = readFileSync('public/sw.js', 'utf8')
const bad = []
if (!/action:\s*'send'/.test(sw)) bad.push('no Send button on the approval push (S4)')
if (!/action:\s*'review'/.test(sw)) bad.push('no Review button on the approval push (S4)')
if (!/On its way/.test(sw)) bad.push('no "On its way" notice with Undo after Send (S4a)')
if (bad.length) {
  console.error('EMAIL-236: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-236: approval push has Send, Review and the Undo notice')
