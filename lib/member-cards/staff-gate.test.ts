import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Membership Card: a physical badge is never provisioned from a generic member session. Every console
// action is called DIRECTLY here (no page, no button), as five callers in turn: signed out, a member
// who is not staff, platform staff, the same staffer after their role was removed with the page still
// open, and a janitor previewing as a member. The gate under test is the real consoleStaffGate with the
// real isStaff rule. MOCKED: the session (lib/auth) and the database (a recorder that answers reads and
// notes every write), so this proves the gate, not the SQL. The SQL is test/local-db/card_lifecycle.py.

type Op = [string, unknown[]]
type Call = { table: string; ops: Op[] }
let calls: Call[] = []
const rpc = vi.fn(async (fn: string, _args?: unknown) => ({ data: (fn === 'replace_member_card' ? 'ok' : 42) as unknown, error: null }))

/** The caller's own profiles row, as the session would resolve it on each request. */
let viewer: { id: string; web_role: 'none' | 'admin' | 'janitor'; previewing?: boolean } | null

const OLD = '00000000-0000-4000-8000-000000000001'
const NEW = '00000000-0000-4000-8000-000000000002'

function result(call: Call) {
  const has = (op: string) => call.ops.some(([o]) => o === op)
  if (call.table === 'profiles') return { data: { id: 'p-local', display_name: 'Local Member', handle: 'local-member', membership_tier: 'crew' }, error: null }
  if (call.table === 'member_cards' && has('insert')) return { data: { id: NEW }, error: null }
  if (call.table === 'member_cards' && has('in')) return { data: [{ id: OLD }, { id: NEW }], error: null }
  // Locking a card to its chip answers the row it bound (bindConsoleCard reads it back to know it held).
  if (call.table === 'member_cards' && has('update')) return { data: [{ id: NEW }], error: null }
  if (call.table === 'member_cards') return { data: [], count: 0, error: null }
  return { data: null, error: null }
}

function builder(table: string) {
  const call: Call = { table, ops: [] }
  calls.push(call)
  const b: unknown = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'then') return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result(call)).then(res, rej)
      if (prop === 'maybeSingle') return async () => { const r = result(call); return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data } }
      return (...args: unknown[]) => (call.ops.push([prop, args]), b)
    },
  })
  return b
}

const WRITE_OPS = ['insert', 'update', 'delete', 'upsert']
/** Every write that reached the database, as "table.op", plus any RPC. */
const writes = () => [
  ...calls.flatMap((c) => c.ops.filter(([o]) => WRITE_OPS.includes(o)).map(([o]) => `${c.table}.${o}`)),
  ...rpc.mock.calls.map(([fn]) => `rpc.${fn}`),
]

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: builder, rpc }) }))
vi.mock('@/lib/auth', () => ({
  // What lib/auth does with the row: a preview strips the staff axis, the real role stays readable.
  getCallerProfile: async () => (viewer ? { id: viewer.id, webRole: viewer.previewing ? 'none' : viewer.web_role } : null),
  getRealCallerWebRole: async () => viewer?.web_role ?? 'none',
  getMyProfileId: async () => viewer?.id ?? null,
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null, loadRootSpaceId: async () => 'root-space' }))
vi.mock('@/lib/spaces/membership', () => ({ getSpaceMembership: async () => null }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({}) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => false }))
vi.mock('@/lib/billing/crew-grants', () => ({ effectiveTierFor: async () => ({ tier: 'crew' }) }))
vi.mock('@/lib/loyalty/store', () => ({ loyaltyOwnerGate: async () => false }))

process.env.SCANNER_DEVICES_ENABLED = 'true'
// An invented value so the chip-id hash can run; nothing real is signed in this test.
process.env.UNSUBSCRIBE_SECRET = 'invented-local-test-value-0000000000'

const { startConsoleCard, finishConsoleCard, cancelConsoleCard } = await import('@/lib/devices/actions')
const { issueCardFromConsole } = await import('@/lib/devices/store')
const { setMemberCardLink, readMemberCardsForStaff, replaceMemberCard } = await import('./staff-actions')
const { requestMemberCard } = await import('@/app/(main)/crew/card/actions')

