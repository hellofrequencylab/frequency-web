// Each planner meter is asked at the one real write it guards, before that write, and nowhere a
// member's existing rows are read or changed. A meter that exists but is not called enforces nothing,
// so this pins the call sites (source-level, like app/(main)/admin/qr/qr-config-wiring.test.ts).
// The behaviour of each check is in ./planner-meters.test.ts.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
/** `first` appears, and before `then`. */
function before(src: string, first: string, then: string) {
  const a = src.indexOf(first)
  const b = src.indexOf(then, a)
  expect(a, first).toBeGreaterThan(-1)
  expect(b, then).toBeGreaterThan(a)
}

describe('where each meter is enforced', () => {
  it('active cohorts: before a Run starts, for a Circle that belongs to a Space', () => {
    const src = read('app/(main)/journeys/run-actions.ts')
    before(src, 'await checkProgramCohortMeter(gate.spaceId)', 'const runId = await startRun(')
    expect(src).toMatch(/if \(gate\.spaceId\) \{\s*const meter = await checkProgramCohortMeter/)
    // Ending a Run is never metered.
    const end = src.slice(src.indexOf('export async function endJourneyRunAction'))
    expect(end.slice(0, end.indexOf('export async function', 10))).not.toContain('checkProgramCohortMeter')
  })

  it('live loyalty campaigns: only when a draft hunt is taken live', () => {
    const src = read('lib/loyalty/hunt-store.ts')
    expect(src.match(/checkLoyaltyCampaignMeter\(/g)).toHaveLength(1)
    before(src, "if (next === 'live') {", 'await checkLoyaltyCampaignMeter(spaceId)')
    before(src, 'await checkLoyaltyCampaignMeter(spaceId)', ".update({ status: next")
  })

  it('scheduled redirects: when a save leaves a switch waiting on a code that belongs to a Space', () => {
    const src = read('app/(main)/admin/qr/link-actions.ts')
    expect(src.match(/checkScheduledRedirectMeter\(/g)).toHaveLength(1)
    const update = src.slice(src.indexOf('export async function updateLink'))
    expect(update).toContain('checkScheduledRedirectMeter(')
    expect(update).toContain('alreadyCounted')
  })

  it('reward notices: accepted before the push, released when it reached nobody', () => {
    const src = read('lib/loyalty/visit.ts')
    before(src, 'await acceptRewardNotice(spaceId, `loyalty.nudge:${profileId}:${day}`)', 'await routeNotification(')
    before(src, 'await routeNotification(', 'if (!sent) await notice.release()')
  })

  it('check-in stations: no stored write exists, so there is nothing to enforce yet', () => {
    // The door pass is a signed link, not a row (lib/events/door-shift.ts). The key resolves so the
    // planner can show it; the day stations are stored, the check goes at that write.
    const meters = read('lib/spaces/counted-meters.ts')
    expect(meters).not.toMatch(/export async function check\w*Station/)
    expect(read('lib/pricing/meter-limits.ts')).toContain('space_checkin_stations')
  })
})

describe('no new key is hidden in SQL', () => {
  it('the notice ledger takes its cap and its month as arguments', () => {
    const sql = read('supabase/migrations/20270403020100_space_reward_notices.sql')
    expect(sql).toMatch(/space_reward_notice_accept\(\s*_space\s+uuid,\s*_event_key\s+text,\s*_cap\s+integer,\s*_period_start\s+date/)
    expect(sql.slice(sql.indexOf('begin;'))).not.toMatch(/'(free|business|collective)'/)
  })
})
