import { expect, it } from 'vitest'
import { evaluateReadiness } from './migration-pr-readiness.mjs'

function example() {
  const repository = 'hellofrequencylab/frequency-web'
  const baseRows = Array.from({ length: 991 }, (_, i) => ({ version: String(20240101000000 + i), name: 'old_' + i, sha256: 'f'.repeat(64), mode: '100644' }))
  const added = [
    { version: '20270350399000', name: 'collective_room_calendar_entry', sha256: '5b544f2f7513ceca6f92a02198ea31eef400f226e6958a5adfceccd2d3b8e358', mode: '100644' },
    { version: '20270350400000', name: 'collective_room_reservations', sha256: '487d10db0bcfbffbdb1398d67dd64919d29c053ff2bdd975b2cc3f4da88966a0', mode: '100644' },
  ]
  const headRows = [...structuredClone(baseRows), ...added]
  const liveRows = headRows.map(({ version, name }) => ({ version, name }))
  const registrations = added.map(row => ({ file: 'supabase/migrations/' + row.version + '_' + row.name + '.sql', sha256: row.sha256 }))
  const reviewedChanges = registrations.map(pin => ({ ...pin, status: 'added', baseMode: '000000', headMode: '100644' }))
  const steps = ['Start local Supabase (applies all migrations)', 'Run pgTAP RLS/RPC tests', 'Refuse an unstated permanent skip in the TAP output', 'Real local service, anon and authenticated room API acceptance', 'Always destroy dispatched staging containers and volumes'].map(name => ({ name, conclusion: 'success' }))
  const staging = { id: 10, repository, app: 'github-actions', event: 'workflow_dispatch', headSha: 'head', workflowPath: '.github/workflows/db-tests.yml', status: 'completed', conclusion: 'success', steps }
  const facts = { event: 'pull_request', pullRequest: 6605, repository, sameRepository: true, baseBranch: 'main', baseSha: 'base', currentBase: 'base', mainQuietSinceBase: true, headSha: 'head', currentHead: 'head', baseRows, headRows, liveRows, migrationChanges: structuredClone(reviewedChanges), reviewedChanges, staging }
  const policy = { trustedMainSnapshot: true, baseSha: 'base', registrations, reviewedChanges: structuredClone(reviewedChanges), recovery: 'applied-rooms-6605' }
  return { facts, policy }
}

it('reports only the two pre-applied rooms versions and never requests an apply', () => {
  const { facts, policy } = example()
  expect(evaluateReadiness(facts, policy)).toEqual({ ok: true, status: 'registered_already_applied', reconciled: ['20270350399000', '20270350400000'], mainRemainsStrict: true })
})

const invalid: Record<string, (data: ReturnType<typeof example>) => void> = {
  'another PR': x => { x.facts.pullRequest++ },
  'unregistered recovery': x => { x.policy.recovery = '' },
  'untrusted policy': x => { x.policy.trustedMainSnapshot = false },
  'earlier base': x => { x.facts.currentBase = 'later' },
  'partial application': x => { x.facts.liveRows.pop() },
  'missing both rooms': x => { x.facts.liveRows.splice(-2) },
  'extra version': x => { x.facts.liveRows.push({ version: '20270350600000', name: 'other' }) },
  'changed name': x => { x.facts.liveRows[992].name = 'different' },
  'changed history': x => { x.facts.headRows[33].sha256 = 'b'.repeat(64) },
  'changed source': x => { x.facts.reviewedChanges[0].sha256 = 'b'.repeat(64) },
  'unreviewed file mode': x => { x.facts.headRows[991].mode = '100755' },
  'changed room SQL even if registered again': x => {
    for (const item of [x.facts.headRows[991], x.policy.registrations[0], x.facts.migrationChanges[0], x.facts.reviewedChanges[0], x.policy.reviewedChanges[0]]) item.sha256 = 'a'.repeat(64)
  },
  'earlier staging': x => { x.facts.staging.headSha = 'old' },
  'failed staging step': x => { x.facts.staging.steps[3].conclusion = 'failure' },
}
for (const [name, mutate] of Object.entries(invalid)) it('refuses ' + name, () => {
  const data = example()
  mutate(data)
  expect(evaluateReadiness(data.facts, data.policy).ok).toBe(false)
})
