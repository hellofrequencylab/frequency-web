// EMAIL-195: Audiences in the Email app are the canvas D7 / P10, not the old Settings view.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-195: ${m}`)
  process.exit(1)
}
const screen = read('components/frequency/email/audiences.tsx')
for (const s of ['Email these people', 'Some of the people in it', 'Always left out:', 'Add a rule', 'Remove this rule', 'Save your own groups', 'These rules leave nobody.']) if (!screen.includes(s)) fail(`Audiences lacks ${s}`)
if (!read('app/(main)/spaces/[slug]/email/_routes/audiences.tsx').includes('<AudiencesScreen') || !read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes("head === 'audiences'")) fail('no Audiences route in the app')
if (!/new Set<EmailAppTab>\(\[[^\]]*'audiences'/.test(read('lib/spaces/email-app-core.ts'))) fail('the nav still opens the old Audiences view')
if (!read('components/frequency/email/editor-states.tsx').includes('pickSpaceEmailAudience(spaceId, res.data.id, to)')) fail('Email these people does not pick the list')
console.log('EMAIL-195: Audiences are the canvas D7 / P10 in the Email app')
