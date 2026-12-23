import { beforeEach, expect, it, vi } from 'vitest'
import { addSpaceCodeBatch } from './code-batch-actions'
import { parseCodeRows, exportCodeList, readFolders, validDestination, pointsToCode } from './code-batch'
import { appShortLinkUrl } from './links'
import type { SpaceCode } from './space-codes'

const ctx = vi.hoisted(() => ({
  mayEdit: true, status: 'active', owner: 'owner', limit: vi.fn(), rpc: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'owner', getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, status: ctx.status, ownerProfileId: ctx.mayEdit ? ctx.owner : 'other' }) }))
vi.mock('@/lib/spaces/membership', async orig => ({
  ...await orig<typeof import('@/lib/spaces/membership')>(),
  readSpaceMembershipFresh: async () => ctx.mayEdit ? { status: 'active', role: 'editor' } : null,
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('./space-codes', () => ({ spaceCodeLimit: ctx.limit }))
vi.mock('./codes', () => ({ isValidTargetUrl: () => true }))
// The database half (the lock, the count, the replay) is proven on Postgres in
// test/local-db/qr_codes_quota.py. These cases cover what the action sends and how it reads each answer.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: ctx.rpc }) }))

const seed = '8765432187654321'
const text = 'Title,URL\n"Door, west",/west\nShop\thttps://example.org/shop'
const answer = (data: unknown, error: unknown = null) => ctx.rpc.mockResolvedValueOnce({ data, error })
beforeEach(() => {
  vi.resetAllMocks()
  ctx.limit.mockResolvedValue(5)
  ctx.mayEdit = true
  ctx.owner = 'owner'
  ctx.status = 'active'
})

it('accepts pasted columns and quoted CSV, reports repeats and stops oversized batches', () => {
  expect(parseCodeRows(text)).toEqual({ rows: [
    { title: 'Door, west', targetUrl: '/west' },
    { title: 'Shop', targetUrl: 'https://example.org/shop' },
  ], errors: [] })
  expect(parseCodeRows('Shop | /one\nshop | /one').errors[0]).toMatch(/Line 2/)
  expect(parseCodeRows(Array.from({length: 26}, (_, i) => 'Shop ' + i + ',/one').join('\n')).errors[0]).toMatch(/25/)
})
it.each(['//bad.example', 'ftp://bad.example', '/\\bad.example', 'https://user@example.org', 'javascript:alert(0)'])('rejects %s', url => {
  expect(validDestination(url)).toBe(false)
})
it('keeps exported NFC links and protects text cells when opened in a spreadsheet', () => {
  const folders = readFolders('{"one":"+Orders","bad":false}')
  expect(folders).toEqual({one: '+Orders'})
  const csv = exportCodeList([{ id: 'one', slug: 'test', title: '=1+2', active: true, scanCount: 0 } as SpaceCode], folders)
  expect(csv).toContain('"\'=1+2","\'+Orders"')
  expect(csv).toContain('nfc')
  expect(readFolders('garbage')).toEqual({})
})
it('sends the whole batch, scoped and capped, in one call and returns the original IDs on a retry', async () => {
  answer({ status: 'created', ids: ['id0', 'id1'] })
  answer({ status: 'replayed', ids: ['id0', 'id1'] })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ data: ['id0', 'id1'] })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ data: ['id0', 'id1'] })
  expect(ctx.limit).toHaveBeenCalledWith('sp', 'owner')
  expect(ctx.rpc.mock.calls[0]).toEqual(['qr_codes_create_within_cap', {
    _space: 'sp', _owner: 'owner', _cap: 5, _codes: [
      { slug: seed + '-1', title: 'Door, west', target_url: '/west' },
      { slug: seed + '-2', title: 'Shop', target_url: 'https://example.org/shop' },
    ],
  }])
  expect(ctx.rpc.mock.calls[1]).toEqual(ctx.rpc.mock.calls[0])
})
it('reports a full quota, a changed list and an unreadable answer without claiming success', async () => {
  answer({ status: 'over_cap', used: 4 })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ error: expect.stringContaining('allowance') })
  answer({ status: 'slug_taken' })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ error: expect.stringContaining('already exist') })
  answer({ status: 'created', ids: ['only-one'] })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ error: expect.stringContaining('Retry') })
  answer(null, { code: 'PGRST202', message: 'Could not find the function' })
  expect(await addSpaceCodeBatch('sp', text, seed)).toEqual({ error: expect.stringContaining('Retry') })
  expect(ctx.rpc).toHaveBeenCalledTimes(4)
})
it('rejects cross-linked batches and unauthorized edits', async () => {
  expect(await addSpaceCodeBatch('sp', 'Door,' + appShortLinkUrl(seed + '-1'), seed)).toHaveProperty('error')
  ctx.mayEdit = false
  expect(await addSpaceCodeBatch('sp', text, seed)).toHaveProperty('error')
  expect(ctx.rpc).not.toHaveBeenCalled()
})

it('compares encoded path characters and ignores tracking parameters on a link back to the same code', () => {
  expect(pointsToCode('/q/%77est/?m=nfc', 'west')).toBe(true)
  expect(pointsToCode('/q/western', 'west')).toBe(false)
})

it('rechecks an editor seat after the quota read and before creating any links', async () => {
  ctx.owner = 'other'
  ctx.limit.mockImplementationOnce(async () => { ctx.mayEdit = false; return 5 })
  expect(await addSpaceCodeBatch('sp', text, seed)).toHaveProperty('error')
  expect(ctx.limit).toHaveBeenCalled()
  expect(ctx.rpc).not.toHaveBeenCalled()
})
it('blocks the owner on a suspended Space', async () => {
  ctx.status = 'suspended'
  expect(await addSpaceCodeBatch('sp', text, seed)).toHaveProperty('error')
  expect(ctx.rpc).not.toHaveBeenCalled()
})
