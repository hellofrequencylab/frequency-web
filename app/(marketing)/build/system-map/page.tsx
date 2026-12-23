import type { Metadata, Viewport } from 'next'
import { getBuildViewer } from '@/lib/build-access/store'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { FrequencySystemMap } from '@/components/frequency/site/pages/system-map/system-map'

const title = 'Frequency system map'
const description = 'Explore how people find events, start Circles, follow Journeys, shop locally and run a Space.'

export const metadata: Metadata = {
  title,
  description,
  robots: LINK_ONLY_ROBOTS,
  referrer: 'strict-origin-when-cross-origin',
  openGraph: { title, description, url: '/build/system-map', siteName: 'Frequency', type: 'article', images: ['/brand/frequency/photos/boc-circle-dusk.jpg'] },
}

export const viewport: Viewport = { themeColor: '#0A0612', colorScheme: 'dark light' } // token-ok: Stage browser chrome
export const dynamic = 'force-dynamic'

export default async function SystemMapPage() {
  const locked = await buildGate('system-map', { bare: true })
  if (locked) return locked

  const { isStaff, openable } = await getBuildViewer()
  const catalog = isStaff || openable.has('apps') ? {
    library:'/build/apps',
    pricing:isStaff || openable.has('app-catalog') ? '/build/app-catalog' : '/pricing',
    overview:true,
  } : undefined
  return (
    <>
      <FrequencySystemMap catalog={catalog} />
      <PrivatePageTracker page="/build/system-map" />
    </>
  )
}
