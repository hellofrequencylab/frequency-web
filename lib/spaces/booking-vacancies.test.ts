import { beforeEach, describe, expect, it, vi } from 'vitest'
import { myVacancyAlerts, offerReleasedTime, setVacancyAlert } from './booking-vacancies'
import { notificationHref } from '@/lib/notifications/href'
import type { NotificationItem } from '@/lib/notifications-map'

const f = vi.hoisted(() => ({
  from: vi.fn(), visible: vi.fn(), slots: vi.fn(), enqueue: vi.fn(), gate: vi.fn(), auth: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: f.from }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: f.auth }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => ({ slug: 'studio', status: 'active' }), getVisibleSpaceBySlug: f.visible }))
vi.mock('./booking', () => ({ listPublicOpenSlots: f.slots }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: f.enqueue }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: f.gate }))
vi.mock('@/lib/notifications/inapp', () => ({ INAPP_JOB_KIND: 'inapp' }))

const space = '00000000-0000-0000-0000-000000000001'
const service = '00000000-0000-0000-0000-000000000002'
const released = { id:'b', space_id:space, service_type_id:service, starts_at:'2099-01-03T20:00:00Z' }
const watch = { id:'w', profile_id:'me', service_id:service }
const list = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
  limit: vi.fn(), gt: vi.fn().mockReturnThis(), maybeSingle: vi.fn(), delete: vi.fn().mockReturnThis(),
  upsert: vi.fn(), then: (fn: (res: unknown) => void) => fn({ data: [watch] }),
}
beforeEach(() => {
  vi.clearAllMocks()
  f.from.mockReturnValue(list)
  f.visible.mockResolvedValue({ id: space, slug: 'studio' })
  f.auth.mockResolvedValue('me')
  list.maybeSingle.mockResolvedValue({ data:{ space_id:space, name:'Visit' } })
  list.limit.mockResolvedValue({ data:[watch] })
  list.upsert.mockResolvedValue({ error:null })
  f.slots.mockResolvedValue([{ startsAt:released.starts_at }])
  f.gate.mockResolvedValue({ allowed:true })
})
describe('opt-in waitlist', () => {
  it('scopes registration and withdrawal to the signed-in user and verifies active Space', async () => {
    expect(await setVacancyAlert(space,service,true)).toEqual({ data:undefined })
    expect(list.upsert).toHaveBeenCalledWith(expect.objectContaining({ profile_id:'me', service_id:service, space_id:space }), { onConflict:'space_id,service_id,profile_id' })
    expect(await myVacancyAlerts(space)).toEqual([service])
    f.visible.mockResolvedValue(null)
    expect(await setVacancyAlert(space,service,true)).toHaveProperty('error')
    expect(list.upsert).toHaveBeenCalledTimes(1)
    expect(await setVacancyAlert(space,service,false)).toEqual({ data:undefined })
    expect(list.eq).toHaveBeenCalledWith('profile_id','me')
    f.auth.mockResolvedValue(null)
    expect(await setVacancyAlert(space,service,true)).toHaveProperty('error')
  })
  it('routes one review opportunity through the bell with a stable key', async () => {
    await offerReleasedTime(released)
    expect(f.enqueue).toHaveBeenCalledExactlyOnceWith('inapp', expect.objectContaining({ profileId:'me', referenceId:service, type:'booking_vacancy' }), { dedupeKey:'booking_vacancy:w' })
    expect(list.delete).toHaveBeenCalledOnce()
    expect(notificationHref({ type:'booking_vacancy', reference_type:'booking_vacancy', reference_id:service } as NotificationItem)).toBe('/book/openings/' + service)
  })
  it('skips filled slots, the cancelling member, revoked access and disabled notices', async () => {
    f.slots.mockResolvedValueOnce([])
    await offerReleasedTime(released)
    await offerReleasedTime({ ...released, member_profile_id:'me' })
    f.visible.mockResolvedValueOnce(null)
    await offerReleasedTime(released)
    f.gate.mockResolvedValueOnce({ allowed:false })
    await offerReleasedTime(released)
    expect(f.enqueue).not.toHaveBeenCalled()
    expect(list.delete).not.toHaveBeenCalled()
  })
  it('keeps the subscription if the outbox fails', async () => {
    f.enqueue.mockRejectedValueOnce(new Error('failed'))
    await offerReleasedTime(released)
    expect(list.delete).not.toHaveBeenCalled()
  })
})
