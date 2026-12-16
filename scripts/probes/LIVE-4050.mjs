// LIVE-4050 probe: team onboarding never quizzes. No task is checked off by a quiz, the sync script only ever
// creates plain lessons (never a check block with questions), and no step tells a teammate to pass a quiz.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4050: ${m}`); process.exit(1) }
const tasks = readFileSync('lib/team/onboarding/tasks.ts', 'utf8')
const quizTasks = tasks.match(/'quiz'/g)?.length ?? 0
if (quizTasks) fail(`${quizTasks} onboarding task(s) are still checked off by a quiz`)
const contract = readFileSync('lib/team/onboarding/contract.ts', 'utf8')
if (/type CheckKind = [^\n]*'quiz'/.test(contract)) fail('a task can still be a quiz')
const sync = readFileSync('scripts/sync-team-onboarding.mts', 'utf8')
if (/'check' : 'lesson'/.test(sync) || /\$\{q\(task\.check/.test(sync)) fail('the sync script can still create a quiz block')
for (const f of ['components/team/onboarding/task-panel.tsx', 'components/journey/v3/focus/task-beats.tsx']) {
  if (/short quiz/i.test(readFileSync(f, 'utf8'))) fail(`${f} still tells a teammate to pass a quiz`)
}
const read = readFileSync('lib/team/onboarding/lesson-task.ts', 'utf8')
if (!/r\.check === 'quiz' \? 'self'/.test(read)) fail('a lesson still marked quiz in the database would not read as a tick')
console.log('LIVE-4050: team onboarding has no quiz steps')
