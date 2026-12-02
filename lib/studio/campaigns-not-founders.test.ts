import { describe, it, expect, vi } from 'vitest'

// resolveSegment('members_not_founders') (EMAIL-099): the Founding Year price emails skip anyone who already holds an
// active Founder seat, as the seat's own profile or as the owner of its Space. A lapsed seat does not count, and a
// failed seat read stops the send instead of mailing people who already paid.

vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root-space' }))

const contacts = [
  { id: 'k1', email: 'a@x.com', profile_id: 'p1', consent_state: 'subscribed', space_id: 'root-space' },
  { id: 'k2', email: 'b@x.com', profile_id: 'p2', consent_state: 'subscribed', space_id: 'root-space' }, // owns a seat's Space
  { id: 'k3', email: 'c@x.com', profile_id: 'p3', consent_state: 'subscribed', space_id: null }, // the seat's own profile
  { id: 'k4', email: 'd@x.com', profile_id: 'p4', consent_state: 'subscribed', space_id: 'root-space' }, // lapsed seat
  { id: 'k5', email: 'e@x.com', profile_id: 'p5', consent_state: 'unsubscribed', space_id: 'root-space' },
]
const seats = [
  { space_id: 's-owned', profile_id: null, status: 'active' },
  { space_id: 's-other', profile_id: 'p3', status: 'active' },
  { space_id: 's-lapsed', profile_id: null, status: 'lapsed' },
]
const spaces = [
  { id: 's-owned', owner_profile_id: 'p2' },
  { id: 's-other', owner_profile_id: null },
  { id: 's-lapsed', owner_profile_id: 'p4' },
]
const state = vi.hoisted(() => ({ seatError: null as { message: string } | null }))

type Row = Record<string, unknown>
function builder(rows: Row[], error: () => { message: string } | null = () => null) {
  const preds: ((r: Row) => boolean)[] = []
  const api = {
    select: () => api,
    not(col: string) {
      preds.push((r) => r[col] != null)
      return api
    },
    neq(col: string, v: unknown) {
      preds.push((r) => r[col] !== v)
      return api
    },
    eq(col: string, v: unknown) {
      preds.push((r) => r[col] === v)
      return api
    },
    in(col: string, vs: unknown[]) {
      preds.push((r) => vs.includes(r[col]))
      return api
    },
    or(expr: string) {
      const scope = /^space_id\.is\.null,space_id\.eq\.(.+)$/.exec(expr)
      if (!scope) throw new Error(`unexpected or filter ${expr}`)
      preds.push((r) => r.space_id === null || r.space_id === scope[1])
      return api
    },
    order: () => api,
    range: () => api,
    then(resolve: (r: { data: Row[] | null; error: { message: string } | null }) => void) {
      const err = error()
      resolve(err ? { data: null, error: err } : { data: rows.filter((r) => preds.every((p) => p(r))), error: null })
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'contacts') return builder(contacts)
      if (table === 'founding_members') return builder(seats, () => state.seatError)
      if (table === 'spaces') return builder(spaces)
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import { resolveSegment, BUILTIN_SEGMENTS } from './campaigns'

const ids = (rs: { contactId: string }[]) => rs.map((r) => r.contactId).sort()

describe("resolveSegment('members_not_founders')", () => {
  it('is a listed audience', () => {
    expect(BUILTIN_SEGMENTS.some((s) => s.key === 'members_not_founders')).toBe(true)
  })

  it('drops seat holders and the owners of seated Spaces, keeps lapsed seats and everyone else', async () => {
    state.seatError = null
    expect(ids(await resolveSegment('members_not_founders'))).toEqual(['k1', 'k4'])
    expect(ids(await resolveSegment('members'))).toEqual(['k1', 'k2', 'k3', 'k4'])
  })

  it('stops the send when the seats cannot be read', async () => {
    state.seatError = { message: 'down' }
    await expect(resolveSegment('members_not_founders')).rejects.toThrow(/Founder seats/)
    state.seatError = null
  })
})
