import { beforeEach, describe, expect, it, vi } from 'vitest'

// A stand-in for the admin client: every query on a table resolves to that table's canned count and rows,
// whatever filters are chained onto it.
const tables: Record<string, { count?: number; data?: unknown }> = {}
function query(table: string) {
  const result = () => ({ count: tables[table]?.count ?? 0, data: tables[table]?.data ?? null })
  const q: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    maybeSingle: () => Promise.resolve({ data: tables[table]?.data ?? null }),
  }
  for (const m of ['select', 'eq', 'neq', 'in', 'not', 'or', 'is', 'gt', 'limit']) q[m] = () => q
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
vi.mock('server-only', () => ({}))

import { TASKS } from './tasks'
import { hasProof, runProof } from './proofs'

// The Auto tasks whose result no table read can see yet. They are checked off with a tick until grounded.
const NO_PROOF_YET = [
  'C4',
  'L1.2', 'L1.10',
  'L2.8', 'L2.9',
  'L3.10', 'L3.12',
  'L4.7', 'L4.10',
  'L6.7', 'L7.5', 'L8.11',
  'L9.5',
]

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k]
})

describe('onboarding proofs', () => {
  it('every Auto task has a proof or is on the no-proof-yet list, never both', () => {
    const auto = TASKS.filter((t) => t.check === 'auto').map((t) => t.key)
    expect(auto.filter((k) => !hasProof(k)).sort()).toEqual([...NO_PROOF_YET].sort())
    for (const k of NO_PROOF_YET) expect(auto).toContain(k)
  })

  it('every Auto task in the core tracks but one can be seen', () => {
    const core = TASKS.filter((t) => t.check === 'auto' && /^[ABC]\d/.test(t.key))
    expect(core.filter((t) => !hasProof(t.key)).map((t) => t.key)).toEqual(['C4'])
  })

  it('only an Auto task has a proof', () => {
    for (const t of TASKS.filter((x) => x.check !== 'auto')) expect(hasProof(t.key)).toBe(false)
    expect(hasProof(undefined)).toBe(false)
    expect(hasProof('toString')).toBe(false)
  })

  it('an unknown key fails with a sentence instead of throwing', async () => {
    expect(await runProof('Z9', 'p1', 's1')).toEqual({ ok: false, missing: 'This task has no check yet.' })
  })

  it('A7 passes once the sandbox exists', async () => {
    expect(await runProof('A7', 'p1', null)).toEqual({ ok: false, missing: 'You have not made your sandbox yet.' })
    expect(await runProof('A7', 'p1', 's1')).toEqual({ ok: true })
  })

  it('a sandbox task asks for the sandbox before it reads anything', async () => {
    tables.contacts = { count: 99 }
    expect(await runProof('C14', 'p1', null)).toEqual({ ok: false, missing: 'Make your sandbox first. That is task A7.' })
  })

  it('says how far along a counted task is', async () => {
    tables.contacts = { count: 4 }
    expect(await runProof('C14', 'p1', 's1')).toEqual({ ok: false, missing: 'Your sandbox has 4 of 13 contacts.' })
    tables.contacts = { count: 13 }
    expect(await runProof('C14', 'p1', 's1')).toEqual({ ok: true })
  })

  it('names each thing still missing from the Space page', async () => {
    tables.spaces = { data: { name: 'Emily\'s Sandbox', tagline: null, cover_image_url: null, about: 'x' } }
    expect(await runProof('C3', 'p1', 's1')).toEqual({ ok: false, missing: 'Your sandbox page still needs a tagline, a cover.' })
    tables.spaces = { data: { name: 'n', tagline: 't', cover_image_url: 'c', about: 'a' } }
    expect(await runProof('C3', 'p1', 's1')).toEqual({ ok: true })
  })

  it('a two-step task names the step that is left', async () => {
    tables.circles = { data: [{ id: 'c1' }] }
    tables.memberships = { count: 1 }
    tables.posts = { count: 0 }
    expect(await runProof('B7', 'p1', 's1')).toEqual({ ok: false, missing: 'You joined the Circle. Now post on its board.' })
    tables.posts = { count: 1 }
    expect(await runProof('B7', 'p1', 's1')).toEqual({ ok: true })
  })

  it('a team profile with only blank answers is not saved', async () => {
    tables.team_profiles = { data: { answers: { q1: '  ' } } }
    expect((await runProof('A1', 'p1', null)).ok).toBe(false)
    tables.team_profiles = { data: { answers: { q1: 'I like maps' } } }
    expect((await runProof('A1', 'p1', null)).ok).toBe(true)
  })

  it('counts Spotlight blocks on the live layout or the draft, whichever has more', async () => {
    tables.profiles = { data: { meta: { spotlight: { layout: { blocks: [{}, {}] } } } } }
    expect(await runProof('B4', 'p1', null)).toEqual({ ok: false, missing: 'Your Spotlight has 2 of 3 blocks.' })
    tables.profiles = { data: { meta: { spotlight: { layout: { blocks: [{}] }, draft: { layout: { blocks: [{}, {}, {}] } } } } } }
    expect(await runProof('B4', 'p1', null)).toEqual({ ok: true })
    tables.profiles = { data: { meta: null } }
    expect(await runProof('B4', 'p1', null)).toEqual({ ok: false, missing: 'Your Spotlight has 0 of 3 blocks.' })
  })

  it('a gathering run end to end names each part still missing', async () => {
    tables.events = { data: [{ id: 'e1' }] }
    tables.event_rsvps = { count: 1 }
    expect(await runProof('L1.4', 'p1', 's1')).toEqual({ ok: false, missing: 'Your sandbox event still needs a reminder or follow-up, a thank-you post.' })
    tables.event_dispatches = { count: 1 }
    tables.event_posts = { count: 1 }
    expect(await runProof('L1.4', 'p1', 's1')).toEqual({ ok: true })
  })

  it('a support ticket needs an answer and then a resolve', async () => {
    tables.support_ticket_messages = { data: [{ ticket_id: 't1' }] }
    expect(await runProof('L7.1', 'p1', null)).toEqual({ ok: false, missing: 'Your answer is there. Now resolve the ticket.' })
    tables.support_tickets = { count: 1 }
    expect(await runProof('L7.1', 'p1', null)).toEqual({ ok: true })
  })

  it('granting and removing a role is two role changes in the audit log', async () => {
    tables.admin_audit_log = { count: 1 }
    expect((await runProof('L9.2', 'p1', null)).ok).toBe(false)
    tables.admin_audit_log = { count: 2 }
    expect(await runProof('L9.2', 'p1', null)).toEqual({ ok: true })
  })

  it('every proof fails with a sentence on an empty database, and none throws', async () => {
    for (const t of TASKS.filter((x) => hasProof(x.key))) {
      const r = await runProof(t.key, 'p1', t.key === 'A7' ? null : 's1')
      expect(r.ok, t.key).toBe(false)
      expect(r.missing, t.key).toMatch(/^[A-Z].*\.$/)
      expect(r.missing, t.key).not.toBe('The check could not run. Try again in a moment.')
    }
  })
})
