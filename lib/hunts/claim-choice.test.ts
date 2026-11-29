import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// FH-042T (owner ruling 2026-11-29): the claim command itself refuses a second branch of a fork.
describe('choice_taken in hunt_claim_apply (FH-042T)', () => {
  const sql = readFileSync('supabase/migrations/20270346640000_hunt_claim_choice_group.sql', 'utf8')

  it('refuses after the replay and already_credited checks and before anything is written', () => {
    const refusal = sql.indexOf("return jsonb_build_object('result', 'choice_taken')")
    expect(refusal).toBeGreaterThan(sql.indexOf("jsonb_build_object('replayed', true)"))
    expect(refusal).toBeGreaterThan(sql.indexOf("return jsonb_build_object('result', 'already_credited')"))
    expect(refusal).toBeLessThan(sql.indexOf('insert into public.hunt_claims'))
    expect(refusal).toBeLessThan(sql.indexOf("state = 'needs_review'"))
  })

  it('counts only a credited stop of the same group on the run\'s own edition', () => {
    const guard = sql.slice(sql.indexOf('if m.choice_group is not null'), sql.indexOf("'choice_taken'"))
    expect(guard).toContain("pr.disposition = 'credited'")
    expect(guard).toContain('om.version_id = run.version_id')
    expect(guard).toContain('om.choice_group = m.choice_group')
  })

  it('is an answer this build knows, on the player door and the team door', async () => {
    const { applyClaim } = await import('./apply-claim')
    const out = await applyClaim(async () => ({ data: { result: 'choice_taken' }, error: null }), {
      actorId: 'a', runId: 'r', missionKey: 'right', placementId: 'p', evidenceId: 'e', assurance: 'signed_node', idempotencyKey: 'k',
    })
    expect(out.result).toBe('choice_taken')
    const { applyTeamClaim } = await import('./teams')
    const team = await applyTeamClaim((async () => ({ data: { result: 'choice_taken' }, error: null })) as never, {
      actorId: 'a', teamId: 't', runId: 'r', missionKey: 'right', placementId: 'p', evidenceId: 'e', assurance: 'signed_node', idempotencyKey: 'k',
    })
    expect(team.result).toBe('choice_taken')
  })
})
