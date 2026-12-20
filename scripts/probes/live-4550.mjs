#!/usr/bin/env node
// LIVE-4550. Guard the integration points in addition to the behavioral Vitest suites.
import { existsSync, readFileSync } from 'node:fs'
const read = path => existsSync(path) ? readFileSync(path, 'utf8') : ''
const failed = []
function check(label, ok) { if (!ok) failed.push(label) }

const dir = 'app/(main)/spaces/new/'
const setup = read(dir + 'setup-actions.ts')
const wizard = read(dir + 'create-space-wizard.tsx')
const page = read(dir + 'page.tsx')
check('Space setup must load the signed-in profile’s saved choices', page.includes('loadStagedDraft(profileId, SETUP_SCOPE)') && page.includes('key={profileId}'))
check('Save and create must reject signed-out and changed accounts', (setup.match(/!id \|\| id !== expectedId/g) || []).length === 2 && setup.includes('saveStagedDraft(id, SETUP_SCOPE'))
check('Draft clearance must follow successful creation', /await createSpace[\s\S]*if \('error' in result\) return result[\s\S]*await discardStagedDraft\(id, SETUP_SCOPE\)/.test(setup))
check('The mount must offer a choice, restore the picker and persist the step', ['Continue setup', 'Discard and start over', 'useSetupDraft(profileId', 'step: STEPS[index].key', 'answers={picked}', 'resume?.pickerIndex'].every(part => wizard.includes(part)))
const feed = read('app/(main)/feed/page.tsx')
const welcome = read('lib/onboarding/welcome-profile.ts')
check('A generic welcome and ordinary Explore must remain available without memory', /getMemberContext\(profile.id\)\s*if \(!memory\) return null/.test(welcome) && feed.includes('welcomeInterests={personal?.circleInterests}') && !/metaRec\.beta|meta\.beta/.test(feed.slice(0, feed.indexOf('veraWelcome = { slides:')) + welcome))
const intake = read('app/join/(induction)/actions.ts')
check('Returning intake must only add fresh answers to Vera’s memory', /interestList = newInterests\.split/.test(intake) && !/interestList = mergedInterests/.test(intake))
const body = read('components/frequency/members/feed/feed-body.tsx')
check('Vera’s suggestion must follow the first activity', /<PlannerSection[^>]*place="first"[\s\S]*<ExploreSection[^\n]*welcomeInterests=/.test(body) && feed.includes('showVeraWelcome && !firstPick'))
check('The suggested Circle needs a visible reason', read('components/frequency/members/feed/explore.tsx').includes('Vera’s pick · {c.reason}') && read('lib/feed/circles-to-explore.ts').includes('firstCircle(rows, args.welcomeInterests)'))
if (failed.length) {
  console.error('LIVE-4550 failed\n' + failed.join('\n'))
  process.exit(1)
}
console.log('LIVE-4550 passed. Account-bound Space setup and consent-aware welcome are wired.')
