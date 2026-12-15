// LIVE-3843: a teammate's practice sandbox Space never shows on a public page or in a count.
// Consequence measured, from the tree:
//   1. a migration makes a sandbox unable to join the network (the Space wall every public event,
//      organizer and calendar reader already checks) and the public Circle readers + counts skip sandbox Circles;
//   2. the Market and the public Journey library drop sandbox rows, list and detail;
//   3. the operator counts (host health, Vera's Space lookups) leave sandboxes out.
import { readFileSync, existsSync, readdirSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const mig = readdirSync('supabase/migrations').find((f) => /_sandbox_public_reads\.sql$/.test(f))
if (!mig) fail.push('no sandbox_public_reads migration')
else {
  const sql = read(`supabase/migrations/${mig}`)
  if (!/check \(not is_sandbox or visibility <> 'network'\)/.test(sql)) fail.push('a sandbox can still join the network')
  for (const fn of ['public_circles', 'public_circles_page', 'public_circle_by_id', 'public_circle_by_slug', 'public_active_circle_count', 'public_launch_school_count']) {
    const body = sql.split(`function public.${fn}(`)[1]?.split('$function$;')[0] ?? ''
    if (!/s\.is_sandbox/.test(body)) fail.push(`${fn} does not skip sandboxes`)
  }
}
const guard = read('lib/spaces/sandbox-guard.ts')
if (!/export async function dropSandboxRows/.test(guard)) fail.push('no shared row filter for sandbox Spaces')
if (!/dropSandboxRows\(data\.map\(rowToProduct\)/.test(read('lib/commerce/products.ts'))) fail.push('the Market lists sandbox products')
const jp = read('lib/journey-plans.ts')
if (!/dropSandboxRows\(plans, \(plan\) => plan\.space_id\)/.test(jp) || !/isSandboxSpace\(base\.plan\.space_id\)/.test(jp)) fail.push('the public Journey library shows sandbox Journeys')
if (!read('app/sitemap.ts').includes('listPublicJourneys({ failClosed: true }).then(withoutSandboxJourneys)')) fail.push('the sitemap lists sandbox Journeys')
for (const f of ['app/discover/journeys/page.tsx', 'app/discover/journeys/[slug]/page.tsx', 'lib/courses/library.ts']) {
  if (!read(f).includes('listPublicLibraryJourneys()')) fail.push(`${f} reads Journeys without the sandbox filter`)
}
if (!/is_sandbox/.test(read('lib/ops/host-health.ts'))) fail.push('host health counts sandboxes')
if ((read('lib/ai/vera/admin-lookups.ts').match(/eq\('is_sandbox', false\)/g) ?? []).length < 2) fail.push("Vera's Space lookups count sandboxes")
if (fail.length) {
  console.error(`LIVE-3843: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: practice sandboxes stay off public pages and out of counts')
