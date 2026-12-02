// SCAN-1501: the sweep's header drift check tells "no stored header" (deliberate since LIVE-2230,
// the code default is served) from "the read failed". Drives the real script end to end on the
// two payloads: the first must exit 0 and say so, the second must exit non-zero.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'menu-drift-'))
const run = (payload) => {
  const f = join(dir, `${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(f, JSON.stringify(payload))
  try {
    return { code: 0, out: execFileSync('node', ['scripts/maintenance/menu-drift.mjs', f], { encoding: 'utf8', stdio: 'pipe' }) }
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }
  }
}
const bad = []
const noRow = run([{ menu: { stored: false, items: [], syncedDefaultKeys: [] } }])
if (noRow.code !== 0 || !/no stored row/.test(noRow.out)) bad.push(`no-row payload: exit ${noRow.code}: ${noRow.out.trim()}`)
const broken = run({ message: 'JWT expired' })
if (broken.code === 0 || !/JWT expired/.test(broken.out)) bad.push(`API-error payload did not fail loudly: exit ${broken.code}`)
const empty = run([])
if (empty.code === 0) bad.push('an empty answer passed')
if (bad.length) { console.error('FAIL', bad); process.exit(1) }
console.log('ok: no stored header reads as the code default; a failed read still fails')
