// /north-county-san-diego on the Frequency design: the editorial, always-indexable page for the founding
// towns (SCAN-1209). Kit sections only (.phero via DxHero, .sec > .wrap, .sh, .g3 > .pc, .qa, .closer),
// every colour a kit token. A town card links to its /discover/cities/<slug> page, which fills in with
// real Circles and Events as hosts post them. Server component, no request data.
//
// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2824): the real readers are North County locals on phones, so
// the hero names what they come for (yoga, sound baths, breathwork, dance, hikes, circles) and gives one
// door to this week plus a quiet host door. The towns and the questions are the page's search substance
// and stay. The free-only Keep going band is replaced by the one paid step: Join Crew to /pricing, with
// free as a quiet text link. No price is typed here.
import Link from 'next/link'
import { DxHero, DxHead, dxPhoto } from '@/components/frequency/site/pages/discover/parts'
import { aura } from '@/components/frequency/site/pages/shared/parts'
import { SITE } from '@/components/frequency/site/pages/shared/links'
import { FOUNDING_PLACE } from '@/lib/site'
import {
  NORTH_COUNTY_LEDE,
  NORTH_COUNTY_TOWNS,
  northCountyFaq,
} from '@/lib/marketing/north-county'

export function FrequencyNorthCounty() {
  return (
    <>
      <DxHero
        crumbs={[{ label: 'North County San Diego' }]}
        photo={dxPhoto('day-park-yoga.jpg')}
        title={
          <>
            Find your people in <em className="fq-iri-text">North County.</em>
          </>
        }
        lede={NORTH_COUNTY_LEDE}
      >
        <div className="ctas">
          <Link className="btn fq-iri-btn" href="/discover/events">
            See what’s happening
          </Link>
          <Link className="btn btn-ghost fq-iri-rim" href={SITE.spaces}>
            I host a class or circle →
          </Link>
        </div>
      </DxHero>

      <section className="sec" id="towns" data-screen-label="02 Towns">
        <div className="wrap">
          <DxHead label={`${NORTH_COUNTY_TOWNS.length} towns`} sub={FOUNDING_PLACE} title="Start where you live." />
          <div className="g3">
            {NORTH_COUNTY_TOWNS.map((t) => (
              <Link key={t.slug} className="pc" id={t.slug} href={`/discover/cities/${t.slug}`}>
                <h3>{t.name}</h3>
                <p>{t.blurb}</p>
                <span>{`Groups and events in ${t.name} →`}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="questions" data-screen-label="03 Questions">
        <div className="wrap">
          <DxHead label="Questions" sub="Asked and answered" title="Local groups, answered." />
          <div className="qa">
            {northCountyFaq().map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* The closer is the page's one paid step (owner 2026-12-02): Crew, to /pricing. Free stays a quiet
          text link under it. No price is typed here; /pricing reads the catalog. */}
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="charge" data-screen-label="04 Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.35)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            Crew
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            Back the place <em className="fq-iri-text">you gather.</em>
          </h2>
          <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
            Crew is pay what you want. It keeps Frequency independent and gives you the tools to start a Circle in your town.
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
