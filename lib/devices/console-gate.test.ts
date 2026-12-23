import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Device Studio: the USB console is staff-only, and a customer kit is a proposal with no door of its own.
// Every server action and route the console uses is called DIRECTLY here (no page, no button) as six
// callers in turn: signed out, a member, the OWNER of the Space the call names, platform staff, that
// same staffer after the role was removed with the console still open, and a janitor previewing as a
// member. The gates under test are the real consoleStaffGate and ensureCheckinNodeForStaff with the real
// isStaff rule. MOCKED: the session (lib/auth), the Space lookups and the database (a recorder that
// answers reads and notes every call), so this proves the gate, not the SQL. For a refused caller the
// database is not touched at all: not one read, write or RPC.

type Op = [string, unknown[]]
type Call = { table: string; ops: Op[] }
let calls: Call[] = []
const rpc = vi.fn(async (_fn: string, _args?: unknown) => ({ data: 42 as unknown, error: null }))

/** The caller's own profile, as the session resolves it on each request. */
let viewer: { id: string; web_role: 'none' | 'admin' | 'janitor'; previewing?: boolean } | null

const SPACE = '00000000-0000-4000-8000-000000000011' // Sample Studio
const OWNER = '00000000-0000-4000-8000-000000000021' // its owner, a member with no staff role
const DEVICE = '00000000-0000-4000-8000-000000000031'
const CARD = '00000000-0000-4000-8000-000000000041'
const NODE = '00000000-0000-4000-8000-000000000051'

function result(call: Call) {
  const has = (op: string) => call.ops.some(([o]) => o === op)
  const head = call.ops.some(([o, a]) => o === 'select' && (a[1] as { head?: boolean } | undefined)?.head)
  if (head) return { data: null, count: 0, error: null }
  if (call.table === 'profiles' && has('in')) return { data: [{ id: 'p-local', display_name: 'Local Member', handle: 'local-member' }], error: null }
  if (call.table === 'profiles') return { data: { id: 'p-local', display_name: 'Local Member', handle: 'local-member' }, error: null }
  if (has('insert') || has('update') || has('delete') || has('upsert')) return { data: [{ id: CARD, slug: 'abcdefg' }], error: null }
  if (call.table === 'scanner_devices') return { data: [{ id: DEVICE, space_id: SPACE, label: 'Front counter', active: true, last_seen_at: null, spaces: { name: 'Sample Studio', brand_name: null } }], error: null }
  if (call.table === 'nodes') return { data: [{ id: NODE }], error: null }
  // The staffer's list of unfinished cards (the one ordered card read): one card of theirs is waiting.
  if (call.table === 'member_cards' && has('order') && call.ops.some(([o, a]) => o === 'eq' && a[0] === 'console_minted_by')) {
    return { data: [{ id: CARD, profile_id: 'p-local', space_id: SPACE, card_number: 42, created_at: '2026-12-21T10:00:00Z' }], error: null }
  }
  if (call.table === 'spaces') return { data: [{ id: SPACE, slug: 'sample-studio', name: 'Sample Studio', brand_name: null }], error: null }
  return { data: [], error: null }
}

function builder(table: string) {
  const call: Call = { table, ops: [] }
  calls.push(call)
  const one = () => {
    const r = result(call)
    return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }
  }
  const b: unknown = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'then') return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result(call)).then(res, rej)
      if (prop === 'maybeSingle' || prop === 'single') return async () => one()
      return (...args: unknown[]) => (call.ops.push([prop, args]), b)
    },
  })
  return b
}

