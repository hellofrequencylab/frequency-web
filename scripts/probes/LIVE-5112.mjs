// LIVE-5112: app page starter plans (owner 2026-12-30, "use the checklist function as a lead funnel"). Fails until the
// six first app pages render the fill-in starter plan, the plan can be emailed (a lead_magnet capture plus one requested
// email), and Keep building carries the answers into the builder (a Circle brief into Start a Circle).
import { readFileSync } from 'node:fs'
/** A source file's text, or '' when it does not exist yet. Every path is a literal. */
const text = (load) => { try { return load() } catch { return '' } }
const fail = (why) => { console.error('LIVE-5112: ' + why); process.exit(1) }
const plans = text(() => readFileSync('lib/starter-plans/plans.ts', 'utf8'))
for (const app of ['events', 'circles', 'spot', 'book', 'web', 'drive']) if (!new RegExp(`\\n  ${app}: \\{\\n    app: '${app}'`).test(plans)) fail(`no starter plan for ${app}`)
if (!/isStarterApp\(id\) \? <StarterPlan/.test(text(() => readFileSync('components/frequency/site/pages/tools/guide.tsx', 'utf8')))) fail('the app page does not render the starter plan')
const action = text(() => readFileSync('app/(marketing)/tools/starter-plan-actions.ts', 'utf8'))
if (!action.includes('captureLeadMagnet(') || !action.includes('enqueueEmail(') || !action.includes('botCheckMissing(')) fail('Email me my plan does not capture, guard and send')
const ui = text(() => readFileSync('components/frequency/site/pages/tools/starter-plan.tsx', 'utf8'))
if (!ui.includes('answersFromHash(window.location.hash)') || !ui.includes('fq-fb-draft-')) fail('the plan does not reopen from its link or carry into the builder')
if (!/brief=\{brief\.topic \? brief : undefined\}/.test(text(() => readFileSync('app/(main)/circles/new/page.tsx', 'utf8')))) fail('Start a Circle does not open on a carried brief')
console.log('LIVE-5112: built')
