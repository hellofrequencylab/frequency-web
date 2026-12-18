// EMAIL-127: cold outreach tracking tells the truth, so the owner can see where people drop off.
// Fails on the tree before: a mail scanner opening every link within two minutes of the send was counted as a person
// (and fed the engagement rules), every drip click was logged as a 'qr' scan, FlowWeb's outcomes never saw a
// utm_source=outreach click, claim or sign-up, a lead who joined as mandy@shop.com after we wrote hello@shop.com
// never read as signed up, and the niche door, walkthrough and claim banner had no first-party view or click count.
// Runs the behaviour tests, not a grep: the /q door's counts, the outreach outcome rows, the domain match, the sink.
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const bad = []
const tests = [
  'app/q/outreach-click.test.ts',
  'lib/spaces/drip-click.test.ts',
  'lib/flowweb/outcomes.test.ts',
  'lib/flowweb/crm.test.ts',
  'lib/analytics/funnel-steps.test.ts',
]
for (const t of tests) if (!existsSync(t)) bad.push(`missing ${t}`)
if (!bad.length) {
  try {
    execSync(`pnpm exec vitest run ${tests.join(' ')} -t "EMAIL-127"`, { stdio: 'pipe' })
  } catch (e) {
    bad.push(`the EMAIL-127 tests fail: ${String(e.stdout ?? '').split('\n').filter((l) => /FAIL|✗|×/.test(l)).slice(0, 5).join(' ; ')}`)
  }
}
if (bad.length) {
  console.error('EMAIL-127: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-127: scanner clicks stay out of the human count, drip clicks read as email, FlowWeb sees outreach outcomes, a same-domain sign-up matches, and the outreach pages count views and claim clicks')