/** Everything that reached the database: "table.op" for each call, plus any RPC. */
const touched = () => [
  ...calls.map((c) => `${c.table}.${c.ops.find(([o]) => ['insert', 'update', 'delete', 'upsert'].includes(o))?.[0] ?? 'select'}`),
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
// The Space is real to every caller, and its owner holds every Space-side permission there is.
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => (id === SPACE ? { id: SPACE, slug: 'sample-studio', name: 'Sample Studio', brandName: null, ownerProfileId: OWNER } : null),
  loadRootSpaceId: async () => 'root-space',
}))
// Local Member works at the Space (so a Space card for them is a plain write), with no say over it.
vi.mock('@/lib/spaces/membership', () => ({
  getSpaceMembership: async (_s: string, p: string) => (p === OWNER ? { status: 'active', role: 'owner' } : p === 'p-local' ? { status: 'active', role: 'moderator' } : null),
}))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async (_s: unknown, p: string) => ({ canEditProfile: p === OWNER, role: p === OWNER ? 'owner' : null }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: (_s: unknown, _f: string, role: string | null) => role === 'owner' }))
vi.mock('@/lib/member-cards/store', () => ({ isCrewMember: async () => true }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
vi.mock('@/lib/rate-limit', () => ({ clientIp: () => '203.0.113.9', rateLimitOk: async () => true, claimOnce: async () => true }))
const latestFirmware = vi.fn(async () => null)
const fetchFirmwareApp = vi.fn(async (_tag: string) => null)
vi.mock('@/lib/devices/firmware', () => ({ FirmwareError: class extends Error {}, latestFirmware: () => latestFirmware(), fetchFirmwareApp: (tag: string) => fetchFirmwareApp(tag) }))
const searchTagTargets = vi.fn(async (_q: string) => [])
vi.mock('./tag-targets', () => ({ searchTagTargets: (q: string) => searchTagTargets(q), tagPathFromLink: (p: string) => (p.startsWith('/') ? p : null) }))

process.env.SCANNER_DEVICES_ENABLED = 'true'
process.env.DEVICE_RELAY_ENABLED = 'true'
// Invented values so the chip-id hash and the door link signature can run; nothing real is signed here.
process.env.UNSUBSCRIBE_SECRET = 'invented-local-test-value-0000000000'
process.env.NODE_SIGNING_SECRET = 'invented-local-test-value-1111111111'

const actions = await import('./actions')
const tags = await import('./tag-actions')
const badges = await import('./badge-actions')
const logs = await import('./log-actions')
const relay = await import('./relay-actions')
const store = await import('./store')
const firmware = await import('@/app/api/devices/firmware/route')
const firmwareApp = await import('@/app/api/devices/firmware/app/route')

const UID = '04:A2:1F:33:44:55:66'
const get = (path: string) => new Request(`https://frequencylocal.com${path}`)

/** Each console door, and whether its answer handed anything over. `gave` reads the reply for the staff
 *  case too, so a door that silently stopped working for staff would fail here as well. */
const DOORS: [string, () => Promise<unknown>][] = [
  ['write a member card', () => actions.startConsoleCard('member', null, 'local-member')],
  ['write a Space card for this Space', () => actions.startConsoleCard('space', SPACE, 'local-member')],
  ['write a card past the membership checks', () => store.issueCardFromConsole('space', SPACE, 'local-member', true)],
  ['lock a written card to its chip', () => actions.finishConsoleCard(SPACE, CARD, UID)],
  ['clear a card whose write failed', () => actions.cancelConsoleCard(SPACE, CARD)],
  ['finish a card that was started and not finished', () => actions.resumeUnfinishedCard(SPACE, CARD)],
  ['abandon a card that was started and not finished', () => actions.abandonUnfinishedCard(SPACE, CARD)],
  ['list their unfinished cards', async () => (((await actions.unfinishedConsoleCards()) as { data: { cards: unknown[] } }).data.cards.length ? {} : { error: 'nothing' })],
  ['make the board this Space’s counter scanner', () => actions.provisionConsoleScanner(SPACE, 'Front counter')],
  ['read which Space a scanner belongs to', async () => ((await actions.readConsoleScanner(DEVICE)) as { data: unknown }).data ?? { error: 'nothing' }],
  ['retire a scanner', () => actions.retireConsoleScanner(DEVICE)],
  ['get this Space’s door link to write on a tag', () => tags.startSpaceTag(SPACE)],
  ['list a written tag on this Space', () => tags.finishSpaceTag(SPACE, NODE, UID, 'NTAG215', 'Front door')],
  ['take a tag off the list', () => tags.dropSpaceTag(CARD)],
  ['search pages a tag can open', () => tags.findTagTargets('studio')],
  ['make a page tag link', () => tags.startPageTag('/spaces/sample-studio', 'Sample Studio')],
  ['search members for a card', () => tags.findConsoleMembers('local')],
  ['clear a badge request', () => badges.dismissBadgeRequest(CARD)],
  ['find a Space by its link name', () => badges.lookupConsoleSpace('sample-studio')],
  ['send a device log', () => logs.reportConsoleLog('test', ['line'])],
  ['list boards to drive over the internet', () => relay.listRelayDevicesForConsole()],
  ['switch a board’s internet relay on', () => relay.setConsoleRelay(DEVICE, true)],
  ['read the newest firmware', async () => ((await firmware.GET(get('/api/devices/firmware'))).status === 200 ? {} : { error: 'refused' })],
  ['download a firmware image', async () => ((await firmwareApp.GET(get('/api/devices/firmware/app?tag=cu5k-v0.1.3'))).status === 403 ? { error: 'refused' } : {})],
]
const refused = (out: unknown) => !!out && typeof out === 'object' && ('error' in out || (out as { ok?: boolean }).ok === false)

beforeEach(() => {
  calls = []
  rpc.mockClear()
  latestFirmware.mockClear()
  fetchFirmwareApp.mockClear()
  searchTagTargets.mockClear()
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

describe.each(DOORS)('direct call: %s', (_name, act) => {
  it.each([
    ['signed out', null],
    ['a member who is not staff', { id: 'p-local', web_role: 'none' as const }],
    ['the owner of the Space the call names', { id: OWNER, web_role: 'none' as const }],
    ['a janitor previewing as a member', { id: 'staff-1', web_role: 'janitor' as const, previewing: true }],
  ])('is refused for %s, and the database is never touched', async (_who, who) => {
    viewer = who
    expect(refused(await act())).toBe(true)
    expect(touched()).toEqual([])
    expect(latestFirmware).not.toHaveBeenCalled()
    expect(fetchFirmwareApp).not.toHaveBeenCalled()
    expect(searchTagTargets).not.toHaveBeenCalled()
  })

  it('works for staff, then is refused once that staff role is removed', async () => {
    const staffer: NonNullable<typeof viewer> = { id: 'staff-1', web_role: 'admin' }
    viewer = staffer
    expect(refused(await act())).toBe(false)
    calls = []
    rpc.mockClear()
    latestFirmware.mockClear()
    fetchFirmwareApp.mockClear()
    staffer.web_role = 'none' // the role is removed; the console is still open in their browser
    expect(refused(await act())).toBe(true)
    expect(touched()).toEqual([])
    expect(latestFirmware).not.toHaveBeenCalled()
    expect(fetchFirmwareApp).not.toHaveBeenCalled()
  })
})

describe('the polls the console leaves running', () => {
  // These answer "nothing yet" either way, so the proof is that a refused caller reads nothing.
  it.each([
    ['a member', { id: 'p-local', web_role: 'none' as const }],
    ['the Space owner', { id: OWNER, web_role: 'none' as const }],
  ])('read no check-in, tap or tag list for %s', async (_who, who) => {
    viewer = who
    const since = new Date(0).toISOString()
    expect(await tags.checkPlacardTap(NODE, since)).toEqual({ data: null })
    expect(await tags.checkTagScan(CARD, since)).toEqual({ data: null })
    expect(await tags.readSpaceTags(SPACE)).toEqual({ data: [] })
    expect(touched()).toEqual([])
  })
})

describe('the Space owner keeps the owner side, and only that', () => {
  it('registers a scanner for their own Space through the owner action', async () => {
    viewer = { id: OWNER, web_role: 'none' }
    expect(refused(await actions.registerScanner(SPACE, 'Front counter'))).toBe(false)
    expect(touched()).toContain('scanner_devices.insert')
  })

  it('a member who is not on the Space cannot use the owner action either', async () => {
    viewer = { id: 'p-local', web_role: 'none' }
    expect(refused(await actions.registerScanner(SPACE, 'Front counter'))).toBe(true)
    expect(touched()).toEqual([])
  })
})

describe('the customer kit stays a proposal', () => {
  const root = join(__dirname, '..', '..')
  const sources = (tops: string[]) => {
    const out: [string, string][] = []
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name)
        if (e.isDirectory()) walk(p)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push([p.slice(root.length + 1), readFileSync(p, 'utf8')])
      }
    }
    tops.forEach((t) => walk(join(root, t)))
    return out
  }

  it('one page mounts the console, and it asks for platform staff before anything else', () => {
    const mounts = sources(['app', 'components']).filter(([, src]) => /<CyberUnicornConsole\b/.test(src)).map(([p]) => p)
    expect(mounts).toEqual(['app/(main)/admin/cyberunicorn/page.tsx'])
    const page = readFileSync(join(root, mounts[0]), 'utf8')
    const body = page.slice(page.indexOf('export default async function'))
    expect(body.indexOf("await requireAdmin('admin')")).toBeGreaterThan(-1)
    expect(body.indexOf("await requireAdmin('admin')")).toBeLessThan(body.indexOf('listBadgeRequests('))
  })

  it('only the console talks to a USB device', () => {
    // lib/device is the wire itself. Anything else that opens a serial port or sends a board command
    // would be a second programming surface.
    const users = sources(['app', 'components', 'lib'])
      .filter(([p]) => !p.startsWith('lib/device/'))
      .filter(([, src]) => /@\/lib\/device\/(web-serial|client|flasher|relay-transport)'/.test(src) || /navigator\.serial|requestPort\(/.test(src))
      .map(([p]) => p)
    expect(users).toEqual(['components/spaces/loyalty/cyberunicorn-console.tsx'])
  })
})
