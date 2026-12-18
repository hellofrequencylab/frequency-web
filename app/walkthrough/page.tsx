import type { Metadata } from 'next'
import { FrequencyWalkthrough } from '@/components/frequency/site/pages/funnel/frequency-walkthrough'
import { OG_SITE } from '@/lib/site'
import { getMyProfileId } from '@/lib/auth'
import { walkthroughOption } from '@/lib/events/creator-call'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { OutreachStepView } from '@/components/analytics/outreach-step'

// THE WALKTHROUGH PAGE (owner 2026-12-02): a plain Frequency site page where every outreach booking link lands.
// It belongs to no member profile or Space account: it only uses the booking engine underneath. The old Space
// Book link redirects here. A booking page for people we wrote to, not a search landing: kept out of the index.
const TITLE = 'Book a 15-minute Frequency walkthrough'
const DESCRIPTION = 'Pick a time for a 15-minute video walkthrough of Frequency with the Frequency team.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/walkthrough' },
  robots: { index: false, follow: true },
  openGraph: { ...OG_SITE, images: shareCardImages('page/walkthrough'), title: TITLE, description: DESCRIPTION, url: '/walkthrough' },
  twitter: { card: 'summary_large_image', images: twitterCardImages('page/walkthrough'), title: TITLE, description: DESCRIPTION },
}

/** BOOK-022: `?at=<instant>` preselects one open time a message offered. Only a full UTC instant passes. */
function startsAtParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/** The visit's utm_* values (short, plain), kept on the length toggle's links so attribution survives a switch. */
function carryParams(query: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, raw] of Object.entries(query)) {
    const v = Array.isArray(raw) ? raw[0] : raw
    if (/^utm_[a-z]{1,16}$/.test(k) && v && v.length <= 120) out[k] = v
  }
  return out
}

// BOOK-033 (owner 2026-12-10): still advertised as 15 minutes; `?length=30|90` is the toggle's longer walkthrough.
export default async function WalkthroughPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, profileId] = await Promise.all([searchParams, getMyProfileId()])
  return (
    <>
      <FrequencyWalkthrough
        startsAt={startsAtParam(query.at)}
        signedIn={!!profileId}
        option={walkthroughOption(query.length)}
        carry={carryParams(query)}
      />
      {/* EMAIL-127: a cookie-free first-party count of this page's views (the booking itself is walkthrough.booked). */}
      <OutreachStepView page="walkthrough" />
    </>
  )
}
