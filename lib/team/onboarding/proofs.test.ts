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
  for (const m of ['select', 'eq', 'neq', 'in', 'not', 'or', 'is', 'gt', 'like', 'limit']) q[m] = () => q
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
vi.mock('server-only', () => ({}))

import { CUT_TASKS, TASKS } from './tasks'
import { hasProof, runProof } from './proofs'

// The Auto tasks whose result no table read can see. L2.9 is a reading task that makes nothing, so it stays a tick.
const NO_PROOF_YET = ['L2.9']

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k]
})

describe('onboarding proofs', () => {
  it('every Auto task has a proof or is on the no-proof-yet list, never both', () => {
    const auto = TASKS.filter((t) => t.check === 'auto').map((t) => t.key)
    expect(auto.filter((k) => !hasProof(k)).sort()).toEqual([...NO_PROOF_YET].sort())
    for (const k of NO_PROOF_YET) expect(auto).toContain(k)
  })

  it('every Auto task in the core tracks can be seen', () => {
    const core = TASKS.filter((t) => t.check === 'auto' && /^[ABC]\d/.test(t.key))
    expect(core.filter((t) => !hasProof(t.key)).map((t) => t.key)).toEqual([])
  })

  it('no proof is left over for a task that was cut (2026-12-17)', () => {
    for (const k of CUT_TASKS) expect(hasProof(k), k).toBe(false)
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
    expect(await runProof('C14', 'p1', null)).toEqual({ ok: false, missing: 'Make your sandbox first. It is in Start here, block 1.3.' })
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

  it('counts the links on the sandbox Spotlight (LIVE-3846)', async () => {
    const links = (n: number) => ({ rows: [{ id: 'r0', columns: 1, cells: [[{ nid: 'l1', type: 'links', content: { items: Array.from({ length: n }, (_, i) => ({ label: `L${i}`, url: `https://example.com/${i}` })) } }]] }] })
    tables.spaces = { data: { preferences: { spotlight: { layout: { version: 2, ...links(2) } } } } }
    const two = await runProof('C4', 'p1', 's1')
    tables.spaces = { data: { preferences: { spotlight: { layout: { version: 2, ...links(3) } } } } }
    const three = await runProof('C4', 'p1', 's1')
    tables.spaces = { data: { preferences: null } }
    expect(await runProof('C4', 'p1', 's1')).toEqual({ ok: false, missing: 'Your sandbox Spotlight has 0 of 3 links.' })
    expect([two.ok, three.ok]).toEqual([false, true])
  })

  it('a practice challenge is added and then deleted, read from the audit log (LIVE-3846)', async () => {
    tables.admin_audit_log = { count: 0 }
    expect(await runProof('L2.8', 'p1', null)).toEqual({ ok: false, missing: 'You have not added a practice challenge yet.' })
    tables.admin_audit_log = { count: 1 }
    expect(await runProof('L2.8', 'p1', null)).toEqual({ ok: true })
  })

  it('a digital product only counts with a download link (LIVE-3846)', async () => {
    tables.commerce_products = { data: [{ metadata: { delivery: { mode: 'download' } } }] }
    expect((await runProof('L6.7', 'p1', 's1')).ok).toBe(false)
    tables.commerce_products = { data: [{ metadata: { delivery: { mode: 'download', url: 'https://example.com/guide.pdf' } } }] }
    expect(await runProof('L6.7', 'p1', 's1')).toEqual({ ok: true })
  })

  it('a saved email style passes, an empty one does not (LIVE-3846)', async () => {
    tables.spaces = { data: { preferences: { emailStyle: {} } } }
    expect((await runProof('L4.10', 'p1', 's1')).ok).toBe(false)
    tables.spaces = { data: { preferences: { emailStyle: { canvas: '#112233' } } } }
    expect(await runProof('L4.10', 'p1', 's1')).toEqual({ ok: true })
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
