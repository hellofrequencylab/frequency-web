// LIVE-4650: ticking a to-do done on the To-dos screen, a project page or the plan panel wrote status 'done' but
// no completed_at, so every reader that counts `completed_at !== null` as done (project-deals.ts, the deal
// panel's done list, pipeline sorting) still showed it open. Found on the signed-in sandbox journey of 2026-12-22
// (SCAN-1032): a to-do ticked on /spaces/sandbox-danieltyack/settings/todos read status done, completed_at null.
// The one status patch every scoped writer uses (taskStatusPatch in lib/crm/tasks.ts) now stamps completed_at
// on done and clears it on any other status. This probe runs that patch through the repo's TS loader.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/LIVE-4650.mjs
const bad = []
let patchFn
try {
  ;({ taskStatusPatch: patchFn } = await import('../../lib/crm/tasks.ts'))
} catch (e) {
  bad.push(`lib/crm/tasks.ts did not load (${String(e).slice(0, 120)}): re-point this probe`)
}
if (patchFn) {
  const now = Date.parse('2026-12-22T22:00:00.000Z')
  const done = patchFn('done', { now })
  if (!done || done.completed_at !== '2026-12-22T22:00:00.000Z') bad.push(`a to-do ticked done carries no completion stamp (patch: ${JSON.stringify(done)})`)
  const open = patchFn('open', { now })
  if (!open || !('completed_at' in open) || open.completed_at !== null) bad.push(`a to-do moved back to open keeps its old completion stamp (patch: ${JSON.stringify(open)})`)
}
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4650: a to-do ticked done carries completed_at, and moving it back clears it')
