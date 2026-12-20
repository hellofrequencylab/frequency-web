import { notFound, redirect } from 'next/navigation'
import { BookingMineList } from '@/components/spaces/booking-mine-list'
import { listMyBookings } from '@/lib/spaces/booking'
import { RoomPanel } from '@/components/sites/room-panel'
import { SHEAR_FONT_CLASS } from '@/components/sites/shear-fonts'
import { FocusTemplate } from '@/components/templates/focus-template'
import { getCallerProfile } from '@/lib/auth'
import { publishedWebsiteSnapshot } from '@/lib/sites/editor/state'
import { selectionFrom, selectionUrl, zone } from '@/lib/sites/room-model'
import { isShearCollectiveSite } from '@/lib/sites/shear-collective'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { readWebsitePublished } from '@/lib/spaces/website'
import { SHEAR_TOKENS_CSS } from '@/lib/theme/shear'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Collective scheduling', robots: { index: false, follow: false } }

export default async function RoomsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  if (slug !== 'shearkarma') notFound()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
  const query = await searchParams
  const initial = selectionFrom(query, today)
  const firstView = query.view === 'reservations' ? 'reservations' : undefined
  const caller = await getCallerProfile()
  if (!caller) redirect('/sign-in?next=' + encodeURIComponent(selectionUrl(initial) + (firstView ? '&view=reservations' : '')))
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space || !readWebsitePublished(space.preferences) ||
    !isShearCollectiveSite(slug, publishedWebsiteSnapshot(space.preferences))) notFound()
  const sessions = (await listMyBookings(space.id)).filter(booking => booking.resourceScheduled)
  return (
    <FocusTemplate width="xl">
      <div data-house-theme="shear" className={SHEAR_FONT_CLASS}>
        <style>{SHEAR_TOKENS_CSS}</style>
        <RoomPanel initial={initial} firstView={firstView} appointments={
          <section aria-label="My sessions" className="mt-6 space-y-4">
            <h2>My sessions</h2>
            {sessions.length > 0
              ? <BookingMineList bookings={sessions} spaceId={space.id} timezone={zone} />
              : <p>No upcoming sessions booked through your account.</p>}
            <p>For sessions booked as a guest, use the link in your confirmation email.</p>
            <a href="/sites/shearkarma/practitioners" className="underline">Find a practitioner</a>
          </section>
        } />
      </div>
    </FocusTemplate>
  )
}
