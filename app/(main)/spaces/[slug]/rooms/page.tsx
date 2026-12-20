import { notFound, redirect } from 'next/navigation'
import { PracticeSettings } from '@/components/sites/collective-practice-settings'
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
export const metadata = { title: 'Room reservations', robots: { index: false, follow: false } }

export default async function RoomsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  if (slug !== 'shearkarma') notFound()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
  const query = await searchParams
  const direct = query.view === 'practice'
  const initial = selectionFrom(query, today)
  const caller = await getCallerProfile()
  if (!caller) redirect('/sign-in?next=' + encodeURIComponent(selectionUrl(initial) + (direct ? '&view=practice' : '')))
  const space = await getVisibleSpaceBySlug(slug, caller.id)
  if (!space || !readWebsitePublished(space.preferences) ||
    !isShearCollectiveSite(slug, publishedWebsiteSnapshot(space.preferences))) notFound()
  return (
    <FocusTemplate width="xl">
      <div data-house-theme="shear" className={SHEAR_FONT_CLASS}>
        <style>{SHEAR_TOKENS_CSS}</style>
        {direct && <PracticeSettings direct />}
        <RoomPanel initial={initial} />
        {!direct && <PracticeSettings direct={false} />}
      </div>
    </FocusTemplate>
  )
}
