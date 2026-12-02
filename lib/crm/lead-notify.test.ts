import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1382: a lead in a Space with no owner (the Frequency Space) tells its active team admins.

vi.mock('server-only', () => ({}))

const bells: Record<string, unknown>[] = []
const mails: { to: string }[] = []
let admins: { profile_id: string }[] = []

vi.mock('@/lib/email', () => ({
  enqueueEmail: async (m: { to: string }) => {
    mails.push(m)
  },
  emailButton: () => '',
  emailShell: () => '',
  EMAIL_P: '',
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const chain = (rows: unknown) => {
      const q: Record<string, unknown> = {}
      for (const k of ['select', 'eq', 'order']) q[k] = () => q
      q.limit = async () => ({ data: rows })
      q.maybeSingle = async () => ({ data: { display_name: 'Teammate', auth_user_id: 'auth-x' } })
      q.insert = async (row: Record<string, unknown>) => {
        bells.push(row)
        return { error: null }
      }
      return q
    }
    return {
      from: (t: string) => chain(t === 'space_members' ? admins : null),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: 'team@example.com' } } }) } },
    }
  },
}))

import { notifyOwnerOfContactLead } from './lead-notify'

const base = { spaceId: 'sp', spaceSlug: 'frequency', spaceName: 'Frequency', contactId: 'c1', fromName: 'Sam' }

beforeEach(() => {
  bells.length = 0
  mails.length = 0
  admins = []
})

describe('notifyOwnerOfContactLead recipients', () => {
  it('tells the owner alone when the Space has one', async () => {
    admins = [{ profile_id: 'a1' }, { profile_id: 'a2' }]
    await notifyOwnerOfContactLead({ ...base, ownerProfileId: 'owner' })
    expect(bells.map((b) => b.recipient_id)).toEqual(['owner'])
    expect(mails).toHaveLength(1)
  })

  it('tells every active team admin when the Space has no owner', async () => {
    admins = [{ profile_id: 'a1' }, { profile_id: 'a2' }, { profile_id: 'a1' }]
    const out = await notifyOwnerOfContactLead({ ...base, ownerProfileId: null })
    expect(bells.map((b) => b.recipient_id)).toEqual(['a1', 'a2'])
    expect(mails).toHaveLength(2)
    expect(out).toEqual({ belled: true, emailed: true })
  })

  it('stays a no-op with no owner and no admins', async () => {
    const out = await notifyOwnerOfContactLead({ ...base, ownerProfileId: null })
    expect(out).toEqual({ belled: false, emailed: false })
    expect(bells).toHaveLength(0)
  })

  it('a website signup tells the owner someone subscribed, not that they messaged (EMAIL-099)', async () => {
    await notifyOwnerOfContactLead({ ...base, ownerProfileId: 'owner', optedIn: true, signup: true })
    expect(bells[0]?.body).toBe('Sam subscribed through your website')
    const mail = mails[0] as unknown as { subject: string; text: string }
    expect(mail.subject).toBe('Sam subscribed to Frequency')
    expect(mail.text).toContain('just subscribed through the website for Frequency')
    expect(mail.text).not.toContain('They did not leave a message.')
  })
})
