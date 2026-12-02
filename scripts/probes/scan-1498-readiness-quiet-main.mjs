// SCAN-1498: a SQL PR's readiness stays valid while main moves forward with nothing migration-relevant,
// instead of failing every time any PR lands during the ~10 minute run. Anything that could change what
// production gets (a migration file, the policy, a gate source, the staging workflow) still stales it.
import { readFileSync } from 'node:fs'
import { quietFromCompare, READINESS_PATHS } from '../lib/migration-main-quiet.mjs'

const fails = []
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
const file = (filename) => ({ filename })
const ahead = (...files) => ({ status: 'ahead', behind_by: 0, files })
if (!quietFromCompare({ status: 'identical', behind_by: 0, files: [] })) fails.push('an identical main is not current')
if (!quietFromCompare(ahead(file('app/page.tsx'), file('docs/ledger/rows/X.json')))) fails.push('an unrelated landing still stales readiness')
if (quietFromCompare(ahead(file('supabase/migrations/20990101000000_x.sql')))) fails.push('a new migration on main does not stale readiness')
if (quietFromCompare(ahead(file('scripts/migration-readiness-policy.json')))) fails.push('a policy change does not stale readiness')
if (quietFromCompare(ahead(file('.github/workflows/db-tests.yml')))) fails.push('a staging workflow change does not stale readiness')
if (quietFromCompare({ status: 'diverged', behind_by: 1, files: [] })) fails.push('a base that is not an ancestor of main passes')
if (quietFromCompare(ahead(...Array.from({ length: 300 }, (_, i) => file(`a/${i}.ts`))))) fails.push('a capped compare file list passes')
if (quietFromCompare(ahead({ filename: 'x.ts', previous_filename: 'supabase/migrations/1_x.sql' }))) fails.push('a renamed-away migration passes')
for (const p of ['scripts/migration-pr-readiness.mjs', 'scripts/publish-migration-readiness.mjs', 'scripts/verify-migration-readiness.mjs']) {
  if (!READINESS_PATHS.includes(p)) fails.push(`${p} is not a readiness path`)
  if (!/mainQuietSince\(/.test(read(p))) fails.push(`${p} does not use the quiet-main rule`)
}
if (/baseSha === mainSha/.test(read('scripts/migration-pr-readiness.mjs'))) fails.push('the runner still requires the exact main tip')
if (fails.length) { console.error(`SCAN-1498 FAIL:\n- ${fails.join('\n- ')}`); process.exit(1) }
console.log('SCAN-1498 ok: SQL readiness survives unrelated main landings and still stales on migration-relevant ones')
