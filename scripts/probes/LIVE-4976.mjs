// LIVE-4976: the Business printed card follows the Frequency design system (owner 2026-12-29).
// Consequence: the per-card big number InstantCard prints is the soft sky tint that the redrawn
// Business background expects, and the field spec the template follows says the same.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4976: ${m}`); process.exit(1) }
const img = readFileSync('lib/member-cards/print-images.tsx', 'utf8')
if (!/business:\s*\{[^}]*fill:\s*'rgb\(211, 230, 247\)'/.test(img)) fail('Business big number is not the sky tint rgb(211, 230, 247)')
const fields = JSON.parse(readFileSync('design_handoff/member-cards/fields-v3.json', 'utf8'))
const front = fields['Business front'] ?? []
const num = front.find((l) => l.layer === 'number_large')
if (num?.color !== 'rgb(211, 230, 247)') fail('fields-v3 Business number_large colour does not match the print image')
if (front.some((l) => l.layer === 'icon')) fail('Business front still carries the retired FR icon layer')
if (!readFileSync('design_handoff/member-cards/README.md', 'utf8').includes('LIVE-4976')) fail('handoff README does not describe the redrawn Business face')
console.log('LIVE-4976 ok')
