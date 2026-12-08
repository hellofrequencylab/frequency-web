// LIVE-3182: the root Space's Automation page lists every email flow Frequency runs in one read-only, staff-only
// section ("Frequency's flows"): campaigns counted from email_events by campaign_id, the root drip sequences, the
// lifecycle emails from lifecycle_send_log, the root email rules and the subscriber nurture, each with a status.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const lib = read('lib/spaces/automation.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const panel = read('components/spaces/automation/platform-flows.tsx')

if (!/export async function listPlatformFlows\(/.test(lib)) fail.push('lib/spaces/automation.ts has no listPlatformFlows loader')
// Grouped (one read for every campaign, not three per campaign), keyed by campaign_id and counting only 'sent' events.
if (!/sendTally\('email_events', 'campaign_id', \w+, 'created_at', \(q\) => q\.eq\('event_type', 'sent'\)\)/.test(lib)) fail.push('campaign sends are not counted from email_events by campaign_id')
if (!/table\('space_drip_enrollments'\)/.test(lib.slice(lib.indexOf('async function dripFlows')))) fail.push('drip flows do not read their enrollments')
if (!/sendTally\('lifecycle_send_log', 'kind', /.test(lib) || !/LIFECYCLE_EMAILS\.filter/.test(lib)) fail.push('lifecycle emails are not listed from the registry and lifecycle_send_log')
if (!/table\('automation_rules'\)/.test(lib.slice(lib.indexOf('async function ruleFlows')))) fail.push('root email rules are not listed')
if (!/table\('nurture_enrollments'\)/.test(lib.slice(lib.indexOf('async function nurtureFlows')))) fail.push('subscriber nurture is not listed')
for (const s of ["'on'", "'weak'", "'off'", "'broken'"]) if (!lib.includes(`export type FlowStatus`) || !lib.includes(s)) fail.push(`status ${s} is missing`)
if (!/export function flowStatus\(/.test(lib)) fail.push('no pure status rule')
if (/\.map\(async/.test(lib.slice(lib.indexOf('FREQUENCY\'S FLOWS')))) fail.push('the flows loader fires a query per flow (batch the reads)')
if (!/space\.slug === CREATOR_CALL_SPACE_SLUG && space\.type === 'root' && \(await isPlatformStaff\(\)\)/.test(body)) fail.push('the section is not gated to staff on the root Space')
if (!/title="Frequency's flows"/.test(body) || !/<PlatformFlows flows=\{platformFlows\} \/>/.test(body)) fail.push('the Automation page does not render the flows section')
for (const col of ['Flow', 'For', 'Fires', 'Status', 'Last sent', 'Sent, 7 days']) if (!panel.includes(`>${col}</th>`)) fail.push(`the flows table has no ${col} column`)
if (!/editHref/.test(panel) || /#[0-9a-fA-F]{3,6}\b/.test(panel)) fail.push('the flows table has no Edit link or uses a hardcoded hex')
if (/'use server'|createAdminClient/.test(panel)) fail.push('the flows table must stay read-only with no admin client')

if (fail.length) { console.error('✗ LIVE-3182:\n  ' + fail.join('\n  ')); process.exit(1) }
console.log("✓ LIVE-3182: the root Space's Automation page lists every email flow with status, last send and sends in 7 days, for staff")
