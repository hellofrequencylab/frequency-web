// The comparison pages (/vs and /vs/<slug>, GE11-1) on the Frequency design. Every word about the other
// tool comes from the lib/marketing/comparisons registry, the same rows the DAWN pages and the Article /
// FAQPage / ItemList schema read, so this body can make no claim the registry does not: what the tool is
// good at, the honest difference, and the side-by-side rows. We never knock the other tool.
//
// The contrast is the kit's `.mx` matrix (templates/website/Pricing.html), one row per dimension, with
// the tool's column and Frequency's. Money lines carry "plus card processing" in the same sentence
// (LIVE-913), read from PLAN_STORY.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2808): creators and hosts first, one paid step at the end. The hub's lede
// names the reader and their pain, each hero keeps one button, the detail page's "Where to start" band (a repeat of
// the hero's buttons with a typed rate) is cut, the "standing room" lines are gone (no room imagery), and both pages
// close on Founding Year pricing at /pricing with the free Space as a quiet link. No price is typed here.
import Link from 'next/link'
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import { BETA_ENDS_DAY_LABEL } from '@/lib/core/launch-dates'
import { COMPARISONS, comparisonCopy, comparisonPath, type Comparison } from '@/lib/marketing/comparisons'
import { FnHead, FnPhotoHero } from './parts'
import { photoImg } from '../shared/parts'
import { OPERATOR_CTA_HREF, OPERATOR_CTA_LABEL } from '@/lib/site'

// A Circle that keeps meeting, on the beach at golden hour: the photo inside the hub's second circle.
const HERO_STILL = '/brand/frequency/photos/gathering-12.jpg'

/** The /vs hub: every comparison, as links. The hero pairs the copy with two circles, an outline for the
 *  one-off and a photo of a Circle that meets again; each comparison is a split card, the other tool on the
 *  plain half and Frequency on the glass half, both read from the registry's first row ("What it is"). */
