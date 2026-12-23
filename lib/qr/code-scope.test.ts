import { beforeEach, describe, expect, it, vi } from 'vitest'

// A Space code keeps the person who made it in owner_profile_id and created_by, for scan credit, after
// they leave. Every door that trusts those columns has to refuse it. Called directly, as a browser could.
const ctx = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  root: 'root' as string | null,
  writes: [] as string[],
  operator: { profileId: 'maker', role: 'host', webRole: 'none', staffRole: null as string | null },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => 'maker',
  getCallerProfile: async () => ({ id: 'maker', community_role: 'host', webRole: 'none' }),
}))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: async () => ctx.operator }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => ctx.root }))
vi.mock('@/lib/elements/qr-studio', () => ({ resolveQrStudio: async () => ({}) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      let write = ''
      const q = {
        select: () => q,
        update: () => { write = 'update'; return q },
        delete: () => { write = 'delete'; return q },
        eq() { if (write) { ctx.writes.push(write); return Promise.resolve({ error: null }) } return q },
        maybeSingle: async () => ({ data: ctx.row, error: null }),
      }
      return q
    },
  }),
}))

import { deleteMarketingCode, updateMarketingCode, updateMyCodeStyle } from '@/app/(main)/codes/actions'
import { deleteEntryPoint, updateEntryPoint } from '@/app/(main)/entry-points/actions'
import { deletePageQr, setLinkActive, updateLink } from '@/app/(main)/admin/qr/link-actions'
import { deleteMarketingCodeAdmin, setMarketingActive, updateMarketingCodeAdmin } from '@/app/(main)/admin/qr/marketing-actions'
import { DEFAULT_STYLE } from './style'

const style = DEFAULT_STYLE
const link = {
  title: 'Door', destination_type: 'url' as const, target_url: 'https://example.test', node_id: null, circle_id: null,
  event_id: null, switch_at: null, alt_target_url: null, slug: null, partner_id: null, valid_until: null, source_tag: null, style,
}
const entry = { templateId: 'event', title: 'Door', destination: '/events/moon' }
const member = {
  updateMarketingCode: () => updateMarketingCode('code', { title: 'Door', path: '/events/moon', style }),
  deleteMarketingCode: () => deleteMarketingCode('code'),
  updateMyCodeStyle: () => updateMyCodeStyle('code', style),
  deleteEntryPoint: () => deleteEntryPoint('code'),
}
const operator = {
  updateLink: () => updateLink('code', link),
  setLinkActive: () => setLinkActive('code', false),
  deletePageQr: () => deletePageQr('code'),
  updateMarketingCodeAdmin: () => updateMarketingCodeAdmin('code', { title: 'Door', style }),
  setMarketingActive: () => setMarketingActive('code', false),
  deleteMarketingCodeAdmin: () => deleteMarketingCodeAdmin('code'),
}

beforeEach(() => {
  ctx.row = { space_id: 'studio', owner_profile_id: 'maker', created_by: 'maker', purpose: null }
  ctx.root = 'root'
  ctx.writes = []
  ctx.operator = { profileId: 'maker', role: 'host', webRole: 'none', staffRole: null }
})

describe('a person who made a Space code but no longer has a role there', () => {
  it.each(Object.entries(member))('cannot change it through %s', async (_name, act) => {
    expect(await act()).toHaveProperty('error')
    expect(ctx.writes).toEqual([])
  })
  it('cannot retarget it as an entry point', async () => {
    expect(await updateEntryPoint('code', entry)).toEqual({ error: 'That isn’t your entry point.' })
    expect(ctx.writes).toEqual([])
    ctx.row!.space_id = 'root'
    expect(await updateEntryPoint('code', entry)).toEqual({ data: undefined })
    expect(ctx.writes).toEqual(['update'])
  })
  it.each(Object.entries(member))('still manages a personal code through %s', async (_name, act) => {
    for (const lane of [null, 'root']) {
      ctx.row!.space_id = lane
      ctx.writes = []
      expect(await act()).not.toHaveProperty('error')
      expect(ctx.writes).toHaveLength(1)
    }
  })
  it('is refused when the root Space cannot be read', async () => {
    ctx.root = null
    ctx.row!.space_id = 'root'
    expect(await member.updateMarketingCode()).toHaveProperty('error')
  })
})

describe('the platform studio actions', () => {
  it.each(Object.entries(operator))('%s refuses a community host on a Space code', async (_name, act) => {
    expect(await act()).toHaveProperty('error')
    expect(ctx.writes).toEqual([])
  })
  it.each(Object.entries(operator))('%s still works for a host on a platform code and for staff on any', async (_name, act) => {
    ctx.row!.space_id = 'root'
    expect(await act()).not.toHaveProperty('error')
    ctx.row!.space_id = 'studio'
    ctx.operator.webRole = 'admin'
    expect(await act()).not.toHaveProperty('error')
    ctx.operator = { ...ctx.operator, webRole: 'none', staffRole: 'operations' }
    expect(await act()).not.toHaveProperty('error')
    expect(ctx.writes).toHaveLength(3)
  })
})
