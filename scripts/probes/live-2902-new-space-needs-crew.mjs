#!/usr/bin/env node
// LIVE-2902 (R9, owner ruling 2026-12-02): after the beta ends, a NEW self-serve Space needs the person to pay
// for Crew (the billed-Crew predicate from LIVE-2901), only while the CREW_SPACE_TOOLS switch is on. An owner of a
// paid Space passes. Claimed and seeded Spaces, and every Space that exists, stay free. The beta end has one source
// (BETA_CREW_PAYS_UNTIL), the refusal names Crew through the label, links /upgrade and types no price.
// Fails on the tree before the change: the first Space was open to every member, the gate waited on the grace row,
// and it read the comp-filled realMembershipTier.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

// The pure rule.
const limits = read('lib/pricing/space-limits.ts')
if (!/export function newSpaceNeedsCrew\(opts: \{ flagOn: boolean; now: Date; betaEndsAt: Date \}\)/.test(limits))
  bad.push('there is no pure newSpaceNeedsCrew(flagOn, now, betaEndsAt) in lib/pricing/space-limits.ts')
if (!/opts\.flagOn && opts\.now\.getTime\(\) > opts\.betaEndsAt\.getTime\(\)/.test(limits))
  bad.push('newSpaceNeedsCrew does not need both the switch and a passed beta end')
if (!/if \(ctx\.requireCrewForNew && !ctx\.billedCrew\) return false/.test(limits))
  bad.push('canCreateSpace does not refuse a new Space without billed Crew when the rule is on')
