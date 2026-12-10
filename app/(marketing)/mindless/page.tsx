// The public Mindless timer (LIVE-805): a 5-minute breathing session anyone can run signed out.
// The Calm down fast door lands here (LIVE-800). Static: the page is the client timer and its words.
//
// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2825): the timer stays the whole first screen. Under it, one paid
// step for the visitor who wants to breathe with other people: Join Crew to /pricing, with free as a quiet
// text link, from the kit's PaidCloser. No price is typed here; /pricing reads the catalog. No wellness outcome is promised.
import type { Metadata } from 'next'
import { OG_SITE } from '@/lib/site'
import { FnColumn, FnHero } from '@/components/frequency/site/pages/funnel/parts'
import { FrequencyMindlessTimer } from '@/components/frequency/site/pages/funnel/mindless-timer'
import { PaidCloser } from '@/components/frequency/site/pages/shared/paid-closer'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

const PATH = '/mindless'
const TITLE = 'A 5-minute breathing timer, no account needed'
const DESCRIPTION =
  'Five calm minutes, right now. Follow the rings: breathe in for five, out for five. Free, no sign-up, nothing to install.'

// A calm dusk still behind the hero: people watching the sun go down over the water. The timer sits on it in glass.
const HERO_STILL = '/images/site/nature-viewing-sunset.jpg'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...OG_SITE, title: `${TITLE} · Frequency`, description: DESCRIPTION, url: PATH, images: shareCardImages('page/mindless') },
  twitter: { card: 'summary_large_image', images: twitterCardImages('page/mindless'), title: `${TITLE} · Frequency`, description: DESCRIPTION },
}

export default function MindlessPublicPage() {
  return (
    <>
      <FnHero
        center
        image={HERO_STILL}
        kicker="Mindless"
        title="Five minutes. Just breathe."
        lede="Breathe in as the rings grow and let go as they settle. When the clock ends, you are done."
      />
      <FnColumn label="02 Timer" glass>
        <FrequencyMindlessTimer />
      </FnColumn>
      <PaidCloser
        audience="member"
        screenLabel="03 Membership"
        heading="Breathe with"
        accent="people near you."
        body="Breathwork circles, sound baths and meditation meet across North County. Crew is pay what you want and keeps Frequency independent."
      />
    </>
  )
}
