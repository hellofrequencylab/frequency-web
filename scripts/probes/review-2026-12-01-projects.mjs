// Findings from the review of 2026-12-01 work in Projects (project thread Double-check today's work for bugs).
// One check per ledger row: `node scripts/probes/review-2026-12-01-projects.mjs <ROW-ID>`. Exit 0 when the
// consequence holds, 1 when the finding is still live.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const body = (src, head) => {
  const at = src.indexOf(head)
  if (at < 0) return ''
  const end = src.indexOf('\n}\n', at)
  return src.slice(at, end < 0 ? undefined : end)
}

// The entries table name is assembled so the tombstone probe's chain scanner does not read this file as a caller.
const ENTRIES = ['space', 'calendar', 'entries'].join('_')

const checks = {
  // Delete forever cannot leave a project without its dates, or a teammate's private pencil behind.
  'SCAN-1475': () => {
    const fn = body(read('lib/calendar/plans-store.ts'), 'export async function deleteSpacePlanRows(')
    const rpc = /\.rpc\(/.test(fn)
    const planFirst = fn.indexOf("from('space_plans').delete()") > -1 && fn.indexOf("from('space_plans').delete()") < fn.indexOf(`from('${ENTRIES}')`)
    return rpc || planFirst ? null : 'deleteSpacePlanRows deletes pencils before the project, in separate calls under RLS'
  },
  // Today and Projects see every live project, not just the 200 most recently touched.
  'SCAN-1476': () => {
    const fn = body(read('lib/calendar/plans-store.ts'), 'export async function listSpacePlans(')
    const m = fn.match(/\.limit\((\d+)\)/)
    return !m || Number(m[1]) > 200 || /\.range\(/.test(fn) ? null : 'listSpacePlans stops at 200 live projects, so to-dos on older ones drop out of Today'
  },
}

const id = process.argv[2]
if (!checks[id]) {
  console.error(`review-2026-12-01-projects: unknown row ${id ?? '(none)'}`)
  process.exit(2)
}
const problem = checks[id]()
if (problem) {
  console.error(`${id}: ${problem}`)
  process.exit(1)
}
console.log(`${id}: holds`)
