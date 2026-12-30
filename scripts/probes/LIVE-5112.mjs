// LIVE-5112: app page starter plans (owner 2026-12-30, "use the checklist function as a lead funnel"). Fails until the
// six first app pages render the fill-in starter plan, the plan can be emailed (a lead_magnet capture plus one requested
// email), and Keep building carries the answers into the builder (a Circle brief into Start a Circle).
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (why) => { console.error('LIVE-5112: ' + why); process.exit(1) }
const plans = read('lib/starter-plans/plans.ts')
for (const app of ['events', 'circles', 'spot', 'book', 'web', 'drive']) if (!new RegExp(`\\n  ${app}: \\{\\n    app: '${app}'`).test(plans)) fail(`no starter plan for ${app}`)
if (!/isStarterApp\(id\) \? <StarterPlan/.test(read('components/frequency/site/pages/tools/guide.tsx'))) fail('the app page does not render the starter plan')
const action = read('app/(marketing)/tools/starter-plan-actions.ts')
if (!action.includes('captureLeadMagnet(') || !action.includes('enqueueEmail(') || !action.includes('botCheckMissing(')) fail('Email me my plan does not capture, guard and send')
const ui = read('components/frequency/site/pages/tools/starter-plan.tsx')
if (!ui.includes('answersFromHash(window.location.hash)') || !ui.includes('fq-fb-draft-')) fail('the plan does not reopen from its link or carry into the builder')
if (!/brief=\{brief\.topic \? brief : undefined\}/.test(read('app/(main)/circles/new/page.tsx'))) fail('Start a Circle does not open on a carried brief')
console.log('LIVE-5112: built')
