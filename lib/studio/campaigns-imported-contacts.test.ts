import { describe, it, expect, vi } from 'vitest'

// resolveSegment('imported_contacts') — Daniel Tyack's personal list. EMAIL-106 (owner, 2026-12-03): the list
// gets invitations to join, so only imported people who have NOT joined are in it. A person who signs up keeps
// source='import' and gains a profile_id; from then on they are a member and leave this audience.

// In-memory contacts spanning every case that matters.
const rootScope = vi.hoisted(() => ({ id: 'root-space' as string | null }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => rootScope.id }))

const contacts = [
  { id: 'k1', email: 'a@x.com', profile_id: 'p1', consent_state: 'subscribed', source: 'signup', space_id: 'root-space' },
  { id: 'k2', email: 'b@x.com', profile_id: 'p2', consent_state: 'subscribed', source: 'backfill', space_id: null },
  { id: 'k3', email: 'c@x.com', profile_id: 'p3', consent_state: 'subscribed', source: null, space_id: 'root-space' },
  // Imported list, later joined (has a profile now) — must STILL be held out by source.
  { id: 'k4', email: 'd@x.com', profile_id: 'p4', consent_state: 'subscribed', source: 'import', space_id: 'root-space' },
  // Imported, not joined — no profile, excluded by the profile rule too.
  { id: 'k5', email: 'e@x.com', profile_id: null, consent_state: 'unknown', source: 'import', space_id: 'root-space' },
  // Unsubscribed organic — excluded.
  { id: 'k6', email: 'f@x.com', profile_id: 'p6', consent_state: 'unsubscribed', source: 'signup', space_id: 'root-space' },
  { id: 'private', email: 'private@x.com', profile_id: 'p1', consent_state: 'subscribed', source: 'signup', space_id: 'other-space' },
]

type Pred = (c: (typeof contacts)[number]) => boolean

// A tiny PostgREST-shaped builder: accumulates predicates, resolves on await (thenable).
function contactsBuilder() {
  const preds: Pred[] = []
  const api = {
    select() {
      return api
    },
    not(col: string, _op: string, _val: null) {
      if (col === 'profile_id') preds.push((c) => c.profile_id != null)
      return api
    },
    neq(col: string, val: string) {
      preds.push((c) => (c as Record<string, unknown>)[col] !== val)
      return api
    },
    eq(col: string, val: string) {
      preds.push((c) => (c as Record<string, unknown>)[col] === val)
      return api
    },
    is(col: string, value: null) {
      preds.push((c) => (c as Record<string, unknown>)[col] === value)
      return api
    },
    or(expr: string) {
      if (expr === 'source.is.null,source.neq.import') {
        preds.push((c) => c.source == null || c.source !== 'import')
      } else {
        const scope = /^space_id\.is\.null,space_id\.eq\.(.+)$/.exec(expr)
        if (!scope) throw new Error(`unexpected or filter ${expr}`)
        preds.push((c) => c.space_id === null || c.space_id === scope[1])
      }
      return api
    },
    // The audience read is paged and ordered by id (readAllPages); the fixture is small, so one page holds it all.
    order() {
      return api
    },
    range() {
      return api
    },
    then(resolve: (r: { data: typeof contacts; error: null }) => void) {
      const rows = contacts.filter((c) => preds.every((p) => p(c)))
      resolve({ data: rows, error: null })
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'contacts') return contactsBuilder()
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import { resolveSegment } from './campaigns'

const ids = (rs: { contactId: string }[]) => rs.map((r) => r.contactId).sort()

describe("resolveSegment('imported_contacts')", () => {
  it('keeps imported people who have not joined, drops anyone who joined, members and other Spaces', async () => {
    // k5 imported, no account: in. k4 imported then joined: out. k1/k2/k3/k6 not imported: out. private: out.
    expect(ids(await resolveSegment('imported_contacts'))).toEqual(['k5'])
  })

  it('still drops an imported person who unsubscribed', async () => {
    contacts.push({ id: 'k7', email: 'g@x.com', profile_id: null, consent_state: 'unsubscribed', source: 'import', space_id: 'root-space' })
    expect(ids(await resolveSegment('imported_contacts'))).toEqual(['k5'])
    contacts.pop()
  })
})
