import { beforeEach, expect, it, vi } from 'vitest'
import { myBookingVisits } from './booking-visits'

const { member, rpc } = vi.hoisted(() => ({ member: vi.fn(), rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: member }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))
beforeEach(() => {
  rpc.mockReset()
  member.mockReset().mockResolvedValue('member')
})
it('binds attendance to the session and passes only the occurrence and local label', async () => {
  rpc.mockResolvedValue({ data: [{ event_id: 'occurrence', title: 'Sample Studio', event_day: '2027-03-14', seat_id: 'private' }] })
  expect(await myBookingVisits('space')).toEqual([{ eventId: 'occurrence', label: 'Sample Studio · Mar 14, 2027' }])
  expect(rpc).toHaveBeenCalledWith('booking_visit_choices', { p_space: 'space', p_member: 'member' })
})
it('never queries visits for a guest', async () => {
  member.mockResolvedValue(null)
  expect(await myBookingVisits('space')).toEqual([])
  expect(rpc).not.toHaveBeenCalled()
})
it('keeps ordinary booking available on a read failure', async () => {
  rpc.mockResolvedValueOnce({ error: { message: 'denied' }, data: [] }).mockRejectedValueOnce(new Error('offline'))
  expect(await myBookingVisits('space')).toEqual([])
  expect(await myBookingVisits('space')).toEqual([])
})
