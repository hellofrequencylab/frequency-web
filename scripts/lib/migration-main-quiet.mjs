// A SQL PR's readiness used to require its base to BE the live main tip, at every read, for the whole
// run (db-tests alone takes about 10 minutes, and main lands a PR every few minutes). Owner direction
// 2026-12-02 (loosen CI rules so merges stop sticking): the proof stays valid while main has only
// moved FORWARD from the base and has touched nothing the proof depends on: no migration file, no
// readiness policy or registration, no gate source and no staging workflow. Anything else on main
// cannot change what production gets, so it cannot stale the proof. Fails closed on any doubt.
const sha = /^[a-f0-9]{40}$/

/** Paths whose change on main since the base invalidates a SQL PR's readiness. */
export const READINESS_PATHS = [
  'supabase/migrations/',
  'scripts/migration-readiness-policy.json',
  'scripts/migration-pr-readiness.mjs',
  'scripts/publish-migration-readiness.mjs',
  'scripts/verify-migration-readiness.mjs',
  'scripts/lib/migration-main-quiet.mjs',
  'scripts/lib/staging-job-inventory.mjs',
  '.github/workflows/migration-readiness.yml',
  '.github/workflows/db-tests.yml',
]

const touches = file => READINESS_PATHS.some(p => (p.endsWith('/') ? file.startsWith(p) : file === p))

/** Pure decision over a GitHub compare payload (base...main). */
export function quietFromCompare(compare) {
  if (!compare || !['identical', 'ahead'].includes(compare.status) || compare.behind_by !== 0) return false
  if (compare.status === 'identical') return true
  const files = compare.files
  // The compare API caps files at 300; a capped list could hide a migration, so treat it as moved.
  if (!Array.isArray(files) || files.length >= 300) return false
  return files.every(f => typeof f?.filename === 'string' && !touches(f.filename) && !(typeof f.previous_filename === 'string' && touches(f.previous_filename)))
}

/** True when `main` is `base`, or descends from it with no readiness-relevant change. */
export async function mainQuietSince(api, repository, base, main) {
  if (!sha.test(base ?? '') || !sha.test(main ?? '')) return false
  if (base === main) return true
  try {
    return quietFromCompare(await api(`/repos/${repository}/compare/${base}...${main}`))
  } catch {
    return false
  }
}
