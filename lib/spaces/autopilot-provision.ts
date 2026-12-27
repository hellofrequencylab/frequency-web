import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { envFlag } from '@/lib/env/string'
import { log, briefError } from '@/lib/log'
import { startersFor, type AutopilotStarter, type StarterFacts } from '@/lib/spaces/autopilot-starters'

// AUTOPILOT PROVISION (EMAIL-134). Gives a Space its starter follow-ups (lib/spaces/autopilot-starters.ts):
// for each starter, one sequence (in "Ask me first", tagged with its autopilot_kind), its one step, and
// the enabled automation rule that enrolls people into it on its trigger. Owner ruling 2026-12-26 17:58Z:
// new Spaces start with Autopilot on, in Ask me first, so the owner sees every email before it goes.
//
// Behind SPACE_AUTOPILOT_ENABLED (envFlag; gate in docs/RUNBOOKS.md): while it is off nothing is created.
// Idempotent: a Space that already has a starter's kind (the partial unique index on space_id +
// autopilot_kind, EMAIL-132) keeps the one it has, edits and all. FAIL-SAFE: never throws, so a Space
// is always created even when this cannot finish; what it did create stays and a rerun fills the rest.

type Row = Record<string, unknown>
interface Table {
  select: (c: string) => { eq: (col: string, val: string) => { not: (col: string, op: string, val: null) => Promise<{ data: Row[] | null; error: unknown }> } }
  insert: (rows: Row[]) => { select: (c: string) => { maybeSingle: () => Promise<{ data: Row | null; error: unknown }> } }
  delete: () => { eq: (col: string, val: string) => Promise<{ error: unknown }> }
}

/** True when Autopilot may create starters. */
function autopilotEnabled(): boolean {
  return envFlag('SPACE_AUTOPILOT_ENABLED')
}

/** Create one starter's sequence, step and rule. Returns false on any failure, removing a half-made
 *  sequence (its step cascades) so a rerun can make it whole. */
async function createStarter(db: { from: (t: string) => Table }, spaceId: string, createdBy: string | null, s: AutopilotStarter): Promise<boolean> {
  const { data: seq, error } = await db
    .from('space_drip_sequences')
    .insert([{ space_id: spaceId, name: s.name, audience: {}, enabled: true, created_by: createdBy, approval_mode: 'ask', autopilot_kind: s.kind }])
    .select('id')
    .maybeSingle()
  // A unique clash means this kind already exists (a race with another run): nothing to do.
  if (error || !seq?.id) return false
  const sequenceId = String(seq.id)
  const step = await db
    .from('space_drip_steps')
    .insert([{ sequence_id: sequenceId, space_id: spaceId, step_order: 1, delay_hours: 0, subject: s.subject, body: s.body }])
    .select('id')
    .maybeSingle()
  const rule = step.error || !step.data
    ? null
    : await db
        .from('space_automation_rules')
        .insert([{ space_id: spaceId, name: s.name, trigger_event: s.trigger, action_type: 'email_audience', action_config: { sequenceId }, enabled: true, created_by: createdBy }])
        .select('id')
        .maybeSingle()
  if (!rule || rule.error || !rule.data) {
    await db.from('space_drip_sequences').delete().eq('id', sequenceId)
    return false
  }
  return true
}

/**
 * Give a Space the Autopilot starters it does not have yet. `facts` narrows them to what the Space does
 * (an existing Space that opts in); null gives every starter (a new Space, which has done nothing yet).
 * Returns how many were created.
 */
export async function provisionAutopilotStarters(
  spaceId: string,
  input: { createdBy?: string | null; facts?: StarterFacts | null } = {},
): Promise<number> {
  if (!spaceId || !autopilotEnabled()) return 0
  try {
    const db = createAdminClient() as unknown as { from: (t: string) => Table }
    const { data: existing, error } = await db
      .from('space_drip_sequences')
      .select('autopilot_kind')
      .eq('space_id', spaceId)
      .not('autopilot_kind', 'is', null)
    if (error) return 0
    const have = new Set((existing ?? []).map((r) => String(r.autopilot_kind)))
    let created = 0
    for (const s of startersFor(input.facts ?? null)) {
      if (have.has(s.kind)) continue
      if (await createStarter(db, spaceId, input.createdBy ?? null, s)) created += 1
    }
    return created
  } catch (err) {
    log.error('spaces.autopilot.provision_threw', { spaceId, error: briefError(err) })
    return 0
  }
}
