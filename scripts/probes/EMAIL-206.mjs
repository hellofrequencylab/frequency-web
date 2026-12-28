// EMAIL-206: the three things only the old Email page still did now live in the Email app, so the old page can go:
// the month's send meter on Home, the sending health line (0.1% complaint ceiling) on Results, and the note that
// names people a capped send never reached.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-206: ${m}`)
  process.exit(1)
}
const meter = read('components/frequency/email/meter.tsx')
if (!meter.includes('data-meter-upsell="space_email"') || !meter.includes("featureKey: 'space_email'")) fail('Home has no send meter')
if (!read('app/(main)/spaces/[slug]/email/page.tsx').includes('<EmailSendMeter ')) fail('Home does not draw the meter')
if (!/space_email: \{\s*mount: 'components\/frequency\/email\/meter\.tsx'/.test(read('lib/pricing/meter-upsell.ts'))) fail('the meter surface is not registered at its app mount')
const health = read('lib/spaces/email-health-core.ts')
if (!/export const COMPLAINT_CEILING = 0\.001\b/.test(health)) fail('no 0.1% complaint ceiling in the app')
if (!read('app/(main)/spaces/[slug]/email/_routes/results.tsx').includes('health={stats ? sendingHealth(stats) : null}')) fail('Results does not show sending health')
if (!read('app/space-email-policy/page.test.tsx').includes("readFileSync('lib/spaces/email-health-core.ts'")) fail('the policy page test does not read the app ceiling')
if (!read('components/frequency/email/send-queue.tsx').includes('notReachedNote(res.data.notReached)')) fail('a capped send does not say who was left out')
if (!/return ok\(\{ recipientCount: stamped\.data\.recipientCount, notReached: res\.data\.notReached \}\)/.test(read('lib/spaces/email-drafts.ts'))) fail('the draft send drops notReached')
console.log('EMAIL-206: meter, sending health and the not-reached note live in the Email app')
