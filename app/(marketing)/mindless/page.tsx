// The public Mindless timer (LIVE-805): a 5-minute breathing session anyone can run signed out.
// The Calm down fast door lands here (LIVE-800). Static: the page is the client timer and its words.
//
// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2825): the timer stays the whole first screen. Under it, one paid
// step for the visitor who wants to breathe with other people: Join Crew to /pricing, with free as a quiet
// text link. No price is typed here; /pricing reads the catalog. No wellness outcome is promised.
import type { Metadata } from 'next'
import Link from 'next/link'
import { OG_SITE, ROOT_OG_IMAGES } from '@/lib/site'
import { FnColumn, FnHero } from '@/components/frequency/site/pages/funnel/parts'
import { FrequencyMindlessTimer } from '@/components/frequency/site/pages/funnel/mindless-timer'
import { aura } from '@/components/frequency/site/pages/shared/parts'
import { SITE } from '@/components/frequency/site/pages/shared/links'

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
  openGraph: { ...OG_SITE, title: `${TITLE} · Frequency`, description: DESCRIPTION, url: PATH, images: ROOT_OG_IMAGES },
  twitter: { card: 'summary_large_image', title: `${TITLE} · Frequency`, description: DESCRIPTION },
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
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="flow" data-screen-label="03 Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.3)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            Crew
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            Breathe with <em className="fq-iri-text">people near you.</em>
          </h2>
          <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
            Breathwork circles, sound baths and meditation meet across North County. Crew is pay what you want and keeps Frequency independent.
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn" href={SITE.pricing}>
              Join Crew
            </Link>
          </div>
          <p style={{ margin: '18px 0 0', fontSize: 'var(--fq-text-body-s)', color: 'var(--fq-text-muted)' }}>
            <Link href={SITE.join}>Or join free</Link>
          </p>
        </div>
      </section>
    </>
  )
}
