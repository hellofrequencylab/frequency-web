// EMAIL-198: Settings in the Email app are the canvas D9 / P11, and turning email on still needs the promise.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-198: ${m}`)
  process.exit(1)
}
const screen = read('components/frequency/email/settings.tsx')
for (const s of ['Email settings', 'Button and links', 'Sending inboxes', 'Always on', 'Email is on for this Space', 'I have permission to email these people and will follow anti-spam rules.', 'turnOffQuestion(scheduled, sequences)']) if (!screen.includes(s)) fail(`Settings lacks ${s}`)
if (!screen.includes('setSpaceEmailEnabled(spaceId, slug, true, yes)')) fail('turning email on does not pass the promise')
if (!read('components/frequency/email/settings-sender.tsx').includes('Send from my own domain')) fail('no sender card')
if (!read('app/(main)/spaces/[slug]/email/_routes/settings.tsx').includes('<EmailSettingsScreen') || !read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes("head === 'settings'")) fail('no Settings route in the app')
if (!/new Set<EmailAppTab>\(\[[^\]]*'settings'/.test(read('lib/spaces/email-app-core.ts'))) fail('the nav still opens the old Settings view')
console.log('EMAIL-198: Settings are the canvas D9 / P11 in the Email app')
