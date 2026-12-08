// THE PAID STEP (owner 2026-12-02: every marketing page ends on one paid membership step, creators and hosts
// first). The closing band of the builder pages and Launch Your Business, in the kit's cs-close markup from
// create-space.css: one line on what Business is for, one button to /pricing, and the free path as a quiet text
// link under it. No price, fee or percentage is typed here: /pricing reads the catalog.
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { BETA_ENDS_DAY_LABEL } from '@/lib/core/launch-dates'
import { CREATOR_CALL_PATH } from '@/lib/events/creator-call'

const CLOSE_STILL = '/brand/frequency/photos/night-yoga-rave-web.jpg'

/** The person-to-person door under it (LIVE-3215, funnel repair 2026-12-08): a host who would rather not build
 *  alone books the free walkthrough instead of leaving. */
const PAID_STEP_WALKTHROUGH = 'Rather build it together? Book a free 15-minute walkthrough'

/** The one paid button every host page ends on. */
export const PAID_STEP_CTA = 'See Founding Year pricing'

export function PaidStep({
  id,
  title,
  body = `Business is for hosts who sell tickets, sessions and memberships. Pay for your Founding Year by ${BETA_ENDS_DAY_LABEL}, 2027 to lock in the Founding price, and the Founding Member badge is yours for good.`,
  freeHref,
  freeLabel = 'Or open your Space free',
}: {
  id: string
  title: ReactNode
  body?: string
  freeHref: string
  freeLabel?: string
}) {
  return (
    <section className="cs-sec cs-sec-rule cs-close" data-screen-label="Founding Year" aria-labelledby={`${id}-h`}>
      <div className="cs-band-pic" aria-hidden="true">
        <Image src={CLOSE_STILL} alt="" fill sizes="100vw" style={{ objectFit: 'cover' }} />
        <div className="cs-band-shade" />
        <div className="fq-grain" />
      </div>
      <div className="fq-aura" aria-hidden="true" />
      <div className="cs-close-in">
        <span className="cs-sec-eyebrow">Founding Year</span>
        <h2 id={`${id}-h`} className="cs-close-h">{title}</h2>
        <p className="cs-sec-sub">{body}</p>
        <Link className="fq-iri-btn cs-go" href="/pricing">
          {PAID_STEP_CTA}
          <FqIcon name="arrow" size={18} />
        </Link>
        <p className="cs-close-fine">
          <Link href={freeHref}>{freeLabel}</Link>
        </p>
        <p className="cs-close-fine">
          <Link href={CREATOR_CALL_PATH}>{PAID_STEP_WALKTHROUGH}</Link>
        </p>
      </div>
    </section>
  )
}
