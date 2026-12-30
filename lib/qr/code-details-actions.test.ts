import { beforeEach, describe, expect, it, vi } from 'vitest'
import { scheduleDestination, clearDestinationSchedule, readCodeDetails, retargetSpaceCode } from './code-details-actions'
import { appShortLinkUrl, shortLinkUrl } from './links'

const switchCall = vi.hoisted(()=>vi.fn())
vi.mock('@/lib/pricing/space-allowance',()=>({spaceAllowanceVerdict: async()=>({enforced:true,allowance:1})}))
let caller: string | null
let allowed: boolean
let seatActive: boolean
let revokeAfterRead: boolean
let spaceStatus: string
let row: Record<string, unknown>
let writes: Record<string, unknown>[]
let scans: string[]
let countError: boolean
let editDuringSave: Record<string, unknown> | null

vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => caller, getCallerProfile: async () => caller ? { id: caller } : null }))
vi.mock('@/lib/spaces/store', () => ({
  loadRootSpaceId: async () => 'root',
  getSpaceById: async (id: string) => ({ id, status: spaceStatus, ownerProfileId: 'studio-owner' }),
}))
vi.mock('@/lib/spaces/membership', async orig => ({
  ...await orig<typeof import('@/lib/spaces/membership')>(),
  readSpaceMembershipFresh: async (id: string, actor: string) => {
    const active = id === 'studio' && actor === 'owner' && seatActive
    if (revokeAfterRead) seatActive = false
    return active ? { role: 'admin', status: 'active' } : null
  },
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => allowed }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc:switchCall,
    from(table: string) {
      const filters: Record<string, unknown> = {}
      let patch: Record<string, unknown> | null = null
      return {
        select(col: string, options?: unknown) {
          if (table === 'qr_scans') {
            expect(col).toBe('id')
            expect(options).toEqual({ count: 'exact', head: true })
          }
          return this
        },
        update(data: Record<string, unknown>) {
          if (editDuringSave) Object.assign(row, editDuringSave)
          patch = data
          return this
        },
        eq(key: string, value: string) {
          filters[key] = value
          if (table === 'qr_scans' && key === 'medium') {
            expect(filters.qr_code_id).toBe('code')
            scans.push(value)
            if (countError && value === 'nfc') return { error: {}, count: null }
            return { count: value === 'qr' ? 1728 : 0, error: null }
          }
          return this
        },
        is(key: string, value: null) { filters[key] = value; return this },
        async maybeSingle() {
          if (Object.keys(filters).some(k => row[k] !== filters[k])) return { data: null }
          if (patch) {
            writes.push(patch)
            Object.assign(row, patch)
          }
          return { data: { ...row } }
        },
      }
    },
  }),
}))

beforeEach(() => {
  switchCall.mockReset()
  caller = 'owner'
  allowed = true
  spaceStatus = 'active'
  seatActive = true
  revokeAfterRead = false
  countError = false
  editDuringSave = null
  writes = []
  scans = []
  row = {
    id: 'code', slug: 'stable', owner_profile_id: 'owner', space_id: 'studio', active: true,
    purpose: null, splash: null, template_id: null, campaign_id: null, source_tag: null, switch_at: null,
    alt_target_url: null, page_path: null, partner_id: null, destination_type: 'url', target_url: '/old', updated_at: 'v1',
  }
})

describe('Code details and destination editor', () => {
  it('counts both media independently without the default result page limit', async () => {
    expect(await readCodeDetails('code')).toEqual({ data: {
      printLink: shortLinkUrl('stable'), tagLink: appShortLinkUrl('stable') + '?m=nfc',
      active: true, qr: 1728, nfc: 0, redirect: { target: '/old', version: '/old' },
    } })
  })
  it('does not substitute a zero or hide working QR tools on a count failure', async () => {
    countError = true
    expect(await readCodeDetails('code')).toMatchObject({ data: { qr: 1728, nfc: null } })
  })
  it('keeps both physical links and prior activity after changing a destination', async () => {
    const original = await readCodeDetails('code')
    expect(await retargetSpaceCode('code', ' https://example.org/new ', '/old')).toEqual({ data: undefined })
    expect(writes).toEqual([{ target_url: 'https://example.org/new', updated_at: expect.any(String) }])
    if (!('data' in original)) throw Error('Missing code')
    expect(await readCodeDetails('code')).toMatchObject({
      data: { ...original.data, redirect: { target: 'https://example.org/new' } },
    })
  })
  it('requires authorization for the current Space even for the original creator', async () => {
    for (const [user, space, enabled] of [[null, 'studio', true], ['owner', 'other', true], ['owner', 'studio', false], ['other', 'root', true]] as const) {
      caller = user
      row.space_id = space
      allowed = enabled
      expect(await readCodeDetails('code')).toHaveProperty('error')
      expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
    }
    expect(scans).toEqual([])
    expect(writes).toEqual([])
  })
  it.each([null, 'root'])('reads personal analytics but keeps personal editing separate (%s)', async (id) => {
    row.space_id = id
    expect(await readCodeDetails('code')).toMatchObject({ data: { redirect: null, qr: 1728 } })
    expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
  })
  it.each(['campaign_id', 'switch_at', 'purpose', 'template_id', 'source_tag', 'splash', 'page_path', 'destination_type'])('leaves managed %s flows alone', async (key) => {
    row[key] = 'configured'
    expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
    expect(writes).toEqual([])
  })
  it('declines stale updates both before and during saving', async () => {
    expect(await retargetSpaceCode('code', '/new', '/older')).toHaveProperty('error')
    editDuringSave = { target_url: '/someone-else' }
    expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
    expect(writes).toEqual([])
  })
  it('saves while people are scanning: a scan moves updated_at, not the destination', async () => {
    const opened = await readCodeDetails('code')
    row.updated_at = 'moved by a scan'
    editDuringSave = { updated_at: 'moved by another scan' }
    if (!('data' in opened)) throw Error('Missing code')
    expect(await retargetSpaceCode('code', '/new', opened.data.redirect!.version)).toEqual({ data: undefined })
    expect(row.target_url).toBe('/new')
  })
  it.each(['switch_at', 'campaign_id', 'source_tag', 'template_id', 'alt_target_url', 'page_path', 'partner_id', 'purpose', 'splash'])(
    'does not overwrite a code that gained %s while saving', async (key) => {
      editDuringSave = { [key]: 'added' }
      expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
      expect(row.target_url).toBe('/old')
    })
  it('rejects non-web destinations and circular redirects', async () => {
    for (const dest of ['', 'bad destination', 'data:text/plain,invalid', '/q/stable?m=nfc', shortLinkUrl('stable')]) {
      expect(await retargetSpaceCode('code', dest, '/old')).toHaveProperty('error')
    }
    expect(writes).toEqual([])
  })
})


