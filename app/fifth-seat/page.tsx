import { cache } from 'react'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { after } from 'next/server'
import { getCallerProfile } from '@/lib/auth'
import { loadFifthSeatPage, recordInviteOpened } from '@/lib/fifth-seat/reserve-flow'
import { isAutomatedRequest } from '@/lib/http/bot-ua'
import { OG_SITE, ROOT_OG_IMAGES } from '@/lib/site'
import { FrequencyFifthSeat } from '@/components/frequency/site/pages/fifth-seat/frequency-fifth-seat'
import { seatNoticeFrom } from '@/components/frequency/site/pages/fifth-seat/seat-page-notice'

// THE FIFTH SEAT PAGE (LIVE-4600): reserve a place in line for a seat, for free, in one tap.
//
// The page is reached by a personal link and by nothing else: it is not in the sitemap, the llms files,
// a menu or the footer, and it asks search engines to leave it alone. Who may see it is decided in
// lib/fifth-seat (loadFifthSeatPage). When the answer is `closed`, this file says "not found" twice,
// once for the head and once for the body, so a closed page tells a stranger nothing. The status says it
// too: this folder sits outside the (marketing) route group, whose loading file would start the response
// with a 200 before this file could answer (see layout.tsx), so a closed page is a real 404.
//
// WHY THE HEAD IS BUILT BY A FUNCTION. Next resolves a page's metadata apart from the page. A fixed
// `metadata` object would still reach the head when the page itself calls notFound(), and "The Fifth
// Seat" in the title of a page that says "Page not found" gives the page away. A notFound() thrown from
// generateMetadata is the one case where Next swaps in the not-found file's own metadata
// (node_modules/next/dist/lib/metadata/metadata.js, getSelectedMetadata), so that is what runs here.
//
// The route renders one kit component and holds no markup of its own (docs/PAGE-FRAMEWORK.md, 8.7).

// The page depends on who is signed in and on the code in the address, so it is rendered per request.
export const dynamic = 'force-dynamic'

type Search = Promise<Record<string, string | string[] | undefined>>

const TITLE = 'The Fifth Seat'
const DESCRIPTION = "Reserving your place in line for a seat at Frequency's table is free and takes no card."

/** One read of the page per request, shared by the head and the body. */
const loadPage = cache((by: string | null) => loadFifthSeatPage({ by }))

/** A query value as one string: a repeated parameter keeps its first value. */
function single(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const data = await loadPage(single((await searchParams).by))
  if (data.access === 'closed') notFound()
  return {
    title: TITLE,
    description: DESCRIPTION,
    robots: { index: false, follow: false },
    // Next replaces `openGraph` and `twitter` whole, so both are set here: without them a shared link
    // would show the home page's card copy under this page's address. No `url`: the address a person
    // shares carries their own code, and a preview must not rewrite it.
    openGraph: { ...OG_SITE, images: ROOT_OG_IMAGES, title: TITLE, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  }
}

/** The headers lib/http/bot-ua.ts reads to tell a person from a link preview, a prefetch or a script. */
const VISIT_SIGNALS = ['user-agent', 'next-router-prefetch', 'sec-purpose', 'purpose', 'x-purpose', 'x-moz'] as const

/**
 * Is this request a person? A page has no Request object, so the detector is handed one that carries
 * the same signals. They are copied one by one: a whole header set can hold names a new Request refuses.
 */
async function openedByAPerson(): Promise<boolean> {
  const incoming = await headers()
  const signals = new Headers()
  for (const name of VISIT_SIGNALS) {
    const value = incoming.get(name)
    if (value !== null) signals.set(name, value)
  }
  return !isAutomatedRequest(new Request('https://frequency.invalid/fifth-seat', { headers: signals }))
}

export default async function FifthSeatPage({ searchParams }: { searchParams: Search }) {
  const query = await searchParams
  const data = await loadPage(single(query.by))
  if (data.access === 'closed') notFound()

  // A notice means one of the page's own buttons sent the person back here: the link was already open.
  const notice = seatNoticeFrom(single(query.notice))

  if (data.linkOpened && notice === null && (await openedByAPerson())) {
    // The viewer is read here, during the render: the work scheduled below runs after the response, and
    // by then the session can no longer be read. A visitor has no profile to name.
    const viewerId = data.viewer === 'visitor' ? null : ((await getCallerProfile())?.id ?? null)
    after(() => recordInviteOpened({ viewerId }))
  }

  return <FrequencyFifthSeat data={data} notice={notice} />
}
