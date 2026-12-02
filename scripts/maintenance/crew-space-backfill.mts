#!/usr/bin/env node
// CREW SPACE TOOLS BACKFILL (LIVE-2830, R8). The one pass docs/RUNBOOKS.md "Crew Space tools" asks for.
//
// WHY. syncCrewSpaceEntitlements runs on every event that can change the answer (a billing event, a
// Space create, claim or transfer). A member who already paid for Crew before CREW_SPACE_TOOLS was
// turned on has had none of those since, so their Spaces would stay locked until something unrelated
// happened. And while the switch is off the sync writes nothing, so an owner who stopped paying in that
// time keeps stale `entitlements.crew` keys. This pass reaches both.
//
// WHO IT VISITS: every profile whose billed column reads `crew` (isBilledCrew then decides, so a comp
// or a canceled Crew is CLEARED, never granted), plus the owner of every Space that still carries a
// `crew` namespace. For each it calls the real syncCrewSpaceEntitlements, the only writer of that
// namespace, which is idempotent and compare-and-swap.
//
// DRY RUN BY DEFAULT: prints who would be granted or cleared and how many Spaces would change, and
// writes nothing. Pass --apply to write; --apply refuses unless CREW_SPACE_TOOLS is on, since the sync
// is a no-op while it is off.
//
// RUN (service-role env, from the repo root):
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... CREW_SPACE_TOOLS=1 \
//     node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types \
//     --import ./scripts/probe-ts.mjs scripts/maintenance/crew-space-backfill.mts [--apply]

import { createAdminClient } from '../../lib/supabase/admin.ts'
import { BILLED_CREW_COLUMNS, crewSpaceToolsOn, isBilledCrew, type BilledCrewRow } from '../../lib/pricing/billed-crew.ts'
import { CREW_SPACE_ENTITLEMENT_KEYS } from '../../lib/pricing/plans.ts'
import { nextEntitlementsWithCrew, syncCrewSpaceEntitlements } from '../../lib/pricing/crew-space-sync.ts'

const PAGE = 500

interface Page {
  data: unknown
  error: { message: string } | null
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')
  if (apply && !crewSpaceToolsOn()) {
    console.error('--apply needs CREW_SPACE_TOOLS on: the sync writes nothing while it is off.')
    process.exit(1)
  }
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (c: string, v: string) => { range: (a: number, b: number) => PromiseLike<Page> }
        not: (c: string, op: string, v: null) => { range: (a: number, b: number) => PromiseLike<Page> }
        in: (c: string, v: string[]) => PromiseLike<Page>
      }
    }
  }

  // 1. Every billed-crew-column profile, paged.
  const profileIds = new Set<string>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('profiles').select('id').eq('membership_tier', 'crew').range(from, from + PAGE - 1)
    if (error) throw new Error(`profiles read failed: ${error.message}`)
    const rows = (data as { id: string }[]) ?? []
    for (const r of rows) profileIds.add(r.id)
    if (rows.length < PAGE) break
  }
  // 2. Every owner of a Space that still carries a crew namespace (so stale keys are cleared).
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('spaces')
      .select('owner_profile_id')
      .not('entitlements->crew', 'is', null)
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`spaces read failed: ${error.message}`)
    const rows = (data as { owner_profile_id: string | null }[]) ?? []
    for (const r of rows) if (r.owner_profile_id) profileIds.add(r.owner_profile_id)
    if (rows.length < PAGE) break
  }

  let grant = 0
  let clear = 0
  let spacesChanged = 0
  let failures = 0
  const ids = [...profileIds]
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    const { data: spaces, error: spacesError } = await db.from('spaces').select('id, owner_profile_id, entitlements').in('owner_profile_id', batch)
    if (spacesError) throw new Error(`spaces read failed: ${spacesError.message}`)
    const { data: profiles, error } = await db.from('profiles').select(BILLED_CREW_COLUMNS).in('id', batch)
    if (error) throw new Error(`profiles read failed: ${error.message}`)
    for (const profile of (profiles as (BilledCrewRow & { id: string })[]) ?? []) {
      const billed = isBilledCrew(profile)
      const keys = billed ? CREW_SPACE_ENTITLEMENT_KEYS : []
      const owned = ((spaces as { owner_profile_id: string; entitlements: unknown }[]) ?? []).filter(
        (s) => s.owner_profile_id === profile.id,
      )
      const changing = owned.filter((s) => nextEntitlementsWithCrew(s.entitlements, keys) !== null).length
      if (changing === 0) continue
      if (billed) grant += 1
      else clear += 1
      spacesChanged += changing
      console.log(`${billed ? 'grant' : 'clear'} ${profile.id}: ${changing} Space(s)`)
      if (apply) {
        const result = await syncCrewSpaceEntitlements(profile.id)
        if (!result.ok) {
          failures += 1
          console.error(`  sync failed for ${profile.id} (${result.reason ?? 'unknown'})`)
        }
      }
    }
  }

  console.log(
    `${apply ? 'Applied' : 'Dry run'}: ${ids.length} profile(s) checked, ${grant} to grant, ${clear} to clear, ${spacesChanged} Space(s) changing${apply ? `, ${failures} failure(s)` : '. Pass --apply to write.'}`,
  )
  if (failures > 0) process.exit(1)
}

main().catch((e) => {
  console.error('[crew-space-backfill] stopped:', e instanceof Error ? e.message : e)
  process.exit(1)
})
