import { expect, it, vi } from 'vitest'
import { getSpaceContactEngagement } from '@/lib/spaces/email-analytics'

const m = vi.hoisted(() => ({ read: vi.fn(), allowed: true }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'operator', webRole: 'none' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: m.allowed }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: m.read }) }))

it('deduplicates contact opens and clicks per send, filters to the Space and refuses revoked access', async () => {
  const email = 'member@example.test'
  const records: Record<string, Record<string, string>[]> = {
    outreach_sends: [
      { space_id: 'studio', email, status: 'delivered' }, { space_id: 'studio', email, status: 'suppressed' },
      { space_id: 'other', email, status: 'delivered' },
    ],
    space_email_events: [
      ...['open', 'open', 'click', 'click'].map(kind => ({ space_id: 'studio', contact_email: email, kind, send_id: 'first' })),
      { space_id: 'other', contact_email: email, kind: 'open', send_id: 'second' },
    ],
  }
  m.read.mockImplementation((table: string) => {
    let rows = records[table]!
    const query = {
      select: () => query,
      eq: (key: string, value: string) => { rows = rows.filter(row => row[key] === value); return query },
      in: async (key: string, values: string[]) => ({ data: rows.filter(row => values.includes(row[key]!)) }),
    }
    return query
  })
  const engagement = await getSpaceContactEngagement('studio', [email, email.toUpperCase(), 'none@example.test'])
  expect(engagement.size).toBe(2)
  expect(engagement.get(email)).toEqual({ sent: 1, opened: 1, clicked: 1, replied: 0 })
  expect(engagement.get('none@example.test')).toEqual({ sent: 0, opened: 0, clicked: 0, replied: 0 })
  m.allowed = false
  m.read.mockClear()
  expect((await getSpaceContactEngagement('studio', [email])).size).toBe(0)
  expect(m.read).not.toHaveBeenCalled()
})
