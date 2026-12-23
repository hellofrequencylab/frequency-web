// JRN-036 (owner 2026-12-15, Journey rebuild groundwork): Library, Course and Focus show one count of
// what's left, read from one function, and the rebuilt Journey views keep the rails (Focus is no
// longer a takeover for a viewer on JOURNEY_V3). Fails when the count forks, the Library read goes
// back to one capped cross-plan read, or the switch stops reaching the shell.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-036: ${m}`); process.exit(1) }

const left = read('lib/journeys/whats-left.ts')
if (!/export function whatsLeft\(tree: JourneyTree/.test(left)) fail('lib/journeys/whats-left.ts has no whatsLeft(tree) count.')
if (/percent/.test(left.replace(/\/\/.*$/gm, ''))) fail('the what\'s-left count uses a percentage.')

const progress = read('lib/journeys/progress.ts')
if (!/whatsLeft: whatsLeft\(tree\)/.test(progress)) fail('Library progress does not carry the shared what\'s-left count.')
if (/from\('(?:journey_plan_items|journey_lesson_progress)'\)[^\n]*\.in\('plan_id'/.test(progress) || !/from\('journey_plan_items'\)[^\n]*\.eq\('plan_id', planId\)/.test(progress)) fail('Library reads every plan\'s items in one read, which PostgREST caps at 1000 rows.')

const v3 = read('lib/journeys/v3.ts')
if (!/envFlag\('JOURNEY_V3'\) \|\| isStaff\(webRole\)/.test(v3)) fail('the JOURNEY_V3 switch is not staff-first through envFlag.')
if (!/^JOURNEY_V3=$/m.test(read('.env.example'))) fail('JOURNEY_V3 is not listed blank in .env.example.')

const chrome = read('lib/layout/page-chrome.ts')
if (!/opts\.journeyV3 && journeyViewOf\(pathname\) === 'focus'\) return false/.test(chrome)) fail('Focus is still a takeover on the switch.')
if (!/focus: \{ left: 'micro', right: 'micro', quietCounts: true, forced: true \}/.test(chrome)) fail('Focus rails do not start micro with quiet counts.')

const rails = read('components/frequency/members/shell/rail-layout.tsx')
if (!/journeyRailPlan\(pathname\)/.test(rails) || !/isFullViewportEditor\(pathname, \{ journeyV3 \}\)/.test(rails)) fail('the rail layout ignores the Journey rail plan.')
if (!/journeyV3=\{journeyV3\}/.test(read('components/frequency/members/shell/members-shell.tsx'))) fail('the member shell does not pass the switch to the rails and header.')
