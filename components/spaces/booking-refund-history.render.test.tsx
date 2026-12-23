// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BookingCancelButton } from './booking-cancel-button'
import { BookingMineList } from './booking-mine-list'
import { BookingRefundHistory } from './booking-refund-history'

const f=vi.hoisted(()=>({cancel:vi.fn(), refresh:vi.fn(), caller:vi.fn(), caps:vi.fn(), from:vi.fn(), session:vi.fn()}))
vi.mock('next/navigation',()=>({useRouter:()=>({refresh:f.refresh})}))
vi.mock('@/lib/spaces/booking-actions',()=>({cancelBooking:f.cancel}))
vi.mock('@/components/spaces/booking-picker',()=>({BookingPicker:()=>null}))
vi.mock('@/lib/auth',()=>({getMyProfileId:f.caller}))
vi.mock('@/lib/spaces/store',()=>({getSpaceById:async()=>({id:'s',status:'active'})}))
vi.mock('@/lib/spaces/entitlements',()=>({getSpaceCapabilities:f.caps}))
vi.mock('@/lib/spaces/booking',()=>({getSpaceBookingTimezone:async()=>'America/Los_Angeles'}))
vi.mock('@/lib/supabase/server',()=>({createClient:async()=>({from:f.session})}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:f.from})}))
afterEach(()=>vi.resetAllMocks())
describe('cancelled appointments and refund checks',()=>{
  it.each([true,false])('stops offering cancellation and refreshes while the refund is pending, manager %s',async manager=>{
    const host=document.createElement('div')
    const root=createRoot(host)
    const booking={id:'b',startsAt:'2026-12-23T21:00:00Z',endsAt:'2026-12-23T22:00:00Z',note:null,canModify:true,serviceTypeId:null,serviceName:'Studio'}
    act(()=>root.render(manager?<BookingCancelButton bookingId="b" />:<BookingMineList spaceId="s" bookings={[booking]} timezone="UTC" />))
    const click=async (label:string)=>act(async()=>{[...host.querySelectorAll('button')].find(x=>x.textContent?.trim()===label)!.click()})
    f.cancel.mockResolvedValue({data:{refundNotice:'Checking refund.'}})
    await click('Cancel')
    await click(manager?'Confirm':'Cancel booking')
    expect(f.refresh).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role=status]')?.textContent).toBe('Checking refund.')
    expect(host.querySelector('button')).toBeNull()
    act(()=>root.unmount())
  })
  it('uses the signed-in member and Space, excludes free moves and exposes no payment IDs',async()=>{
    f.caller.mockResolvedValue('member')
    const query={eq:vi.fn().mockReturnThis(),not:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),
      limit:async()=>({data:[{id:'secret',starts_at:'2026-12-23T21:00:00Z'},{id:'other',starts_at:'2027-01-23T21:00:00Z'}]}),
      in:vi.fn()}
    f.session.mockReturnValue(query)
    f.from.mockReturnValue(query)
    for(const [status,text] of [['pending','automatically'],['failed','review'],['done','complete']] as const){
      query.in.mockResolvedValue({data:[{dedupe_key:'booking_refund:secret',status}]})
      const html=renderToStaticMarkup(await BookingRefundHistory({spaceId:'s'}))
      expect(html).toContain(text)
      expect(html).not.toMatch(/secret|2027/)
    }
    expect(f.session.mock.calls).toEqual(Array(3).fill(['space_bookings']))
    expect(f.from.mock.calls).toEqual(Array(3).fill(['notification_queue']))
    expect(query.eq).toHaveBeenCalledWith('member_profile_id','member')
    expect(query.eq).toHaveBeenCalledWith('space_id','s')
  })
  it('never reads the service queue when no cancellations are session-visible',async()=>{
    f.caller.mockResolvedValue('other')
    f.session.mockReturnValue({eq:vi.fn().mockReturnThis(),not:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),
      order:vi.fn().mockReturnThis(),limit:async()=>({data:[]})})
    expect(await BookingRefundHistory({spaceId:'s'})).toBeNull()
    expect(f.from).not.toHaveBeenCalled()
  })
  it('denies a revoked manager before the privileged read',async()=>{
    f.caller.mockResolvedValue('viewer')
    f.caps.mockResolvedValue({isAdmin:false})
    expect(await BookingRefundHistory({spaceId:'s',manager:true})).toBeNull()
    expect(f.caps).toHaveBeenCalledWith({id:'s',status:'active'},'viewer',{freshMembership:true})
    expect(f.from).not.toHaveBeenCalled()
  })
})
