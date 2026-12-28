// EMAIL-194: Sequences in the Email app are the canvas D6 / P7, not the old Automation page.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-194: ${m}`)
  process.exit(1)
}
const list = read('components/frequency/email/sequences.tsx')
for (const s of ['Emails that send themselves when something happens.', 'People in it', 'What should start it?', 'Draft it']) if (!list.includes(s)) fail(`Sequences lacks ${s}`)
const one = read('components/frequency/email/sequence.tsx')
for (const s of ['Did they RSVP to anything?', 'Sends as', 'How it is doing', 'Add a step here']) if (!one.includes(s)) fail(`a sequence lacks ${s}`)
if (!read('app/(main)/spaces/[slug]/email/_routes/sequences.tsx').includes('<SequenceScreen') || !read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes("head === 'sequences'")) fail('no sequence route in the app')
if (!/new Set<EmailAppTab>\(\[[^\]]*'sequences'/.test(read('lib/spaces/email-app-core.ts'))) fail('the nav still opens the old Automation page')
console.log('EMAIL-194: Sequences are the canvas D6 / P7 in the Email app')
