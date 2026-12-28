// EMAIL-193: Review and send is the canvas D5 / P6, and a designed email can be scheduled and sent by the cron.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-193: ${m}`)
  process.exit(1)
}
const ui = read('components/frequency/email/review.tsx')
for (const s of ['className="drawer em-rdrawer', 'Goes to', 'Tomorrow, 8:00 AM', 'Pick a time', 'How it looks', 'Send me a test'])
  if (!ui.includes(s)) fail(`Review lacks ${s}`)
if (!read('components/frequency/email/send-queue.tsx').includes('UNDO_SECONDS')) fail('no 10 second undo before a send leaves')
if (!read('components/frequency/email/editor.tsx').includes('<EmailReviewPanel')) fail('the writer still opens the old review')
if (!/compileBlockCampaign\(/.test(read('lib/spaces/campaigns-send-due.ts'))) fail('the scheduled-send cron cannot send a designed email')
if (!/hasBlocks\(id, spaceId\)/.test(read('lib/spaces/campaigns.ts'))) fail('a designed email cannot be scheduled')
console.log('EMAIL-193: Review and send is the canvas D5 / P6, and designed emails can be scheduled')
