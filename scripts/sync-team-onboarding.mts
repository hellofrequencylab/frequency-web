// Sync the TEAM ONBOARDING tracks: the 12 private Journeys on the hq Space and one lesson per task, from the
// task list in lib/team/onboarding/tasks.ts (plan: "Task facts live in code, words live in the Journey").
//
//   pnpm onboarding:sync --dry-run                           what it would write, no SQL
//   pnpm onboarding:sync --sql > /tmp/team-onboarding.sql     the one transaction to apply
//
// With neither flag it refuses and writes nothing. It never touches a database itself: --sql PRINTS one
// transaction, and a person applies that to production the way every other seed here is applied.
//
// WHAT THE TRANSACTION DOES, and nothing else:
//   - Creates a track's Journey when no Journey has its slug. An existing one is never edited, so its
//     title, summary and settings stay whatever the Journey editor last saved.
//   - Creates a task's lesson when the track has no lesson carrying that task key, with a starter title and
//     body. Daniel rewrites both in the Journey editor.
//   - For a lesson that already carries the key, writes settings.onboarding and NOTHING else: not the
//     title, not the body, not the order, not any other settings key. An edited lesson is never overwritten.
// Lessons are matched by settings.onboarding.key, never by id, so a lesson rebuilt by hand keeps syncing.
// Every statement is guarded by the track's slug, category and Space together, so a Journey that merely
// shares a slug is never written to. Running the transaction twice changes nothing the second time.
//
// A task removed from the list is NOT deleted here: its lesson holds people's progress, so retiring one is
// a decision made in the Journey editor.

import { pathToFileURL } from 'node:url'
import { TASKS, taskSettings } from '../lib/team/onboarding/tasks.ts'

// Mirrors lib/team/onboarding/contract.ts (TEAM_ONBOARDING_CATEGORY, TEAM_ONBOARDING_SPACE_SLUG, TRACKS).
// Restated because this script runs under node's type stripping, where contract.ts's "@/" imports do not
// resolve. scripts/sync-team-onboarding.test.ts fails if either copy drifts from the contract.
export const CATEGORY = 'Team Onboarding'
export const SPACE_SLUG = 'hq'
/** The house account, the same author every hq Journey is seeded under (scripts/seed-frequency-hosts.mts). */
const AUTHOR_HANDLE = 'frequency'
export const TRACK_TITLES: Record<string, string> = {
  'team-a-welcome': 'Welcome and how we work',
  'team-b-member': 'Frequency as a member',
  'team-c-space': 'Running a Space',
  'team-l1-hosting': 'Hosting and community',
  'team-l2-programs': 'Programs and teaching',
  'team-l3-sales': 'Sales and CRM',
  'team-l4-email': 'Email and automation',
  'team-l5-growth': 'Growth, codes and numbers',
  'team-l6-money': 'Money and commerce',
  'team-l7-support': 'Support and trust',
  'team-l8-platform': 'Platform admin',
  'team-l9-janitor': 'Janitor and governance',
}

/** Minutes a starter lesson is given; the track totals in the plan work out to about ten a task. */
const STARTER_MINUTES = 10

const q = (s: string) => `'${s.replace(/'/g, "''")}'`
const SPACE = `(select id from spaces where slug = ${q(SPACE_SLUG)})`
/** The one Journey a track's statements may write to: its slug, in the category, on the hq Space. */
const planOf = (slug: string) =>
  `(select id from journey_plans where slug = ${q(slug)} and category = ${q(CATEGORY)} and space_id = ${SPACE})`

type Task = (typeof TASKS)[number]

/** The words a lesson is created with. Only ever written on first create. */
function starter(task: Task): { title: string; body: string } {
  return { title: `${task.key} · ${task.title}`, body: task.build }
}

