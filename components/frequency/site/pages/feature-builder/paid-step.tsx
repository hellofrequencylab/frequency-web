// THE PAID STEP (owner 2026-12-02: every marketing page ends on one paid membership step, creators and hosts
// first). The closing band of the builder pages and Launch Your Business, in the kit's cs-close markup from
// create-space.css. Owner 2026-12-08 (funnel simplify cards): the free 15-minute walkthrough is the main button for
// every host, and the one December offer is the Founding Year, with The Business of Community included when it is
// paid by December 31. Founding Year pricing and the free path sit under the button as quiet text links. No price,
// fee or percentage is typed here: /pricing reads the catalog.
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { FOUNDING_YEAR_PLAIN_LINE } from '@/lib/billing/founding-year'
import { bocBonusLive, bocBonusStage } from '@/lib/courses/boc-offer'
import { CREATOR_CALL_LABEL, CREATOR_CALL_PATH } from '@/lib/events/creator-call'

const CLOSE_STILL = '/brand/frequency/photos/night-yoga-rave-web.jpg'

/** The Founding Year link under the walkthrough button (LIVE-3218: the walkthrough leads, pricing follows). */
export const PAID_STEP_CTA = 'See Founding Year pricing'

/** The one offer (LIVE-3219), said at render time so the course line follows its two stages (owner card 2026-12-11):
 *  the live run when paid by December 31, the recordings and the next live run in January, then nothing. */
function foundingOffer(): string {
  const course = !bocBonusLive()
    ? ''
    : bocBonusStage() === 'live'
      ? ' Paid by December 31, it includes The Business of Community course.'
      : ' It includes The Business of Community course recordings and a seat in the next live run.'
  // LIVE-3641: the one plain Founding Year sentence (price, dates, refund) every closer says.
  return `In a free 15-minute walkthrough, we'll set it up with you. ${FOUNDING_YEAR_PLAIN_LINE}${course}`
}

export function PaidStep({
  id,
  title,
  body,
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
        <span className="cs-sec-eyebrow">Build it together</span>
        <h2 id={`${id}-h`} className="cs-close-h">{title}</h2>
        <p className="cs-sec-sub">{body ?? foundingOffer()}</p>
        <Link className="fq-iri-btn cs-go" href={CREATOR_CALL_PATH}>
          {CREATOR_CALL_LABEL}
          <FqIcon name="arrow" size={18} />
        </Link>
        <p className="cs-close-fine">
          <Link href="/pricing">{PAID_STEP_CTA}</Link>
        </p>
        <p className="cs-close-fine">
          <Link href={freeHref}>{freeLabel}</Link>
        </p>
      </div>
    </section>
  )
}
