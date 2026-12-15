// JRN-047 (owner 2026-12-15: "Practices can be skipped and not logged."): in Focus, a step's practice can
// be skipped in one tap. The practice card's skip marks the step done without logging (no second ask),
// the server never makes a step wait on a practice log, and the done bar still offers to log it after.
// Fails when skipping goes back to a two-tap detour or the check-off starts demanding a log.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-047: ${m}`); process.exit(1) }

const card = read('components/journey/v3/focus/step-practice.tsx')
if (!/Skip the practice for now/.test(card)) fail('the practice card has no skip.')
const focus = read('components/journey/v3/focus/focus-player.tsx')
if (!/onSkip=\{isDone \|\| pending \? undefined : complete\}/.test(focus)) fail('skipping a practice does not mark the step done in one tap.')
if (!/practiceId && !practiceLogged \?/.test(focus)) fail('the done bar no longer offers to log a skipped practice.')
const action = read('app/(main)/journeys/[slug]/learn/actions.ts')
if (/practice/i.test(action)) fail('the check-off action now looks at practice logs; a step must never wait on one.')
console.log('JRN-047: ok')