it('refuses a revoked editor who originally created the code', async () => {
  expect(await readCodeDetails('code')).toHaveProperty('data')
  seatActive = false
  scans = []
  expect(await readCodeDetails('code')).toHaveProperty('error')
  expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
  expect(writes).toEqual([])
  expect(scans).toEqual([])
})
it('allows a direct owner with no seat until suspension', async () => {
  caller = 'studio-owner'
  expect(await readCodeDetails('code')).toHaveProperty('data')
  spaceStatus = 'suspended'
  expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
  expect(writes).toEqual([])
})

it('fails closed when an editor loses their seat during destination validation', async () => {
  revokeAfterRead = true
  expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
  expect(row.target_url).toBe('/old')
  expect(writes).toEqual([])
})

it('never retargets a replacement slug, even if its current destination still matches', async () => {
  editDuringSave = { slug: 'replacement' }
  expect(await retargetSpaceCode('code', '/new', '/old')).toHaveProperty('error')
  expect(row.target_url).toBe('/old')
  expect(writes).toEqual([])
})

describe('Space-managed scheduled switches',()=>{
  const future = new Date(Date.now()+3600000).toISOString()
  const token = '01234567-89ab-cdef-0123-456789abcdef'
  it('preserves the date and effective cap and never falls back to an immediate write',async()=>{
    switchCall.mockResolvedValueOnce({data:'full'}).mockResolvedValueOnce({data:'ok'})
    expect(await scheduleDestination('code','/old','/new',future)).toHaveProperty('error')
    expect(await scheduleDestination('code','/old','/new',future)).toHaveProperty('data')
    expect(switchCall).toHaveBeenCalledWith('space_qr_switch',expect.objectContaining({
      _space:'studio',_actor:'owner',_slug:'stable',_op:'schedule',_cap:1,_at:future,_after:'/new',
    }))
    expect(writes).toEqual([])
  })
  it('refuses self-links, unsafe schemes, invalid dates, stale versions and removed editors',async()=>{
    for(const value of ['javascript:alert(1)', '//other.example','/old',shortLinkUrl('stable')])
      expect(await scheduleDestination('code','/old',value,future)).toHaveProperty('error')
    for(const value of ['2000-01-01T00:00:00.000Z','bad date'])
      expect(await scheduleDestination('code','/old','/new',value)).toHaveProperty('error')
    expect(await scheduleDestination('code','/other','/new',future)).toHaveProperty('error')
    revokeAfterRead=true
    expect(await scheduleDestination('code','/old','/new',future)).toHaveProperty('error')
    expect(await clearDestinationSchedule('code',token)).toHaveProperty('error')
    expect(switchCall).not.toHaveBeenCalled()
  })
  it('only returns a matching schedule and requires its version to clear it',async()=>{
    Object.assign(row,{switch_at:future,alt_target_url:'/next'})
    switchCall.mockResolvedValueOnce({data:'stale'}).mockResolvedValueOnce({data:token})
      .mockResolvedValueOnce({data:'ok'})
    expect((await readCodeDetails('code'))).not.toHaveProperty('data.schedule')
    expect((await readCodeDetails('code'))).toMatchObject({data:{redirect:null,schedule:{
      from:'/old',to:'/next',at:future,version:token,
    }}})
    expect(await clearDestinationSchedule('code',token)).toHaveProperty('data')
    expect(switchCall).toHaveBeenLastCalledWith('space_qr_switch',expect.objectContaining({_op:'clear',_version:token}))
  })
})