const paidFirst = limits.indexOf('if (ctx.ownsPaidSpace) return true')
const crewRule = limits.indexOf('if (ctx.requireCrewForNew && !ctx.billedCrew) return false')
if (paidFirst < 0 || crewRule < 0 || paidFirst > crewRule) bad.push('an owner of a paid Space is not let through before the Crew rule')
if (!/export const SPACE_NEEDS_CREW_HREF = '\/upgrade'/.test(limits)) bad.push('the Crew refusal does not link /upgrade')
if (!/ENTITLEMENT_LABEL\.crew/.test(limits)) bad.push('the Crew refusal does not read the plan label')
const lineFn = limits.slice(limits.indexOf('export function newSpaceNeedsCrewLine'), limits.indexOf('export function newSpaceNeedsCrew('))
const reasons = [...(limits.match(/reason: `[^`]*`/g) ?? []), ...(lineFn.match(/`[^`]*`|'[^']*'/g) ?? [])].join(' ')
if (/\$\d|\d+%|\bCrew\b/.test(reasons)) bad.push('a refusal line types a price, a percent or the plan name by hand')

// A member from a paid plan's card is told how that plan follows; the hint is words only, never a grant.
if (!/export function newSpaceNeedsCrewLine\(plan\?: string \| null\)/.test(limits)) bad.push('there is no newSpaceNeedsCrewLine(plan) shared by the wizard and /launch')
if (!/if \(isPaidSpacePlan\(plan\)\)/.test(lineFn) || !/SPACE_PLAN_LABEL\[asSpacePlan\(plan\)\]/.test(lineFn)) bad.push('the Crew refusal does not name the paid plan the member chose, through the label')
if (!/reason: newSpaceNeedsCrewLine\(ctx\.plan\)/.test(limits)) bad.push('spaceCreationBlock does not word the refusal for the plan hint')
if (/ctx\.plan/.test(limits.slice(limits.indexOf('export function canCreateSpace'), limits.indexOf('export function spaceCreationBlock(')))) bad.push('the plan hint opens the gate (it must only word the refusal)')

// The IO seam: the switch, the one beta end, the billed predicate, outside the grace row.
const prov = read('lib/spaces/provision.ts')
if (!/newSpaceNeedsCrew\(\{ flagOn: crewSpaceToolsOn\(\), now: new Date\(\), betaEndsAt: BETA_CREW_PAYS_UNTIL \}\)/.test(prov))
  bad.push('createSpace does not ask newSpaceNeedsCrew with CREW_SPACE_TOOLS and BETA_CREW_PAYS_UNTIL')
if (!/import \{ BETA_CREW_PAYS_UNTIL, profilePaysForCrew \} from '@\/lib\/pricing\/paying-accounts'/.test(prov))
  bad.push('createSpace does not read the beta end and the billed-Crew predicate from lib/pricing/paying-accounts.ts')
if (/caller\?\.realMembershipTier/.test(prov.slice(0, prov.indexOf('// Type: only a provisionable type'))))
  bad.push('the create gate still reads the comp-filled realMembershipTier')
if (!/if \(capLive \|\| requireCrewForNew\)/.test(prov)) bad.push('the Crew rule still waits on featureGatesLive()')
if (!/href: blocked\.href/.test(prov)) bad.push('createSpace does not hand the refusal its link')
if (!/plan: input\.plan,/.test(prov)) bad.push('createSpace does not pass the plan hint to the refusal')

// /launch makes a Space through createSpace too: the refusal keeps its door to the step, never a bare "try again".
const sio = read('lib/launch/spotlight-io.ts')
if (!/if \(res && 'href' in res\) return \{ error: res\.error, href: res\.href \}/.test(sio)) bad.push('makeSpace drops the door a refused create names')
if (!/if \('href' in made\) return made/.test(sio)) bad.push('publishSpotlightStep does not stop at the Crew refusal with its door')
const acts = read('lib/launch/actions.ts')
if (!/if \('href' in made\) redirect\(spotlightStepUrl\('crew'\)\)/.test(acts)) bad.push('the Spotlight step turns the Crew refusal into "try again"')
if (!/if \('href' in done\) redirect\(reviewUrl\(REVIEW_CREW_CODE\)\)/.test(acts)) bad.push('the Review step turns the Crew refusal into "try again"')
const note = read('components/launch/space-needs-crew-note.tsx')
if (!/newSpaceNeedsCrewLine\(\)/.test(note) || !/href=\{SPACE_NEEDS_CREW_HREF\}/.test(note)) bad.push('the /launch Crew note does not show the Crew line and link /upgrade')
if (!/errorCode === 'crew' \? <SpaceNeedsCrewNote \/>/.test(read('components/launch/launch-flow.tsx'))) bad.push('the Spotlight step does not show the Crew note')
if (!/errorCode === REVIEW_CREW_CODE \? <SpaceNeedsCrewNote \/>/.test(read('components/launch/review-publish.tsx'))) bad.push('the Review step does not show the Crew note')
if (!/makeSpace keeps the door a refused create names/.test(read('lib/launch/spotlight-crew-refusal.test.ts'))) bad.push('lib/launch has no unit test for a refused makeSpace')
if (/T23:59:59/.test(limits + prov)) bad.push('a second beta end instant was typed (BETA_CREW_PAYS_UNTIL is the one source)')

// Claimed and seeded Spaces never meet the rule.
if (/newSpaceNeedsCrew|spaceCreationBlock/.test(read('lib/spaces/claim.ts') + read('lib/spaces/provision-core.ts')))
  bad.push('the claim or seeded birth path picked up the new-Space Crew rule')

// The wizard shows the link.
const wiz = read('app/(main)/spaces/new/create-space-wizard.tsx')
if (!/setErrorHref\('href' in result \? result\.href : null\)/.test(wiz) || !/<Link href=\{errorHref\}/.test(wiz))
  bad.push('the create wizard does not link the door a refusal names')

// The switch's gate names the rule.
if (!/A new Space needs Crew after the beta/.test(read('docs/RUNBOOKS.md'))) bad.push('docs/RUNBOOKS.md does not describe the new-Space rule')

// The tests.
const t1 = read('lib/pricing/space-limits.test.ts')
const t2 = read('lib/spaces/provision.test.ts')
if (!/describe\('newSpaceNeedsCrew'/.test(t1)) bad.push('lib/pricing/space-limits.test.ts does not test newSpaceNeedsCrew')
for (const want of ['before the beta ends', 'without billed Crew is refused', 'who pays for Crew creates', 'owner of a paid Space', 'switch off'])
  if (!t2.includes(want)) bad.push(`lib/spaces/provision.test.ts has no case for "${want}"`)

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2902: after the beta, a new self-serve Space needs billed Crew behind CREW_SPACE_TOOLS; existing, claimed and seeded Spaces stay free')