const UID = '04:A2:1F:33:44:55:66'
const ACTIONS: [string, () => Promise<unknown>][] = [
  ['write a member card', () => startConsoleCard('member', null, 'local-member')],
  ['write a member card past the Crew check', () => issueCardFromConsole('member', null, 'local-member', true)],
  ['lock a written card to its chip', () => finishConsoleCard(null, NEW, UID)],
  ['clear a card whose write failed', () => cancelConsoleCard(null, NEW)],
  ['retarget a member card', () => setMemberCardLink('local-member', 'https://example.test/hello')],
  ['list a member’s cards', () => readMemberCardsForStaff('local-member')],
  ['replace a lost card', () => replaceMemberCard('local-member', OLD, NEW)],
]
const refused = (out: unknown) => !!out && typeof out === 'object' && ('error' in out || (out as { ok?: boolean }).ok === false)

beforeEach(() => {
  calls = []
  rpc.mockClear()
})

describe.each(ACTIONS)('direct call: %s', (_name, act) => {
  it.each([
    ['signed out', null],
    ['a member who is not staff', { id: 'p-local', web_role: 'none' as const }],
    ['a janitor previewing as a member', { id: 'staff-1', web_role: 'janitor' as const, previewing: true }],
  ])('is refused for %s, and nothing is written', async (_who, who) => {
    viewer = who
    expect(refused(await act())).toBe(true)
    expect(writes()).toEqual([])
  })

  it('works for staff, then is refused once that staff role is removed', async () => {
    const staffer: NonNullable<typeof viewer> = { id: 'staff-1', web_role: 'admin' }
    viewer = staffer
    expect(refused(await act())).toBe(false)
    calls = []
    rpc.mockClear()
    staffer.web_role = 'none' // the role is removed; the console page is still open in their browser
    expect(refused(await act())).toBe(true)
    expect(writes()).toEqual([])
  })
})

describe('what staff writes look like', () => {
  it('a replacement is one database call, logged with the staffer who did it', async () => {
    viewer = { id: 'staff-1', web_role: 'admin' }
    expect(await replaceMemberCard('local-member', OLD, NEW)).toEqual({ data: { name: 'Local Member' } })
    expect(rpc).toHaveBeenCalledWith('replace_member_card', { p_old: OLD, p_new: NEW })
    expect(writes()).toEqual(['admin_audit_log.insert', 'rpc.replace_member_card'])
    const log = calls.find((c) => c.table === 'admin_audit_log')!.ops.find(([o]) => o === 'insert')![1][0]
    expect(log).toMatchObject({ actor_id: 'staff-1', action: 'member_card.replaced', target_id: OLD })
  })

  it.each([
    ['already_replaced', 'already replaced'],
    ['mismatch', 'do not match'],
    ['new_not_written', 'Write the new card'],
    ['new_not_live', 'switched off'],
    ['new_in_use', 'already replaced another'],
    ['something_new', 'Could not replace'],
  ])('a refused replacement (%s) says why and logs nothing', async (code, words) => {
    viewer = { id: 'staff-1', web_role: 'admin' }
    rpc.mockResolvedValueOnce({ data: code, error: null })
    const out = await replaceMemberCard('local-member', OLD, NEW)
    expect(out).toHaveProperty('error')
    expect((out as { error: string }).error).toContain(words)
    expect(calls.some((c) => c.table === 'admin_audit_log')).toBe(false)
  })

  it('refuses the same card twice and a made-up id before any database call', async () => {
    viewer = { id: 'staff-1', web_role: 'admin' }
    expect(await replaceMemberCard('local-member', OLD, OLD)).toHaveProperty('error')
    expect(await replaceMemberCard('local-member', OLD, "x'; drop table member_cards; --")).toHaveProperty('error')
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('the member’s own door', () => {
  it('asking for a card files a request for staff and writes no card', async () => {
    viewer = { id: 'p-local', web_role: 'none' }
    expect(await requestMemberCard()).toEqual({ data: undefined })
    expect(writes()).toEqual(['badge_requests.insert'])
  })

  it('no code outside the device and console store inserts a card row', () => {
    const root = join(__dirname, '..', '..')
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name)
        if (e.isDirectory()) walk(p)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          // Whitespace is dropped first, so a chained call split over lines still matches.
          const src = readFileSync(p, 'utf8').replace(/\s+/g, '')
          if (/from\('member_cards'\)\.insert\(/.test(src)) offenders.push(p.slice(root.length + 1))
        }
      }
    }
    for (const top of ['app', 'components', 'lib']) walk(join(root, top))
    // Both writers live in one file: a registered counter scanner (device credential, its own Space)
    // and the staff console (consoleStaffGate). Neither is reachable from a member session.
    expect(offenders).toEqual(['lib/devices/store.ts'])
  })
})