function trackSql(slug: string, tasks: Task[]): string[] {
  const out: string[] = []
  out.push(`-- ${slug}: ${tasks.length} tasks`)
  out.push(
    `insert into journey_plans (id, slug, title, summary, author_id, space_id, visibility, status, category, sequential)\n` +
      `select gen_random_uuid(), ${q(slug)}, ${q(TRACK_TITLES[slug])}, ${q(`Team onboarding: ${TRACK_TITLES[slug].toLowerCase()}.`)}, ` +
      `(select id from profiles where handle = ${q(AUTHOR_HANDLE)}), ${SPACE}, 'private', 'approved', ${q(CATEGORY)}, true\n` +
      `where not exists (select 1 from journey_plans where slug = ${q(slug)});`,
  )
  tasks.forEach((task, i) => {
    const facts = `${q(JSON.stringify(taskSettings(task)))}::jsonb`
    const here = `plan_id = ${planOf(slug)} and settings->'onboarding'->>'key' = ${q(task.key)}`
    const { title, body } = starter(task)
    out.push(
      `update journey_plan_items set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{onboarding}', ${facts})\n` +
        `where ${here} and settings->'onboarding' is distinct from ${facts};`,
    )
    out.push(
      `insert into journey_plan_items (id, plan_id, block_type, parent_id, title, body, sort_order, required, est_minutes, settings)\n` +
        `select gen_random_uuid(), p.id, ${q(task.check === 'quiz' ? 'check' : 'lesson')}, null, ${q(title)}, ${q(body)}, ${i}, true, ${STARTER_MINUTES}, jsonb_build_object('onboarding', ${facts})\n` +
        `from journey_plans p where p.id = ${planOf(slug)}\n` +
        `and not exists (select 1 from journey_plan_items where ${here});`,
    )
  })
  return out
}

/** Tasks grouped by track, in list order. */
export function tasksByTrack(): Map<string, Task[]> {
  const by = new Map<string, Task[]>()
  for (const slug of Object.keys(TRACK_TITLES)) by.set(slug, [])
  for (const task of TASKS) by.get(task.track)?.push(task)
  return by
}

/** The whole sync as one idempotent transaction. */
export function buildSyncSql(): string {
  const lines = [
    `-- GENERATED by \`pnpm onboarding:sync --sql\` from lib/team/onboarding/tasks.ts. Edit the task list, then regenerate.`,
    `-- Creates missing team onboarding Journeys and lessons on the ${SPACE_SLUG} Space; on an existing lesson it writes settings.onboarding only.`,
    `begin;`,
    `do $$ begin`,
    `  if ${SPACE} is null then raise exception 'team onboarding sync: no Space with slug ${SPACE_SLUG}'; end if;`,
    `  if (select id from profiles where handle = ${q(AUTHOR_HANDLE)}) is null then raise exception 'team onboarding sync: no profile with handle ${AUTHOR_HANDLE}'; end if;`,
    `end $$;`,
  ]
  for (const [slug, tasks] of tasksByTrack()) lines.push(...trackSql(slug, tasks))
  lines.push(`commit;`)
  return lines.join('\n') + '\n'
}

/** What a run would write, in words. No SQL, no database. */
export function describeSync(): string {
  const lines = [`Team onboarding sync, dry run. Nothing is written.`, `Space: ${SPACE_SLUG} · category: ${CATEGORY} · author: @${AUTHOR_HANDLE}`, ``]
  for (const [slug, tasks] of tasksByTrack()) {
    const n = (k: string) => tasks.filter((t) => t.check === k).length
    lines.push(`${slug}  "${TRACK_TITLES[slug]}"  ${tasks.length} tasks (auto ${n('auto')}, quiz ${n('quiz')}, self ${n('self')})  ${tasks[0]?.key} to ${tasks.at(-1)?.key}`)
  }
  lines.push(``, `${TASKS.length} tasks across ${tasksByTrack().size} tracks.`)
  lines.push(`Per track: create the Journey if its slug is free. Per task: create the lesson if no lesson carries its key, else write settings.onboarding only.`)
  lines.push(`To get the SQL: pnpm onboarding:sync --sql`)
  return lines.join('\n') + '\n'
}

/** 'sql' | 'dry-run', or null when the caller did not say which (the script then refuses). */
export function modeFrom(argv: string[]): 'sql' | 'dry-run' | null {
  const sql = argv.includes('--sql')
  const dry = argv.includes('--dry-run')
  if (sql === dry) return null
  return sql ? 'sql' : 'dry-run'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = modeFrom(process.argv.slice(2))
  if (!mode) {
    process.stderr.write(
      'Refusing to run without exactly one of --dry-run or --sql.\n' +
        '  pnpm onboarding:sync --dry-run   what it would write, no SQL\n' +
        '  pnpm onboarding:sync --sql       print the transaction to apply\n',
    )
    process.exit(2)
  }
  process.stdout.write(mode === 'sql' ? buildSyncSql() : describeSync())
}
