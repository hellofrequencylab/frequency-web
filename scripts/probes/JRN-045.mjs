// JRN-045 (owner 2026-12-15, Journey rebuild lane A3): finishing a week or a Journey in Focus opens a
// milestone IN the Focus view (rings per week, what comes next, the way on), a finished Journey shows
// what it took and the certificate when the host turned it on, and Focus says how many steps are done.
// Fails when the old trophy pop-up comes back, the certificate goes, or the steps-done line goes.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-045: ${m}`); process.exit(1) }

const mile = read('components/journey/v3/focus/milestone.tsx')
if (!mile) fail('there is no Focus milestone view.')
if (!/className="jy-rings"/.test(mile)) fail('the milestone has no ring per week.')
if (!/You made it/.test(mile) || !/, <span className="serif">done\.<\/span>/.test(mile)) fail('the milestone does not say the week or Journey is done.')
if (!/Certificate · Certified/.test(mile) || !/milestone\.certificate/.test(mile)) fail('a finished Journey shows no certificate.')
if (!/jy-nextup/.test(mile)) fail('a finished week does not say what comes next.')
if (/locked|Locked|%/.test(mile.replace(/^\s*\/\/.*$/gm, ''))) fail('member copy talks in locks or percents.')

const focus = read('components/journey/v3/focus/focus-player.tsx')
if (/TrophyCelebration/.test(focus)) fail('Focus still opens the old trophy pop-up.')
if (!/<MilestoneView/.test(focus)) fail('Focus does not open the milestone view.')
if (!/<StepsDone done=\{stepsDoneCount\} total=\{requiredAll\.length\} \/>/.test(focus)) fail('Focus has no steps-done line.')

const page = read('app/(main)/journeys/[slug]/play/page.tsx')
if (!/memberName=/.test(page)) fail('the certificate is not given the member name.')

const css = read('app/themes/frequency/members-journey.css')
if (!/\.jy-rings i\.new/.test(css) || !/\.jy-cert /.test(css)) fail('the milestone has no styles.')
console.log('JRN-045: ok')
