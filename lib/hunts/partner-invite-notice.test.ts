import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ invite: vi.fn(), blocked: vi.fn(), gate: vi.fn(), enqueue: vi.fn() }))
vi.mock('./partner-store', () => ({ loadInviteForNotice: m.invite }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: m.blocked }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: m.gate }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: m.enqueue }))

import { notificationHref } from '@/lib/notifications/href'
import { sendPartnerInviteNotice } from './partner-invite-notice'

const HUNT = '00000000-0000-4000-8000-000000000021'
const SPACE = '00000000-0000-4000-8000-000000000012'
const input = { huntId: HUNT, spaceSlug: 'sample-shop', actorId: 'organiser', now: '2026-12-22T10:15:00Z' }

beforeEach(() => {
  vi.resetAllMocks()
  m.invite.mockResolvedValue({ spaceId: SPACE, spaceName: 'Sample Shop', stewardId: 'steward', huntTitle: 'Harbor walk', organiserName: 'Olive' })
  m.blocked.mockResolvedValue(false)
  m.gate.mockResolvedValue({ allowed: true, reason: 'ok' })
  m.enqueue.mockResolvedValue({ enqueued: true })
})

describe('sendPartnerInviteNotice (LIVE-4612)', () => {
  it('queues the named steward a bell row and a push that open the invite', async () => {
    expect(await sendPartnerInviteNotice(input)).toBe(true)
    const [kind, row] = m.enqueue.mock.calls[0]
    expect(kind).toBe('inapp')
    expect(row).toMatchObject({ profileId: 'steward', actorId: 'organiser', type: 'partner_invite', body: 'invited Sample Shop to host a stop on Harbor walk. Accept or decline.' })
    expect(notificationHref({ type: row.type, reference_type: row.referenceType, reference_id: row.referenceId, actor: null } as never)).toBe(`/hunts/partners/${HUNT}`)
    expect(m.enqueue.mock.calls[1][1].payload.url).toBe(`/hunts/partners/${HUNT}/${SPACE}`)
    expect(m.gate).toHaveBeenCalledWith('steward', 'inapp', 'lifecycle', expect.objectContaining({ subject: { subjectType: 'space', subjectId: SPACE } }))
  })

  it('uses one key for a repeated press and a new one later', async () => {
    const key = async (now: string) => { m.enqueue.mockClear(); await sendPartnerInviteNotice({ ...input, now }); return m.enqueue.mock.calls[0][2].dedupeKey }
    expect(await key('2026-12-22T10:15:00Z')).toBe(await key('2026-12-22T10:16:00Z'))
    expect(await key('2026-12-22T10:15:00Z')).not.toBe(await key('2026-12-23T10:15:00Z'))
  })

  it.each([
    ['the steward has these notices off', () => m.gate.mockResolvedValue({ allowed: false, reason: 'pref_off' })],
    ['either person blocked the other', () => m.blocked.mockResolvedValue(true)],
    ['the invite is no longer open', () => m.invite.mockResolvedValue(null)],
    ['the queue is down', () => m.enqueue.mockRejectedValue(new Error('down'))],
  ])('answers not sent when %s', async (_why, arrange) => {
    arrange()
    expect(await sendPartnerInviteNotice(input)).toBe(false)
  })

  it('does not send a notice to the person who sent the invite', async () => {
    expect(await sendPartnerInviteNotice({ ...input, actorId: 'steward' })).toBe(false)
    expect(m.enqueue).not.toHaveBeenCalled()
  })
})
