// EMAIL-192: the Email app's writer is the handoff canvas's D3 / D4 / P3-P5, one block editor.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-192: ${m}`)
  process.exit(1)
}
const ui = read('components/frequency/email/editor.tsx')
for (const s of ['Review and send', 'main className="g em-ed', 'className="mail', 'Use this', 'em-slash'])
  if (!(ui + read('components/frequency/email/editor-blocks.tsx')).includes(s)) fail(`the writer lacks ${s}`)
if (!read('app/(main)/spaces/[slug]/email/_routes/write.tsx').includes('<EmailEditorScreen') || !read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes("head === 'write'")) fail('no writer route in the app')
if (!read('lib/spaces/email-app-core.ts').includes('/email/write')) fail('Home and Emails still open the old writer')
if (!/refuse|sent|sending/.test(read('lib/spaces/email-drafts.ts').match(/export async function saveSpaceEmailDraft[\s\S]{0,1500}/)?.[0] ?? '')) fail('a sent email can still be saved over')
console.log('EMAIL-192: the writer is the canvas D3 / D4 / P3-P5 in the Email app')
