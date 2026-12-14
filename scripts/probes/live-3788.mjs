// LIVE-3788: a teammate has a Your onboarding page, sign-in lands on it while a core track is open, and the
// Janitor can see who is stuck. Consequence measured, from the tree:
//   1. /team/onboarding exists as a member route and reads the caller's own progress;
//   2. both sign-in doors (the callback and the password/code finish) ask the one landing rule, an asked-for
//      destination and a claim still win, and the older recoveries are intact;
//   3. the landing read cannot fail a sign-in and cannot fail silently (it logs an error);
//   4. progress is the Journey engine's own (no second record of "done"), and the loader throws on a failed read;
//   5. the two cards exist, stay server-rendered and are not in the member layout; nothing in the feature sends email.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))

const page = read('app/(main)/team/onboarding/page.tsx')
if (!/requireProfileId\(\)/.test(page) || !/getMyOnboarding\(profileId\)/.test(page)) fail.push('the page does not read the signed-in caller’s own onboarding')
if (!/isJanitor\s*\n?\s*\?\s*loadTeamOnboarding\(\)/.test(page)) fail.push('the team-wide read is not held behind the Janitor check')
if (/makeMySandbox/.test(page)) fail.push('the page imports the sandbox maker, which is another row’s')
if (!read('lib/security/member-routes.generated.ts').includes('/team/onboarding')) fail.push('/team/onboarding is not in the member route list (pnpm gen:member-routes)')

const core = read('lib/team/onboarding/progress-core.ts')
if (!/export function signInLanding/.test(core) || !/f\.hasExplicitNext \|\| f\.claimLanding\) return null/.test(core)) fail.push('no pure landing rule where an asked-for destination wins')
if (!/f\.stage === 'core' \? ONBOARDING_HOME : null/.test(core)) fail.push('the landing rule does not land on onboarding only while the core is open')
if (!/buildJourneyTree\(/.test(core)) fail.push('progress is not derived from the Journey engine’s tree')
if (!/export function stuckPeople/.test(core) || !/STUCK_DAYS/.test(core)) fail.push('no stuck list at STUCK_DAYS')

const loader = read('lib/team/onboarding/progress.ts')
for (const t of ['journey_plans', 'journey_plan_items', 'journey_enrollments', 'journey_lesson_progress']) if (!loader.includes(`from('${t}')`)) fail.push(`the loader does not read ${t}`)
if (!/throw new Error\(`team onboarding/.test(loader)) fail.push('a failed read is not thrown')
if (!/log\.error\('team_onboarding\.sign_in_landing_failed'/.test(loader)) fail.push('a failed landing read is swallowed without an error log')
if (/\.(insert|update|upsert|delete)\(/.test(loader)) fail.push('the progress loader writes')

for (const p of ['app/auth/callback/route.ts', 'lib/auth/finish-sign-in.ts']) {
  const src = read(p)
  if (!/onboardingSignInLanding\(signedInProfileId, \{ hasExplicitNext, claimLanding: !!\(seatLanding \?\? orderLanding\) \}\)/.test(src)) fail.push(`${p} does not ask the onboarding landing rule`)
  if (!src.includes('teamLanding ?? (!hasExplicitNext && recovered ? recovered : next)')) fail.push(`${p} lost the asked-for destination or the recoveries`)
}

const card = read('components/team/onboarding-card.tsx')
const stuck = read('components/team/onboarding-stuck-card.tsx')
if (!/export function OnboardingCard/.test(card) || !/export function OnboardingStuckCard/.test(stuck)) fail.push('a card is missing')
if (!stuck.includes('/admin/team/onboarding')) fail.push('stuck rows do not link to the Janitor page')
if (/^['"]use client['"]/m.test(card + stuck)) fail.push('a card became a client component')
if (/onboarding-(stuck-)?card/.test(read('app/(main)/layout.tsx'))) fail.push('a card is reachable from the member layout, so it would load on every page')
for (const [name, src] of [['page', page], ['loader', loader], ['core', core], ['card', card], ['stuck card', stuck]]) {
  if (/resend|sendEmail|send-email|lib\/email|enqueueEmail|notify\(/i.test(src)) fail.push(`the ${name} can send or notify`)
}

if (fail.length) {
  console.error(`LIVE-3788: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Your onboarding page, sign-in landing, progress loader and cards are in place')