export function FrequencyCompareIndex() {
  return (
    <>
      <section className="fn-hero fv-hero" data-screen-label="01 Hero">
        <span className="rings" aria-hidden="true" />
        <div className="fq-aura" style={{ '--fq-aura-opacity': 0.22 } as React.CSSProperties} aria-hidden="true" />
        <div className="wrap fv-grid">
          <div className="fv-copy">
            <div className="label">
              <b>Compare</b>
            </div>
            <h1 className="h-xl">
              How Frequency <em className="fq-iri-text">compares.</em>
            </h1>
            <p className="fn-lede">
              Classes on Meetup, tickets on Eventbrite, your people in a Facebook Group? For teachers, healers and hosts in North
              County, here is how Frequency compares to the tools you already use.
            </p>
            <div className="ctas">
              {/* SCAN-1369: the people reading /vs are choosing a tool to run their community, so the Space builder leads. */}
              <Link className="btn fq-iri-btn" href={OPERATOR_CTA_HREF}>
                {OPERATOR_CTA_LABEL} →
              </Link>
            </div>
          </div>
          <div className="fv-venn" aria-hidden="true">
            <span className="fv-once" />
            <span className="fv-again fq-iri-rim">
              {/* eslint-disable-next-line @next/next/no-img-element -- the kit sizes the circle's img itself */}
              <img decoding="async" {...photoImg(HERO_STILL, '(max-width: 860px) 60vw, 420px')} alt="" />
              <span className="fq-grain" />
            </span>
            <i className="fv-vs">vs</i>
          </div>
        </div>
      </section>

      <section className="fn-sec" data-screen-label="02 Comparisons">
        <div className="wrap">
          <FnHead label="Every comparison" title="Pick the tool you know." />
          <div className="fv-cards">
            {COMPARISONS.map((c) => {
              const row = c.contrast[0]
              return (
                <Link key={c.slug} className="fv-card" href={comparisonPath(c.slug)}>
                  <span className="fv-them">
                    <small>{c.category}</small>
                    {row && <span>{row.them}</span>}
                  </span>
                  <span className="fv-us fq-glass">
                    <b>Frequency vs {c.name}</b>
                    {row && <span>{row.us}</span>}
                    <span className="ar" aria-hidden="true">
                      →
                    </span>
                  </span>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      <KeepGoing
        kicker="Founding Year"
        title="Get paid. Keep your people."
        body={`Business is for hosts who sell tickets, sessions and memberships. Pay for your Founding Year by ${BETA_ENDS_DAY_LABEL}, 2027 to lock in the Founding price, and the Founding Member badge is yours for good.`}
        primary={{ href: '/pricing', label: 'See Founding Year pricing' }}
        quiet={{ href: OPERATOR_CTA_HREF, label: 'Or open your Space free' }}
      />
    </>
  )
}

/** One comparison, /vs/<slug>. `image` is the route's hero photo (also the Article schema's image). */
export function FrequencyCompare({ comparison, image }: { comparison: Comparison; image: string }) {
  const copy = comparisonCopy(comparison)
  const others = COMPARISONS.filter((c) => c.slug !== comparison.slug)
  return (
    <>
      <FnPhotoHero
        image={image}
        kicker={`Alternative to ${comparison.name}`}
        title={copy.h1}
        lede={`${comparison.name} is a great ${comparison.category}. Frequency is a different shape: a free local Circle that keeps meeting in person. Here is how they compare.`}
      >
        <div className="ctas">
          <Link className="btn fq-iri-btn" href={OPERATOR_CTA_HREF}>
            {OPERATOR_CTA_LABEL} →
          </Link>
        </div>
      </FnPhotoHero>

      {/* Answer-first: the honest difference, in the first lines. */}
      <section className="sec" data-screen-label="02 The difference">
        <div className="wrap">
          <FnHead label="The short answer" title="The invite is the easy part. Getting people back is the thing." />
          <p className="fn-lede">{copy.lede}</p>
          <p className="pb-note">{comparison.forReader}</p>
        </div>
      </section>

      <section className="fn-sec" data-screen-label="03 Side by side">
        <div className="wrap">
          <FnHead label="Side by side" title={`${comparison.name} vs Frequency.`} />
          <div className="mxw" role="region" aria-label={`${comparison.name} vs Frequency`} tabIndex={0}>
            <table className="mx">
              <caption className="sr-only">{`${comparison.name} and Frequency, compared row by row`}</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Dimension</span>
                  </th>
                  <th scope="col">{comparison.name}</th>
                  <th scope="col" className="fn-us">
                    Frequency
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparison.contrast.map((row) => (
                  <tr key={row.dimension}>
                    <th scope="row" className="fn-dim">
                      {row.dimension}
                    </th>
                    <td>{row.them}</td>
                    <td className="fn-us">{row.us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* The questions, mirrored into the FAQPage schema the route emits. */}
      <section className="fn-sec" data-screen-label="05 Questions">
        <div className="wrap">
          <FnHead label="Questions" title="Common questions." />
          <div className="qa">
            {copy.faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* The other comparisons and the hub, as links a visitor and a crawler can follow (SCAN-801). */}
      <section className="fn-sec" data-screen-label="06 More comparisons">
        <div className="wrap">
          <FnHead label="More comparisons" title="The other tools you know." />
          <div className="qa fn-links">
            {others.map((c) => (
              <Link key={c.slug} className="hp-a" href={comparisonPath(c.slug)}>
                <span>
                  <b>Frequency vs {c.name}</b>
                  <small>{c.category}</small>
                </span>
                <span className="ar" aria-hidden="true">
                  →
                </span>
              </Link>
            ))}
          </div>
          <p className="pb-note">
            <Link href="/vs">Every comparison</Link>
          </p>
        </div>
      </section>

      <KeepGoing
        kicker="Founding Year"
        title="Get paid. Keep your people."
        body={`Business is for hosts who sell tickets, sessions and memberships. Pay for your Founding Year by ${BETA_ENDS_DAY_LABEL}, 2027 to lock in the Founding price, and the Founding Member badge is yours for good.`}
        primary={{ href: '/pricing', label: 'See Founding Year pricing' }}
        quiet={{ href: OPERATOR_CTA_HREF, label: 'Or open your Space free' }}
      />
    </>
  )
}
