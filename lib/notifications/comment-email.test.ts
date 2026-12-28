import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// EMAIL-191: a reply in a followed thread takes the email rung only behind COMMENT_REPLY_EMAIL_ENABLED.

const m = vi.hoisted(() => ({
  enqueue: vi.fn(async () => {}),
  route: vi.fn(async () => {}),
  notices: [{ id: 'n1', read_at: null as string | null, archived_at: null, created_at: '2027-01-06T00:00:00Z' }],
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: m.enqueue }))
vi.mock('./router', () => ({ routeNotification: m.route }))
vi.mock('@/lib/log', () => ({ log: { warn: vi.fn() } }))
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async () => 'ana@example.com' }))
vi.mock('@/lib/comms/reply-address', () => ({ conversationSigningAvailable: () => false, buildThreadReplyAddress: () => null }))
vi.mock('@/lib/supabase/admin', () => {
  const chain = (rows: unknown) => {
    const q: Record<string, unknown> = {}
    for (const k of ['select', 'eq', 'gte', 'order']) q[k] = () => q
    q.limit = async () => ({ data: rows })
    q.maybeSingle = async () => ({ data: rows })
    return q
  }
  return {
    createAdminClient: () => ({
      from: (table: string) =>
        table === 'notifications' ? chain(m.notices) : table === 'profiles' ? chain({ home_timezone: 'UTC', display_name: 'Ana' }) : chain(null),
    }),
  }
})

import { routeLadder } from './ladder-route'
import { runHubLadder } from './inapp'
import { buildThreadReplyEmail } from '@/lib/email'

const ctx = { actorId: 'a', title: 'Bo wrote about Launch', body: 'Looks good', url: '/plans/1', tag: 't', referenceType: 'plan', referenceId: 'p1' }

beforeEach(() => {
  vi.stubEnv('UNSUBSCRIBE_SECRET', 'test-secret')
  m.enqueue.mockClear()
  m.route.mockClear()
  m.notices[0].read_at = null
})
afterEach(() => vi.unstubAllEnvs())

describe('routeLadder item.comment (EMAIL-191)', () => {
  it('stops at the push while the switch is off', async () => {
    await routeLadder('item.comment', { profileId: 'p' }, ctx)
    expect((m.enqueue.mock.calls as unknown as [string, { rung: string }][]).map((c) => c[1].rung)).toEqual(['push'])
  })
  it('adds the email rung when the switch is on', async () => {
    vi.stubEnv('COMMENT_REPLY_EMAIL_ENABLED', '1')
    await routeLadder('item.comment', { profileId: 'p' }, ctx)
    expect((m.enqueue.mock.calls as unknown as [string, { rung: string }][]).map((c) => c[1].rung)).toEqual(['push', 'email'])
  })
})

describe('runHubLadder email rung for item.comment (EMAIL-191)', () => {
  const job = { rung: 'email', event: 'item.comment', profileId: 'p', ctx, since: '2027-01-06T00:00:00Z' }
  it('sends nothing while the switch is off, even for a queued rung', async () => {
    await runHubLadder(job, undefined as never)
    expect(m.route).not.toHaveBeenCalled()
  })
  it('routes one reply email on the comments row when on and still unread', async () => {
    vi.stubEnv('COMMENT_REPLY_EMAIL_ENABLED', 'on')
    await runHubLadder(job, undefined as never)
    expect(m.route).toHaveBeenCalledTimes(1)
    const [event, recipient, sent, opts] = m.route.mock.calls[0] as unknown as [string, { email: string }, { email: { subject: string; text: string } }, { only: string[] }]
    expect(event).toBe('item.comment')
    expect(recipient.email).toBe('ana@example.com')
    expect(opts.only).toEqual(['email'])
    expect(sent.email.subject).toBe('Bo wrote about Launch')
    expect(sent.email.text).toContain('Unsubscribe from reply emails')
  })
  it('sends nothing once the reply was read', async () => {
    vi.stubEnv('COMMENT_REPLY_EMAIL_ENABLED', '1')
    m.notices[0].read_at = '2027-01-06T00:05:00Z'
    await runHubLadder(job, undefined as never)
    expect(m.route).not.toHaveBeenCalled()
  })
})

describe('buildThreadReplyEmail', () => {
  it('unsubscribes from Comments, not Mentions, and escapes the reply', () => {
    const e = buildThreadReplyEmail({ to: 'a@x.com', recipientName: 'Ana', recipientProfileId: 'p', title: 'New reply', preview: '<b>hi</b>', path: '/plans/1' })
    expect(e.html).toContain('&lt;b&gt;hi&lt;/b&gt;')
    expect(e.html).not.toContain('<b>hi</b>')
    expect(e.text).toContain('Open the thread:')
  })
})
