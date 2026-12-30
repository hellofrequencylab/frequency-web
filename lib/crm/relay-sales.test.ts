import { beforeEach, it, expect, vi } from 'vitest'
import { guestInquiries } from './relay-sales'
import { createSpaceDeal } from './stages'
import { readPipelineDeals } from './pipeline'
import { createDealForCapturedLead } from './lead-deal'
import { inquiryDealId } from './relay-sales-key'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>, permissions: new Set<string>(), reads: [] as string[],
  broken: false, status: 'active',
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'here', slug: 'demo', status: h.status, type: 'business' }),
}))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: true }),
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/function-access', () => ({
  spaceFunctionAccessLive: async (_: unknown, name: string) => h.permissions.has(name),
}))
vi.mock('@/lib/crm/client-plan', () => ({ openClientPlanForDeal: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      h.reads.push(table)
      let rows = [...h.db[table]]
      let inserted: Row | null = null
      let duplicate = false
      const query = {
        select() { return query },
        eq(k: string, v: unknown) { rows = rows.filter(r => r[k] === v); return query },
        is(k: string, v: unknown) { return query.eq(k, v) },
        not(k: string) { rows = rows.filter(r => r[k] != null); return query },
        in(k: string, v: unknown[]) { rows = rows.filter(r => v.includes(r[k])); return query },
        order() { return query },
        gt(k: string, v: string) { rows = rows.filter(r => String(r[k]) > v); return query },
        limit(n: number) { rows = rows.slice(0, n); return query },
        insert(value: Row | Row[]) {
          const row = Array.isArray(value) ? value[0] : value
          duplicate = h.db[table].some(r => r.id === row.id)
          if (!duplicate) {
            h.db[table].push(row)
            inserted = row
          }
          return query
        },
        maybeSingle() {
          return duplicate ? { data: null, error: { code: '23505' } } : { data: inserted ?? rows[0], error: null }
        },
        get data() { return rows },
        get error() { return h.broken && rows.length === 3 ? { code: 'timeout' } : null },
      }
      return query
    },
  }),
}))

const thread = {
  space_id: 'here', kind: 'crm', subject_kind: 'contact', contact_id: null, member_profile_id: null,
  'metadata->>relay_source': 'concierge', 'metadata->>relay_inquiry': 'key', 'metadata->>contact_deleted': null,
  ref: 12, id: 'inquiry', external_email: 'private@example.test',
}
const input = { title: 'Inquiry #12', value: 73.5, stageId: 'new', inquiryThreadId: 'inquiry' }
beforeEach(() => {
  h.status = 'active'
  h.permissions = new Set(['crm', 'inbox'])
  h.reads.length = 0
  h.broken = false
  h.db = {
    comms_conversations: [
      thread, { ...thread, id: 'other', space_id: 'there' }, { ...thread, id: 'direct', kind: 'dm' },
      { ...thread, id: 'mail', 'metadata->>relay_inquiry': null },
      { ...thread, id: 'deleted', 'metadata->>contact_deleted': true },
      { ...thread, id: 'captured', contact_id: 'contact' },
    ],
    crm_deals: [], crm_stages: [{ space_id: 'here', kind: 'open', id: 'new' }], profiles: [],
  }
})

it('reads only explicit, undeleted guest inquiries and assigns a value once without adding a contact', async () => {
  const guest = await guestInquiries('here', 'demo')
  expect(guest).toEqual([{ threadId: 'inquiry', title: 'Inquiry #12', href: '/spaces/demo/crm/conversations?id=inquiry',
    dealId: inquiryDealId('here', null, 'inquiry') }])
  for (const id of ['other','direct','mail','deleted','captured']) {
    expect(await createSpaceDeal('demo', { ...input, inquiryThreadId: id })).toHaveProperty('error')
  }
  expect(h.db.crm_deals).toHaveLength(0)
  await Promise.all([createSpaceDeal('demo', input), createSpaceDeal('demo', input)])
  expect(h.db.crm_deals).toHaveLength(1)
  expect(h.db.crm_deals[0]).toMatchObject({ id: guest![0].dealId, value: 73.5, stage_id: 'new', space_id: 'here' })
  expect(h.reads).not.toContain('contacts')
  expect(JSON.stringify(h.db.crm_deals)).not.toContain('private@example.test')
})

it('checks both permissions, the Space and suspension on read and again on write', async () => {
  expect(await guestInquiries('there', 'demo')).toEqual([])
  for (const permission of ['crm','inbox']) {
    h.permissions.delete(permission)
    expect(await guestInquiries('here', 'demo')).toEqual([])
    expect(await createSpaceDeal('demo', input)).toHaveProperty('error')
    h.permissions.add(permission)
  }
  h.status = 'suspended'
  expect(await guestInquiries('here', 'demo')).toEqual([])
  expect(await createSpaceDeal('demo', input)).toHaveProperty('error')
  expect(h.reads).not.toContain('comms_conversations')
  expect(h.db.crm_deals).toEqual([])
})

it('reads every deal beyond the API cap and drops an incomplete snapshot', async () => {
  h.db.crm_deals = Array.from({ length: 1003 }, (_, i) => ({
    id: String(i).padStart(4, '0'), space_id: 'here', value: 1, stage_id: 'new',
  }))
  h.db.crm_deals.push({ id: 'extra', space_id: 'there', value: 100 })
  const rows = await readPipelineDeals('here')
  expect(new Set(rows?.map(r => r.id)).size).toBe(1003)
  expect(rows?.reduce((a, b) => a + b.value, 0)).toBe(1003)
  h.broken = true
  expect(await readPipelineDeals('here')).toBeNull()
})

it('deduplicates repeated contact submissions without overwriting the stage or price of a previous inquiry', async () => {
  const lead = { contactId: 'person', ownerId: 'owner', spaceId: 'here', inquiryId: 'key' }
  await createDealForCapturedLead(lead)
  expect(h.db.crm_deals).toHaveLength(1)
  Object.assign(h.db.crm_deals[0], { stage_id: 'talking', value: 11 })
  await createDealForCapturedLead(lead)
  await createDealForCapturedLead({ ...lead, inquiryId: 'another' })
  expect(h.db.crm_deals).toHaveLength(2)
  expect(h.db.crm_deals[0]).toMatchObject({ stage_id: 'talking', value: 11 })
  expect(h.db.crm_deals[1]).toMatchObject({ stage_id: 'new' })
})
