// LIVE-3781: a Space can be marked as a teammate's sandbox, and reads have one way to leave sandboxes out.
// Consequence measured, from the tree:
//   1. the migration adds spaces.is_sandbox, false by default, additively;
//   2. the typed schema knows the column, so a read or write of it type-checks;
//   3. lib/spaces/sandbox.ts filters a spaces read on that column and a row without it reads as a real Space;
//   4. the team onboarding contract names its tracks with a core, the shape every later part builds on
//      (12 tracks until the owner's 2026-12-17 regroup into 6 categories of study blocks, LIVE-4373, ADR-2028).
import { readFileSync, existsSync, readdirSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const mig = readdirSync('supabase/migrations').find((f) => /_spaces_is_sandbox\.sql$/.test(f))
if (!mig) fail.push('no spaces_is_sandbox migration')
else if (!/add column if not exists is_sandbox boolean not null default false/.test(read(`supabase/migrations/${mig}`))) fail.push('migration does not add is_sandbox as an additive false-by-default boolean')
if ((read('lib/database.types.ts').match(/is_sandbox\??: boolean/g) ?? []).length < 3) fail.push('typed schema lacks spaces.is_sandbox on Row, Insert and Update')
const lib = read('lib/spaces/sandbox.ts')
if (!/query\.eq\(SANDBOX_COLUMN, false\)/.test(lib) || !/SANDBOX_COLUMN = 'is_sandbox'/.test(lib)) fail.push('no shared filter that leaves sandboxes out')
if (!/row\?\.is_sandbox === true/.test(lib)) fail.push('a row without the marker would not read as a real Space')
const contract = read('lib/team/onboarding/contract.ts')
if ((contract.match(/slug: 'team-/g) ?? []).length !== 6 || !/level === 1/.test(contract)) fail.push('onboarding contract does not name 6 tracks with a core')
if (fail.length) {
  console.error(`LIVE-3781: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Spaces carry a sandbox marker and one filter leaves sandboxes out')
