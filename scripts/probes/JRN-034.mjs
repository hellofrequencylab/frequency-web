// JRN-034 (owner 2026-12-01): Journeys are open to remix like open source. Core Courses never, paid
// Space Journeys closed unless their owner opens them, free Journeys open, a remix credits its
// original, and the library ranks the creators people build on. Fails when any of those is undone.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-034: ${m}`); process.exit(1) }

const policy = read('lib/journeys/remix-policy.ts')
if (!/if \(input\.house\) return 'off'/.test(policy)) fail('a Core Course can be remixed (remix-policy has no house rule).')
if (!/input\.paid \? 'off' : 'full'/.test(policy)) fail("paid Space Journeys are not closed to remix by default, or free ones are not open.")

const plans = read('lib/journey-plans.ts')
const i = plans.indexOf('export async function forkPlan(')
const body = plans.slice(i, plans.indexOf('\nexport ', i + 10))
if (i < 0 || !/getPlanRemixMode\(/.test(body) || !/mode === 'off'\) return null/.test(body)) fail('forkPlan does not refuse a Journey that is closed to remix.')

const page = read('app/(main)/journeys/[slug]/page.tsx')
if (!/forkAction=\{remixMode !== 'off'/.test(page)) fail('the Journey page shows Remix on a Journey that is closed to remix.')
if (!/Remixed from/.test(page)) fail('a remix does not credit the Journey it came from.')

const rank = read('lib/journeys/creator-rank.ts')
if (!/remix: 5, finish: 3, adopt: 1/.test(rank)) fail('the library ranking does not weigh remixes above finishes above adopts.')
if (!/getLibraryRanking\(/.test(read('app/(main)/journeys/page.tsx'))) fail('/journeys does not rank the library or show Top creators.')
