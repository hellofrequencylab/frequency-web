// LIVE-4052 probe: a team onboarding track's plain address (/journeys/<slug>) opens the track for a teammate
// instead of "That journey isn't here". The redirect sits before the private-Journey 404.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4052: ${m}`); process.exit(1) }
const page = readFileSync('app/(main)/journeys/[slug]/page.tsx', 'utf8')
const send = page.indexOf("plan.category === TEAM_ONBOARDING_CATEGORY) redirect(`/journeys/${plan.slug}/play`)")
const wall = page.indexOf("if (!isAuthor && plan.visibility === 'private') notFound()")
if (send < 0) fail('a team onboarding track address does not send the teammate to the track')
if (wall < 0 || send > wall) fail('the private-Journey 404 still runs before the team onboarding redirect')
console.log('LIVE-4052: team onboarding track addresses open the track')
