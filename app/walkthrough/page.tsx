import type { Metadata } from 'next'
import { FrequencyWalkthrough } from '@/components/frequency/site/pages/funnel/frequency-walkthrough'
import { OG_SITE, ROOT_OG_IMAGES } from '@/lib/site'
import { getMyProfileId } from '@/lib/auth'

// THE WALKTHROUGH PAGE (owner 2026-12-02): where every founder email's booking link lands. Daniel's page on the
// site chrome, not the Frequency Space's Book tab (which read as an empty member profile). The old Space link
// redirects here. A booking page for people Daniel wrote to, not a search landing: kept out of the index.
const TITLE = 'Book a 10-minute walkthrough with Daniel Tyack'
const DESCRIPTION = 'Pick a time for a 10-minute video walkthrough of Frequency with Daniel Tyack, founder, here in North County.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/walkthrough' },
  robots: { index: false, follow: true },
  openGraph: { ...OG_SITE, images: ROOT_OG_IMAGES, title: TITLE, description: DESCRIPTION, url: '/walkthrough' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
}

/** BOOK-022: `?at=<instant>` preselects one open time a message offered. Only a full UTC instant passes. */
function startsAtParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

export default async function WalkthroughPage({ searchParams }: { searchParams: Promise<{ at?: string | string[] }> }) {
  const [{ at }, profileId] = await Promise.all([searchParams, getMyProfileId()])
  return <FrequencyWalkthrough startsAt={startsAtParam(at)} signedIn={!!profileId} />
}
