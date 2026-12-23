import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runRelayAssignment, RELAY_ASSIGNMENT_KIND } from '@/lib/comms/relay-recovery'
import { submitContactForm } from './contact-form-actions'

// A question asked when the Space's contact allowance is full (LIVE-4683, owner ruling 2026-12-22): it shows in
// Relay as well as in the owner's email, no contact is made, and it is neither lost nor shown twice.
// One submission key making one thread in the database is proved in test/local-db/delete_contact_who_wrote.py.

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

const KEY = '00000000-0000-4000-8000-000000000001'
const space = { id: 'space-a', slug: 'sample-studio', name: 'Studio', status: 'active', type: 'business',
  ownerProfileId: 'owner-a' as string | null, preferences: { profileLayout: { rows: [{ id: 'r1', columns: 1, cells: [['faq', 'contactForm']] }] } } }
const input = { slug: space.slug, company: '', email: 'Guest@example.test', name: 'Guest', phone: '',
  optIn: false, message: 'Parking?', inquiryId: KEY }
const asked = (source: string) => ['intake_relay_question_without_contact', { p_space_id: 'space-a', p_source: source,
  p_inquiry_id: KEY, p_email: 'guest@example.test', p_name: 'Guest', p_question: 'Parking?' }]

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('CONCIERGE_SPACE_IDS', '')
  f.space.mockResolvedValue(space)
  f.lead.mockResolvedValue(null)
  f.rpc.mockResolvedValue({ data: 'thread-a', error: null })
})
afterEach(() => { vi.unstubAllEnvs() })

it('puts the question in Relay without a contact, and still emails the owner', async () => {
  expect(await submitContactForm(input)).toMatchObject({ ok: true })
  expect(f.rpc.mock.calls).toEqual([asked('contact_form')])
  expect(f.notify).toHaveBeenCalledWith(expect.objectContaining({ contactId: null, message: 'Parking?' }))
  expect(f.deal).not.toHaveBeenCalled()
  expect(f.enqueue).not.toHaveBeenCalled()
})
it('calls it a Concierge question where Concierge is on, and sends the same key on a retry', async () => {
  vi.stubEnv('CONCIERGE_SPACE_IDS', 'space-a')
  await submitContactForm(input)
  await submitContactForm(input)
  expect(f.rpc.mock.calls).toEqual([asked('concierge'), asked('concierge')])
})
it('keeps the question for another try when Relay cannot take it, and the owner is still told', async () => {
  f.rpc.mockResolvedValue({ data: null, error: { code: '57014' } })
  expect(await submitContactForm(input)).toMatchObject({ ok: true })
  expect(f.enqueue).toHaveBeenCalledTimes(1)
  const [kind, payload, opts] = f.enqueue.mock.calls[0]
  expect(kind).toBe(RELAY_ASSIGNMENT_KIND)
  expect(opts).toEqual({ dedupeKey: `${RELAY_ASSIGNMENT_KIND}:guest:space-a:${KEY}`, maxAttempts: 8 })
  expect(f.notify).toHaveBeenCalledTimes(1)

  await expect(runRelayAssignment(payload)).rejects.toThrow('could not be confirmed')
  f.rpc.mockClear()
  f.rpc.mockResolvedValue({ data: 'thread-a', error: null })
  await expect(runRelayAssignment(payload)).resolves.toBeUndefined()
  expect(f.rpc.mock.calls).toEqual([asked('contact_form')])
})
it('still emails the owner when the retry list is down too', async () => {
  f.rpc.mockRejectedValue(new Error('down'))
  f.enqueue.mockRejectedValue(new Error('down'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await submitContactForm(input)).toMatchObject({ ok: true })
  expect(f.notify).toHaveBeenCalledTimes(1)
})
it('adds nothing for a signup with no question, or a Space with nobody to answer', async () => {
  await submitContactForm({ ...input, message: '', optIn: true })
  f.space.mockResolvedValue({ ...space, ownerProfileId: null })
  await submitContactForm(input)
  expect(f.rpc).not.toHaveBeenCalled()
  expect(f.enqueue).not.toHaveBeenCalled()
})
it('leaves a contact form with room as it was: a contact and a deal, no Relay thread', async () => {
  f.lead.mockResolvedValue({ contactId: 'contact-a' })
  await submitContactForm(input)
  expect(f.rpc).not.toHaveBeenCalled()
  expect(f.deal).toHaveBeenCalledTimes(1)
})
it('refuses a stored question that is not whole, for good', async () => {
  for (const bad of [{ email: '' }, { question: ' ' }, { source: 'event' }, { inquiryId: null }, { question: 'x'.repeat(4001) }]) {
    await expect(runRelayAssignment({ guest: true, spaceId: 'space-a', inquiryId: KEY, email: 'g@example.test',
      question: 'Hi', source: 'contact_form', name: null, ...bad })).rejects.toThrow('Invalid Relay assignment')
  }
  expect(f.rpc).not.toHaveBeenCalled()
})
