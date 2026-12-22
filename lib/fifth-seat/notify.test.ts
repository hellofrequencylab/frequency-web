import { beforeEach, describe, expect, it, vi } from 'vitest'

// The sender against the real words, with only the queue stood in for (LIVE-4602). The stand-in keeps one job
// per dedupe key and answers `enqueued: false` to a second one, the way the outbox does (lib/queue/outbox.ts
// `enqueue`). So "reserving twice sends one email" is read off what the queue was handed. Nothing is sent.

type QueueOptions = { lane?: string; dedupeKey?: string }

const queue = vi.hoisted(() => ({
  asked: 0,
  down: false,
  jobs: [] as { payload: Record<string, unknown>; opts: QueueOptions | undefined }[],
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/email', async (orig) => ({
  ...(await orig<typeof import('@/lib/email')>()),
  enqueueEmail: async (payload: Record<string, unknown>, opts?: QueueOptions) => {
    queue.asked += 1
    if (queue.down) throw new Error('outbox down')
    if (opts?.dedupeKey && queue.jobs.some((job) => job.opts?.dedupeKey === opts.dedupeKey)) return { enqueued: false }
    queue.jobs.push({ payload, opts })
    return { enqueued: true }
  },
}))

import { sendReservationEmail, type ReservationEmailInput } from './notify'

const ALEX: ReservationEmailInput = {
  profileId: '11111111-1111-4111-8111-111111111111',
  to: 'alex@example.test',
  name: 'Alex',
  inviteUrl: 'https://frequencylocal.com/fifth-seat?by=AAAAAAAAQACAAAAAAAAAAQ',
  inviteLive: true,
  inviterName: null,
}
const JORDAN: ReservationEmailInput = {
  ...ALEX,
  profileId: '22222222-2222-4222-8222-222222222222',
  to: 'jordan@example.test',
  name: 'Jordan',
  inviterName: 'Alex',
}

beforeEach(() => {
  queue.asked = 0
  queue.down = false
  queue.jobs = []
})

describe('sendReservationEmail', () => {
  it('queues the confirmation on the transactional lane, keyed to the person and nothing else', async () => {
    await expect(sendReservationEmail(ALEX)).resolves.toEqual({ queued: true })
    expect(queue.jobs).toHaveLength(1)
    const { payload, opts } = queue.jobs[0]
    expect(opts).toEqual({ lane: 'transactional', dedupeKey: `fifth-seat-reserved:${ALEX.profileId}` })
    expect(payload.to).toBe('alex@example.test')
    expect(payload.subject).toBe('Your seat is reserved: the Fifth Seat')
    expect(payload.text).toContain(`Your link: ${ALEX.inviteUrl}`)
    expect(payload.html).toContain(ALEX.inviteUrl)
    // The job carries the address and the words: no header, no tag, and not the person's id.
    expect(Object.keys(payload).sort()).toEqual(['html', 'subject', 'text', 'to'])
    expect(JSON.stringify(payload)).not.toContain(ALEX.profileId)
  })

  it('reserving twice sends one email: the second ask carries the same key and reports queued: false', async () => {
    await expect(sendReservationEmail(ALEX)).resolves.toEqual({ queued: true })
    // The same person again, as after letting the seat go and reserving again. Everything else may have
    // changed since (the address, the name, who invited, whether the link is live): the key is the person.
    const again = { ...ALEX, to: 'alex.second@example.test', name: 'Alex R', inviteLive: false, inviterName: 'Jordan' }
    await expect(sendReservationEmail(again)).resolves.toEqual({ queued: false })
    expect(queue.asked).toBe(2)
    expect(queue.jobs).toHaveLength(1)
    expect(queue.jobs[0].payload.to).toBe('alex@example.test')
  })

  it('gives two different people two different keys, so each gets their own email', async () => {
    await expect(sendReservationEmail(ALEX)).resolves.toEqual({ queued: true })
    await expect(sendReservationEmail(JORDAN)).resolves.toEqual({ queued: true })
    expect(queue.jobs.map((job) => job.opts?.dedupeKey)).toEqual([
      `fifth-seat-reserved:${ALEX.profileId}`,
      `fifth-seat-reserved:${JORDAN.profileId}`,
    ])
    expect(queue.jobs.map((job) => job.payload.to)).toEqual(['alex@example.test', 'jordan@example.test'])
    expect(queue.jobs[1].payload.text).toContain('Your seat is reserved. You are sitting next to Alex.')
  })

  it('queues nothing for an empty address', async () => {
    for (const to of ['', '   ']) {
      await expect(sendReservationEmail({ ...ALEX, to })).resolves.toEqual({ queued: false })
    }
    expect(queue.asked).toBe(0)
  })

  it('trims the address before it is queued', async () => {
    await sendReservationEmail({ ...ALEX, to: '  alex@example.test ' })
    expect(queue.jobs[0].payload.to).toBe('alex@example.test')
  })

  it('refuses a blank holder id, which would share one key between people', async () => {
    await expect(sendReservationEmail({ ...ALEX, profileId: '' })).rejects.toThrow(/holder/)
    expect(queue.asked).toBe(0)
  })

  it('lets a queue failure reach the caller, which logs it and keeps the seat', async () => {
    queue.down = true
    await expect(sendReservationEmail(ALEX)).rejects.toThrow('outbox down')
    expect(queue.jobs).toHaveLength(0)
  })
})
