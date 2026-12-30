// LIVE-5113: starter plan follow-ups (owner 2026-12-30, "Build them, off until Jan 5"). Fails until emailing a plan
// enrolls the captured contact in the root Space sequence "Starter plan follow-ups" (switched on in Automations, never
// in code) and the drip merge fields carry the plan.
import { readFileSync } from 'node:fs'
/** A source file's text, or '' when it does not exist yet. Every path is a literal. */
const text = (load) => { try { return load() } catch { return '' } }
const fail = (why) => { console.error('LIVE-5113: ' + why); process.exit(1) }
const io = text(() => readFileSync('lib/starter-plans/followups-io.ts', 'utf8'))
if (!io.includes("FOLLOWUP_SEQUENCE = 'Starter plan follow-ups'") || !io.includes(".eq('enabled', true)") || !io.includes('enrollContactInSequence(')) fail('no switched follow-up enrollment')
if (!text(() => readFileSync('app/(marketing)/tools/starter-plan-actions.ts', 'utf8')).includes('enrollStarterFollowups(')) fail('Email me my plan does not enroll the follow-ups')
const merge = text(() => readFileSync('lib/spaces/drip-merge.ts', 'utf8'))
for (const f of ['plan_name', 'plan_link', 'plan_left', 'plan_tip']) if (!merge.includes(`'${f}'`)) fail(`no {{${f}}} merge field`)
console.log('LIVE-5113: built')
