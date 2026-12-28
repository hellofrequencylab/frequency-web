// SEC-076: db-tests-fallback.yml decides whether to post a green db-tests with the BASE commit's
// scripts/db-paths.mjs, run without the statuses token in its environment. Fails when the job runs
// the pull request's copy of the script or hands it GH_TOKEN.
import { readFileSync } from 'node:fs'

const wf = readFileSync('.github/workflows/db-tests-fallback.yml', 'utf8')
const fails = []
const checkout = wf.match(/- name: Check out the decision script from the base commit\n([\s\S]*?)\n\n/)
if (!checkout) fails.push('no base-commit checkout step for the decision script')
else {
  const body = checkout[1]
  if (!/ref: \$\{\{ steps\.pr\.outputs\.base_sha \}\}/.test(body)) fails.push('decision checkout is not pinned to the base sha')
  if (!/path: \.trusted-base/.test(body)) fails.push('decision checkout is not in .trusted-base')
  if (!/persist-credentials: false/.test(body)) fails.push('decision checkout persists credentials')
}
const runs = wf.split('\n').filter((l) => /node scripts\/db-paths\.mjs/.test(l) && !l.trim().startsWith('#'))
if (runs.length === 0) fails.push('db-paths.mjs is never run')
for (const l of runs) {
  if (!/cd \.trusted-base/.test(l)) fails.push(`runs the pull request's db-paths.mjs: ${l.trim()}`)
  if (!/env -u GH_TOKEN/.test(l)) fails.push(`runs db-paths.mjs with GH_TOKEN in its environment: ${l.trim()}`)
}
if (fails.length) { for (const f of fails) console.error(`SEC-076: ${f}`); process.exit(1) }
console.log('SEC-076: the fallback decides with the base commit script, without the token')
