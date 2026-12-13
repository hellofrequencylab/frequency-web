// /build/facilities (was /facilities, which now 308s here): the third-spaces vision for partners, investors, civic leaders and press.
// LINK-ONLY (owner 2026-11-17): noindex, out of the nav and app/sitemap.ts, like /how. The body is the
// /vision page #4564 retired, restored here (components/frequency/site/pages/facilities).
import type { Metadata } from 'next'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { FrequencyFacilities } from '@/components/frequency/site/pages/facilities/frequency-facilities'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'

// Per viewer: every /build page sits behind the library gate (LIVE-3691, app/(brief)/build/_library/gate.tsx).
export const dynamic = 'force-dynamic'

const TITLE = 'Frequency third spaces'
const DESCRIPTION = 'The vision for Frequency third spaces, for partners, investors, civic leaders and press. The first is planned for 2028.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: LINK_ONLY_ROBOTS,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/build/facilities', type: 'website', siteName: 'Frequency', images: ['/brand/frequency/facilities/hall-stage-night.jpg'] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
}

export default async function FacilitiesPage() {
  const locked = await buildGate('facilities', { bare: true })
  if (locked) return locked
  return (
    <>
      <FrequencyFacilities />
      <PrivatePageTracker page="/build/facilities" />
    </>
  )
}
