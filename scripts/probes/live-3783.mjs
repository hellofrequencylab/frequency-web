// LIVE-3783: a teammate can make their own practice sandbox with one tap on onboarding task A7, it is seeded with
// made-up people and things only, a reset puts the samples back, and a finished teammate's sandbox is archived 90
// days later. Consequence measured, from the tree:
//   1. the maker: makeMySandbox and resetMySandbox exist as server actions, make a private, off-network Space with
//      is_sandbox set, refuse anyone off the team, and never take over a Space that is not the caller's sandbox;
//   2. the seed: ten example.test people, a sample event and a weekly series, a Circle, a Journey, a reported
//      post, a support ticket, a conversation and a Deal, with every id remembered so a reset removes only those;
//   3. the import samples: a clean and a messy CSV of example.test people a teammate can download;
//   4. the button: task A7's panel renders the sandbox panel that calls the two actions;
//   5. the archive: a daily cron archives a finished teammate's sandbox after SANDBOX_ARCHIVE_DAYS.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const has = (p, re, why) => { if (!re.test(read(p))) fail.push(`${p}: ${why}`) }

// 1. The maker.
const maker = read('lib/spaces/sandbox-maker.ts')
if (!/^'use server'/.test(maker)) fail.push('the maker is not a server action module')
for (const fn of ['makeMySandbox', 'resetMySandbox']) {
  if (!new RegExp(`export async function ${fn}\\(\\): Promise<SandboxResult>`).test(maker)) fail.push(`maker lacks ${fn}`)
}
if (!/\[SANDBOX_COLUMN\]: true/.test(maker)) fail.push('the made Space is not marked as a sandbox')
if (!/visibility: 'private'/.test(maker) || !/network_connected: false/.test(maker)) fail.push('the made Space is not private and off the network')
if (!/tag_key', 'team'/.test(maker)) fail.push('the maker does not check the team tag')
if (!/owner_profile_id !== ownerId \|\| data\[SANDBOX_COLUMN\] !== true\) return 'taken'/.test(maker)) fail.push('the maker could take over a Space that is not the caller\'s sandbox')

// 2. The seed.
const fakes = read('lib/spaces/sandbox-fakes.ts')
const emails = fakes.match(/[a-z.]+@example\.test/g) ?? []
if (new Set(emails).size !== 10) fail.push(`expected 10 example.test people in the fakes, found ${new Set(emails).size}`)
if (/@(?!example\.test)[a-z0-9-]+\.[a-z]+/i.test(fakes.replace(/\/\/.*$/gm, ''))) fail.push('the fakes hold an address that is not example.test')
const seed = read('lib/spaces/sandbox-seed.ts')
for (const table of ['contacts', 'events', 'journey_plans', 'posts', 'reports', 'support_tickets', 'comms_messages', 'crm_deals']) {
  if (!seed.includes(`'${table}'`)) fail.push(`the seed never writes ${table}`)
}
if (!/createBlankCircleDraft\(/.test(seed)) fail.push('the seed makes no Circle')
if (!/sandboxSeed/.test(seed) || !/export async function clearSandboxSeed\(/.test(seed)) fail.push('seeded ids are not remembered for a reset')

// 3. The import samples.
for (const f of ['public/team-onboarding/sample-contacts-clean.csv', 'public/team-onboarding/sample-contacts-messy.csv']) {
  const csv = read(f)
  const all = csv.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]+/g) ?? []
  if (all.length < 5) fail.push(`${f}: too few sample people`)
  for (const e of all) if (!/@example\.test$/i.test(e)) fail.push(`${f}: ${e} is not on example.test`)
}

// 4. The button on task A7.
// Since 2026-12-17 (LIVE-4373, ADR-2028) A7 is a section of study block 1.3, so the panel keys on the section.
has('components/team/onboarding/task-panel.tsx', /section\.key === 'A7' && <SandboxPanel/, 'task A7 does not show the sandbox panel')
has('components/team/onboarding/sandbox-panel.tsx', /makeMySandbox\(\)[\s\S]*resetMySandbox\(\)|resetMySandbox\(\)[\s\S]*makeMySandbox\(\)/, 'the panel does not call both actions')

// 5. The 90-day archive on a daily cron.
has('lib/spaces/sandbox-seed.ts', /SANDBOX_ARCHIVE_DAYS \* DAY_MS[\s\S]{0,600}status: 'archived'/, 'no 90-day archive')
has('app/api/cron/onboarding-throughput/route.ts', /await archiveFinishedSandboxes\(now, SANDBOX_ARCHIVE_BATCH\)/, 'the daily cron does not run the archive')

if (fail.length) {
  console.error(`LIVE-3783 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3783 ok: make/reset sandbox on task A7, fake-only seed, import samples, 90-day archive on the daily cron')
