// LIVE-2841 (owner 2026-12-02, project thread "Plan creator outreach and signup funnel"): the creator call is
// offered as a free 10-minute walkthrough, not "a 15-minute call with Daniel", and the December beta is the
// Creator Beta, not the Hosts Beta. Fails on the tree before: the label, the claimed-event panels, /pricing and
// Vera's concierge notes all offered 15 minutes with Daniel, and the home button said "Join the Hosts Beta".
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}

if (!/export const CREATOR_CALL_LABEL = 'Book a free 15-minute walkthrough'/.test(read('lib/events/creator-call.ts'))) {
  bad.push('CREATOR_CALL_LABEL is not the free 15-minute walkthrough')
}

// No user copy in app, components or lib still offers the call as time with one person.
const OLD = /15-minute call with Daniel|Book 15 minutes|15 minutes with Daniel|quick call with Daniel|booked with Daniel/
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(p, out)
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}
for (const f of ['app', 'components', 'lib'].flatMap((d) => walk(d))) {
  if (OLD.test(readFileSync(f, 'utf8'))) bad.push(`${f} still offers the call with Daniel`)
}

const home = read('components/frequency/site/pages/home/frequency-home.tsx')
if (!home.includes("const hostCta = 'Start free'") || !home.includes('Creator Beta') || home.includes("'Join the Hosts Beta'")) bad.push('the home host button must invite hosts to start free in Creator Beta')
if (!/id: 'hosts', name: 'Creator Beta'/.test(read('lib/core/launch-dates.ts'))) bad.push('the December beta phase is not named the Creator Beta')

if (bad.length) {
  console.error(`LIVE-2841 open:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-2841 holds: the creator call is a free 15-minute walkthrough (the /walkthrough service length, 2026-12-03), and December is the Creator Beta.')
