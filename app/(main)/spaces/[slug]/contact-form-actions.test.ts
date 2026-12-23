import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runRelayAssignment, RELAY_ASSIGNMENT_KIND } from '@/lib/comms/relay-recovery'
import { submitContactForm } from './contact-form-actions'
import { conciergeAvailable, publishedQuestions } from '@/lib/concierge/published-questions'

const f = vi.hoisted(() => ({
  enqueue: vi.fn(), space: vi.fn(), lead: vi.fn(), rpc: vi.fn(), notify: vi.fn(), ack: vi.fn(), deal: vi.fn(),
}))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: f.enqueue }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/spaces/store', () => ({ getPublicSpaceBySlugOrThrow: f.space }))
vi.mock('@/lib/crm/lead-capture', () => ({ captureLead: f.lead }))
vi.mock('@/lib/crm/lead-deal', () => ({ createDealForCapturedLead: f.deal }))
vi.mock('@/lib/crm/lead-notify', () => ({ notifyOwnerOfContactLead: f.notify }))
vi.mock('@/lib/crm/contact-ack-io', () => ({ sendContactAck: f.ack }))
vi.mock('@/lib/auth', () => ({ getCachedUser: async () => null }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: f.rpc }) }))

const profileLayout = { rows: [{ id: 'r1', columns: 1, cells: [['faq', 'contactForm']] }] }
const space = { id: 'space-a', slug: 'sample-studio', name: 'Studio', status: 'active', type: 'business',
  ownerProfileId: 'owner-a', preferences: { profileLayout } }
const input = { slug: space.slug, company: '', email: 'Guest@example.test', name: 'Guest', phone: '',
  optIn: false, message: 'Parking?', inquiryId: '00000000-0000-4000-8000-000000000001' }
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'space-a')
  f.space.mockResolvedValue(space)
  f.lead.mockResolvedValue({ contactId: 'contact-a' })
  f.rpc.mockResolvedValue({ data: 'thread-a', error: null })
})
afterEach(() => { vi.unstubAllEnvs() })

it('requires exact allow-list membership and an explicitly shown FAQ on the public layout', () => {
  expect(conciergeAvailable(null)).toBe(false)
  expect(conciergeAvailable(space, '')).toBe(false)
  expect(conciergeAvailable(space, 'space-ab')).toBe(false)
  expect(conciergeAvailable({ ...space, status: 'archived' })).toBe(false)
  expect(conciergeAvailable({ ...space, preferences: { profileLayout: { ...profileLayout, hidden: ['faq'] } } })).toBe(false)
  expect(conciergeAvailable({ ...space, preferences: { profileLayout: { content: { faq: {} } } } })).toBe(false)
  expect(publishedQuestions(space, [{ question: 'Q', answer: 'A' }, { question: 'X', answer: '' }]))
    .toEqual([{ question: 'Q', answer: 'A' }])
})
it('routes an explicitly submitted question to its sealed contact with a stable retry identity and no marketing consent', async () => {
  const result = await submitContactForm(input)
  expect(result.ok).toBe(true)
  expect(JSON.stringify(result)).not.toContain('thread-a')
  expect(f.lead).toHaveBeenCalledWith(expect.objectContaining({ spaceId: space.id, optedIn: false }))
  expect(f.rpc).toHaveBeenCalledWith('intake_relay_inquiry', {
    p_space_id: space.id, p_contact_id: 'contact-a', p_inquiry_id: input.inquiryId, p_source: 'concierge',
    p_question: 'Parking?', p_email: 'guest@example.test',
  })
  expect(f.notify).toHaveBeenCalledTimes(1)
  expect(f.ack).toHaveBeenCalledTimes(1)
})
it('keeps honeypots, private Spaces, signups and non-pilot requests out of the queue', async () => {
  await submitContactForm({ ...input, company: 'bot' })
  f.space.mockResolvedValueOnce(null)
  await submitContactForm(input)
  expect(f.lead).not.toHaveBeenCalled()
  await submitContactForm({ ...input, message: '', optIn: true })
  f.space.mockResolvedValueOnce({ ...space, id: 'space-b' })
  await submitContactForm(input)
  expect(f.lead).toHaveBeenCalledTimes(2)
  expect(f.rpc).not.toHaveBeenCalled()
})

it('replays an ambiguous assignment without repeating capture, acknowledgment or owner notification', async () => {
  f.rpc.mockRejectedValueOnce(new Error('lost response'))
  expect(await submitContactForm(input)).toEqual({ ok: true, message: 'Thanks. Your message is on its way.' })
  expect(f.enqueue).toHaveBeenCalledTimes(1)
  const [kind, payload, options] = f.enqueue.mock.calls[0]
  expect(kind).toBe(RELAY_ASSIGNMENT_KIND)
  expect(options).toEqual({ dedupeKey: [kind, space.id, 'contact-a', input.inquiryId].join(':'), maxAttempts: 8 })
  expect(payload).not.toHaveProperty('optIn')
  f.rpc.mockResolvedValueOnce({ error: { code: 'offline' } })
  await expect(runRelayAssignment(payload)).rejects.toThrow('could not be confirmed')
  await runRelayAssignment(payload)
  await runRelayAssignment(payload)
  expect(f.rpc).toHaveBeenCalledTimes(4)
  for (const call of f.rpc.mock.calls) expect(call).toEqual(f.rpc.mock.calls[0])
  for (const fn of [f.lead, f.notify, f.ack, f.deal]) expect(fn).toHaveBeenCalledTimes(1)
})
it('holds replay for review on deactivation, missing fields or a changed tenant', async () => {
  f.rpc.mockResolvedValueOnce({ data: null })
  await submitContactForm(input)
  const payload = f.enqueue.mock.calls[0][1]
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'space-b')
  for (const job of [payload, {}, { ...payload, contactId: null }]) {
    await expect(runRelayAssignment(job)).rejects.toMatchObject({ terminalQueueFailure: true })
  }
  expect(f.rpc).toHaveBeenCalledTimes(1)
})
it('still notifies the owner when both assignment and retry storage are unavailable', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    f.rpc.mockRejectedValueOnce(new Error('offline'))
    f.enqueue.mockRejectedValueOnce(new Error('offline'))
    await submitContactForm(input)
    expect(f.notify).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Could not queue'), { spaceId: space.id })
    expect(JSON.stringify(log.mock.calls)).not.toContain(input.message)
  } finally {
    log.mockRestore()
  }
})
it('tells the sender when the Space could not be read, and still says nothing about a missing one', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  f.space.mockRejectedValueOnce(new Error('timeout'))
  expect(await submitContactForm(input)).toMatchObject({ ok: false, error: expect.stringContaining('did not send') })
  f.space.mockResolvedValueOnce(null)
  expect(await submitContactForm(input)).toMatchObject({ ok: true })
  expect(f.notify).not.toHaveBeenCalled()
  log.mockRestore()
})
