import { beforeEach, expect, it, vi } from 'vitest'
import type { ContactImportRow } from './types'

type Row = Record<string, unknown> & { id: string }
const h = vi.hoisted(() => ({ rows: [] as Row[], wrote: new Set<string>(), fault: null as null | { code: string }, readFault: false,
  row: {} as Record<string, unknown>, patches: [] as Record<string, unknown>[], canEdit: true, removeOne: async (_id: string) => true }))
vi.mock('server-only', () => ({}))
// contacts as PostgreSQL treats them: one refused row refuses the whole statement, and reads are ranged.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => {
  const tests: ((row: Row) => boolean)[] = []
  let mode = 'read'; let max = 1000; let patch: Row | null = null
  const q = {
    select: () => q,
    delete: () => (mode = 'delete', q),
    update: (value: Row) => (mode = 'update', patch = value, q),
    eq: (key: string, value: unknown) => (tests.push(row => row[key] === value), q),
    in: (key: string, values: unknown[]) => (tests.push(row => values.includes(row[key])), q),
    gt: (key: string, value: string) => (tests.push(row => String(row[key]) > value), q),
    order: () => q, limit: (n: number) => (max = n, q),
    then: (resolve: (v: unknown) => unknown) => {
      const found = h.rows.filter(row => tests.every(test => test(row))).sort((a, b) => a.id < b.id ? -1 : 1)
      let out: { data: Row[] | null; error: unknown } = { data: found.slice(0, max), error: null }
      if (mode === 'read' && h.readFault) out = { data: null, error: { code: '57014' } }
      if (mode === 'update') found.forEach(row => Object.assign(row, patch))
      if (mode === 'delete') {
        if (h.fault) out = { data: null, error: h.fault }
        else if (found.some(row => h.wrote.has(row.id))) out = { data: null, error: { code: '23514', message: 'new row for relation "comms_messages" violates check constraint "comms_messages_author_present"' } }
        else h.rows = h.rows.filter(row => !found.includes(row))
      }
      return Promise.resolve(out).then(resolve)
    },
  }
  return q
} }) }))
vi.mock('@/lib/auth', () => ({ isPlatformStaff: async () => true }))
vi.mock('./store', () => ({
  getImport: async () => h.row, getRootSpaceId: async () => 'root', rememberCustomFields: async () => {},
  updateImport: async (_id: string, _by: string, patch: Record<string, unknown>) => { h.patches.push(patch); Object.assign(h.row, patch); return true },
}))
vi.mock('@/lib/connections/store', () => ({ createContact: vi.fn(), updateContact: vi.fn(), existingContactKeys: vi.fn(), listContactsForMerge: vi.fn(), deleteContact: (_o: string, id: string) => h.removeOne(id) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => ({ id: 'studio' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ role: 'admin' }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => h.canEdit }))
import { rollbackImport } from './commit'

const contact = (id: string, extra: Record<string, unknown> = {}): Row => ({ id, space_id: 'studio', source: 'import', 'meta->>import_batch': 'imp', consent_state: 'unknown', display_name: `Person ${id}`, email: `${id}@x.test`, ...extra })
const undo = () => rollbackImport('imp', 'me')
beforeEach(() => {
  h.rows = Array.from({ length: 450 }, (_, i) => contact('c' + String(i).padStart(3, '0')))
  h.wrote = new Set(); h.fault = null; h.readFault = false; h.patches = []; h.canEdit = true; h.removeOne = async () => true
  h.row = { id: 'imp', status: 'committed', targetKind: 'space', targetSpaceId: 'studio', rolledBackAt: null, createdIds: [] } satisfies Partial<ContactImportRow>
})

it('removes everyone else, names who stayed and why, and leaves the undo open', async () => {
  h.wrote = new Set(['c005', 'c301'])
  h.rows.push(contact('other-import', { 'meta->>import_batch': 'x' }), contact('other-space', { space_id: 'x' }), contact('edited', { consent_state: 'unsubscribed' }))
  expect(await undo()).toEqual({ data: { deleted: 448, kept: [
    { id: 'c005', name: 'Person c005', reason: expect.stringContaining('messages in your Inbox') },
    { id: 'c301', name: 'Person c301', reason: expect.stringContaining('messages in your Inbox') },
  ] } })
  expect(h.rows.map(row => row.id)).toEqual(['c005', 'c301', 'other-import', 'other-space', 'edited'])
  expect(h.row.rolledBackAt).toBeNull()

  expect(await undo()).toMatchObject({ data: { deleted: 0, kept: [{ id: 'c005' }, { id: 'c301' }] } })
  h.wrote.clear()
  expect(await undo()).toEqual({ data: { deleted: 2, kept: [] } })
  expect(h.row.rolledBackAt).toBeTruthy()
})
it('keeps the simple undo as it was, and a second one removes nothing', async () => {
  expect(await undo()).toEqual({ data: { deleted: 450, kept: [] } })
  expect(await undo()).toEqual({ data: { deleted: 0, kept: [] } })
})
it('says nobody was removed when the database is failing, instead of reporting an undo', async () => {
  h.fault = { code: '57014' }
  const res = await undo() as { data: { deleted: number; kept: { reason: string }[] } }
  expect(res.data.deleted).toBe(0)
  expect(res.data.kept).toHaveLength(450)
  expect(res.data.kept[0].reason).toContain('retry')
  h.readFault = true
  expect(await undo()).toHaveProperty('error')
  expect(h.row.rolledBackAt).toBeNull()
})
it('refuses someone without Sales Flow access and touches nothing', async () => {
  h.canEdit = false
  expect(await undo()).toHaveProperty('error')
  expect(h.rows).toHaveLength(450)
})
it('retries only the personal contacts that did not go', async () => {
  Object.assign(h.row, { targetKind: 'member', targetSpaceId: null, createdIds: ['a', 'b'] })
  h.removeOne = async id => id !== 'b'
  expect(await undo()).toMatchObject({ data: { deleted: 1, kept: [{ id: 'b' }] } })
  expect(h.row).toMatchObject({ createdIds: ['b'], rolledBackAt: null })
})
