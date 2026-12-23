import { expect, it, vi } from 'vitest'

// LIVE-4628: a closed event is the caller's 403, not our 500; a failed write is still ours.
const answer = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: answer }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/contract/caller', () => ({ authorizeCaller: async () => ({ ok: true, caller: { id: 'me' } }), asCaller: async (_a: unknown, run: () => unknown) => run() }))
vi.mock('@/lib/contract/respond', async (real) => ({ ...(await real<object>()), rateLimited: async () => null }))
import { RSVP_EVENT_CLOSED, RSVP_WINDOW_CLOSED } from '@/lib/events/rsvp-gate'
import { DELETE } from './route'

it.each([[RSVP_EVENT_CLOSED, 403], [RSVP_WINDOW_CLOSED, 403], ['Could not save your RSVP. Please try again.', 500]])('%s is %i', async (error, status) => {
  answer.mockResolvedValue({ error })
  const res = await DELETE(new Request('https://x/api', { method: 'DELETE' }), { params: Promise.resolve({ id: '3f1c1c56-5a0e-4a52-9c39-0f6f3a1f7a11' }) })
  expect(res.status).toBe(status)
})
