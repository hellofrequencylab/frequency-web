import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { bookingRefundStates } from '@/lib/queue/outbox'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getSpaceBookingTimezone } from '@/lib/spaces/booking'
import { resolveZone } from '@/lib/time/zone'

// Only show cancellations that actually started refund checks. A move, expired
// checkout or free appointment never promises money. No charge or payload leaves the server.
export async function BookingRefundHistory({ spaceId, manager = false, slug, services }: {spaceId: string; manager?: boolean; slug?: string; services?: { id: string; name: string }[]}) {
  const caller = await getMyProfileId()
  if (!caller) return null
  if (manager) {
    const space = await getSpaceById(spaceId)
    if (space?.status !== 'active' || space.id !== spaceId || !(await getSpaceCapabilities(space, caller, {freshMembership:true})).isAdmin) return null
  }
  const viewer = caller
  const unavailable = <p role="status" className="text-body-sm text-muted">Cancellation updates are unavailable. Refresh to check again.</p>
  async function readRecent() {
    const session = await createClient()
    let read = session.from('space_bookings').select('id, starts_at, service_type_id').eq('space_id', spaceId)
      .eq('status','cancelled').not('order_id','is',null)
    if (!manager) read = read.eq('member_profile_id',viewer)
    const {data, error} = await read.order('cancelled_at',{ascending:false}).limit(25)
    if (error) throw error
    if (!data?.length) return null
    const states = await bookingRefundStates(data.map(row => row.id))
    const recent = data.filter(row=>states.has('booking_refund:'+row.id))
    if (!recent.length) return null
    const format = new Intl.DateTimeFormat('en-US',{dateStyle:'medium', timeStyle:'long', timeZone:resolveZone(await getSpaceBookingTimezone(spaceId))})
    return { recent, states, format }
  }
  const result = await readRecent().catch(() => undefined)
  if (result === undefined) return unavailable
  if (result === null) return null
  const { recent, states, format } = result
  return <section className="mb-4 rounded-card border border-border bg-surface p-4">
      <h3 className="text-body-sm font-bold text-text">Recent cancellations</h3>
      <ul className="divide-y divide-border">
        {recent.map(row=>{
          const service = services?.find(item => item.id === row.service_type_id)
          const state=states.get('booking_refund:'+row.id)
          const text=state==='done' ? 'Refund check complete. Your cancellation policy applies.' :
            state==='pending' || state==='processing' ? 'Checking the refund automatically. No action needed.' :
            'Refund needs review. Contact Frequency support before trying again.'
          return <li key={row.id} className="py-2 text-body-sm text-text">
            <time dateTime={row.starts_at}>{format.format(new Date(row.starts_at))}</time>
            <p className="text-meta text-muted">{text}</p>
            {!manager && service && slug && <a className="inline-flex min-h-11 items-center font-semibold text-primary-strong underline" href={'/spaces/' + encodeURIComponent(slug) + '/book?service=' + encodeURIComponent(service.id)}>Book {service.name} again</a>}
          </li>
        })}
      </ul>
    </section>
}
