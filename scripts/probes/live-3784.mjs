// LIVE-3784: team onboarding tracks. The task list (165 tasks across 12 tracks), the sync script that writes
// each task's facts onto its Journey lesson, and the task card in the lesson view. Fails while any of the
// three is missing, while the sync can run without being told how, or while a private onboarding track
// would 404 for the teammate enrolled in it.
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []

const tasks = read('lib/team/onboarding/tasks.ts')
const count = (tasks.match(/^  t\('/gm) ?? []).length
if (count !== 165) bad.push(`lib/team/onboarding/tasks.ts lists ${count} tasks, not 165`)

const SCRIPT = 'scripts/sync-team-onboarding.mts'
if (!existsSync(SCRIPT)) bad.push(`${SCRIPT} is missing`)
else {
  const run = (...args) => spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--experimental-strip-types', SCRIPT, ...args], { encoding: 'utf8' })
  const bare = run()
  if (bare.status === 0 || bare.stdout.trim()) bad.push('the sync script runs without --dry-run or --sql')
  const dry = run('--dry-run')
  if (dry.status !== 0 || !dry.stdout.includes('165 tasks across 12 tracks') || /insert into|update /.test(dry.stdout)) bad.push('the sync dry run does not describe 165 tasks, or prints SQL')
  const sql = run('--sql')
  if (sql.status !== 0 || (sql.stdout.match(/^insert into journey_plan_items /gm) ?? []).length !== 165) bad.push('the sync SQL does not create one lesson per task')
  if (/update journey_plans|on conflict|delete from/i.test(sql.stdout)) bad.push('the sync SQL edits an existing Journey or deletes something')
  if (/set (title|body)\b|, (title|body) =/.test(sql.stdout)) bad.push('the sync SQL overwrites lesson words')
}

const page = read('app/(main)/journeys/[slug]/play/page.tsx')
if (!/<TaskPanel\b/.test(page) || !page.includes('TEAM_ONBOARDING_CATEGORY')) bad.push('the lesson view does not render the task card for onboarding tracks')
const card = read('components/team/onboarding/task-panel.tsx')
for (const word of ['Tour', 'Open my sandbox', 'Play', 'Check']) if (!card.includes(word)) bad.push(`the task card has no "${word}"`)
if (/^'use client'/m.test(card)) bad.push('the task card is a client component')

if (!/privateTrackOpenTo\(plan, entry\)/.test(read('lib/journeys/learn-route.ts'))) bad.push('a private onboarding track is still closed to its enrolled teammate')

if (bad.length) {
  console.error('LIVE-3784 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3784 ok: 165 tasks, a sync that only prints SQL when told to, and the task card in the lesson view')
