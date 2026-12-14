// LIVE-3786: the Janitor assigns team onboarding on the site. Consequence measured, from the tree:
//   1. /admin/team/onboarding exists, is admin-gated, lists the roster and saves through a parsed action;
//   2. saving writes the picks and enrolls only through solo journey_enrollments rows on live Team Onboarding
//      Journeys on the Frequency Space (a track with no Journey is skipped);
//   3. nothing in the assignment path can send: no notification insert, no adoptPlan, no email or push import;
//   4. the picks survive a group or position edit and a pending teammate's move onto their tag;
//   5. the leaf sits beside Team in the console catalog and under Team in the rail (owner 2026-12-14, LIVE-3733:
//      Team became its own row after Projects, so Onboarding moved with it).
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const page = read('app/(main)/admin/team/onboarding/page.tsx')
if (!/await requireAdmin\('admin'\)/.test(page)) fail.push('/admin/team/onboarding is not admin-gated')
if (!/loadOnboardingRoster\(/.test(page) || !/name="layer"/.test(page) || !/name="buddy"/.test(page)) fail.push('page lacks the roster, layer ticks or buddy picker')
const actions = read('app/(main)/admin/team/onboarding/actions.ts')
for (const fn of ['saveOnboardingAction', 'enrollAssignedAction']) {
  const body = new RegExp(`export async function ${fn}[\\s\\S]*?\\n}`).exec(actions)?.[0] ?? ''
  if (!/await requireAdmin\('admin'\)/.test(body) || !/parseInput\(/.test(body)) fail.push(`${fn} is not admin-gated or does not parse its input`)
}
const store = read('lib/team/onboarding/assign-store.ts')
if (!/from\('journey_enrollments'\)\.insert\(\{ plan_id: planId, profile_id: profileId \}\)/.test(store)) fail.push('store does not enroll with a solo journey_enrollments row')
if (!/eq\('category', TEAM_ONBOARDING_CATEGORY\)\.eq\('status', 'approved'\)/.test(store) || !/eq\('slug', TEAM_ONBOARDING_SPACE_SLUG\)/.test(store)) fail.push('store does not limit seats to live Team Onboarding Journeys on the Frequency Space')
if (!/if \(p\.assigned && !p\.pending\)/.test(store)) fail.push('catch-up can enroll someone who was never assigned or has no account')
const pure = read('lib/team/onboarding/assign.ts')
for (const [name, src] of [['assign-store.ts', store], ['assign.ts', pure], ['actions.ts', actions]]) {
  const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  if (/from\('notifications'\)|adoptPlan|sendPush|@\/lib\/email|@\/lib\/push|resend|sendEmail/i.test(code)) fail.push(`${name} reaches a send path`)
}
const team = read('lib/team/team.ts')
if ((team.match(/\.\.\.keepOnboarding\(/g) ?? []).length < 2) fail.push('a Team tag rewrite (edit or promotion) drops the onboarding picks')
const studio = read('lib/nav/studio.ts')
if (!/id: 'team-onboarding', href: '\/admin\/team\/onboarding'/.test(studio) || !/\{ leaf: 'team' \}, \{ leaf: 'team-onboarding' \}/.test(studio)) fail.push('Team onboarding leaf not beside Team in the console catalog')
if (!/key: 'team', label: 'Team'[^\n]*key: 'team-onboarding'/.test(read('components/frequency/admin/admin-console.tsx'))) fail.push('Team onboarding is not under Team in the rail')
if (fail.length) {
  console.error(`LIVE-3786: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: the Janitor sets tracks and a buddy per teammate, saving enrolls account holders, and nothing sends')
