// JRN-044 (owner 2026-12-15): "I want users to be able to bounce around onboarding lessons without finishing
// each in order. Hosts should be able to set a strict order or not. For the employee onboarding / training,
// make sure users can skip around freely." Any order is the default; the host's "Steps in order" switch
// (journey_plans.sequential) holds each step until the required steps before it are done, in Focus and in
// the check-off action; team onboarding is always any order with every week open. Fails when any goes.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-044: ${m}`); process.exit(1) }

const order = read('lib/journeys/step-order.ts')
if (!/plan\.sequential \? 'in_order' : 'free'/.test(order)) fail('the step order does not default to any order.')
if (!/if \(teamTrackOpensAll\(plan\)\) return 'free'/.test(order)) fail('team onboarding is not always any order.')

const route = read('lib/journeys/learn-route.ts')
if (!/if \(teamTrackOpensAll\(plan\)\) anchorStart = null/.test(route)) fail('team onboarding weeks still wait on a date.')

const action = read('app/(main)/journeys/[slug]/learn/actions.ts')
if (!/orderWaitingOn\(before, stepOrderOf\(loaded\.plan\)\)/.test(action)) fail('the check-off action does not hold strict order.')
if (!/!teamTrackOpensAll\(loaded\.plan\)/.test(action)) fail('the check-off action holds team onboarding to the week drip.')

const settings = read('components/journey/v2/journey-settings.tsx')
if (!/Steps in order/.test(settings) || !/setJourneyDelivery\(props\.planId, \{ sequential: next \}\)/.test(settings)) fail('hosts have no Steps in order switch.')
const plans = read('lib/journey-plans.ts')
if (!/ongoing, sequential, certificate_enabled/.test(plans) || !/update\.sequential = patch\.sequential/.test(plans)) fail('the switch is not read or saved.')

const focus = read('components/journey/v3/focus/focus-player.tsx')
if (!/orderWaitingOn\(live, stepOrder\)/.test(focus) || !/Opens after/.test(focus)) fail('Focus does not show which step a held step opens after.')
