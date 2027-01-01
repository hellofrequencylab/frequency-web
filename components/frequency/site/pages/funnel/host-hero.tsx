import Link from 'next/link'
import { CREATOR_CALL_LABEL, CREATOR_CALL_PATH } from '@/lib/events/creator-call'
import { TASTER_SLUG } from '@/lib/onboarding/host-invitation'
import { pacificDay, betaOverAt } from '@/lib/core/launch-dates'
import type { HostFunnelCopy } from '@/lib/onboarding/funnel-context'
import { FnPhotoHero } from './parts'

/** The /start/host hero (LIVE-2233): the kit's photo hero with the region and founder lines under the lede. */
export function HostFunnelHero({ image, copy, eventHref, preview }: {
  image: string; copy: HostFunnelCopy; eventHref: string; preview: boolean
}) {
  const now = new Date()
  const january = pacificDay(now).startsWith('2027-01-')
  const beforeTaster = now.getTime() < Date.parse('2027-01-19T18:00:00Z')
  return (
    <FnPhotoHero image={image} kicker={copy.eyebrow} title={copy.headline} lede={copy.body}>
      <div className="ctas">
        <Link href={eventHref} className="btn fq-iri-btn">Post a gathering</Link>
        <Link href={CREATOR_CALL_PATH} className="btn btn-ghost fq-iri-rim">{CREATOR_CALL_LABEL}</Link>
      </div>
      {!betaOverAt(now) && (
        <p>
          {january ? 'Creator Beta starts with one gathering in January.' : 'Post one gathering this week.'}
          {january && beforeTaster && preview && (
            <> <Link href={`/events/${TASTER_SLUG}`}>Join the free preview on January 19 at 10 AM Pacific.</Link></>
          )}
          {' '}Everyone is welcome. No application or course purchase required.
        </p>
      )}
      {copy.regionLine && <p>{copy.regionLine}</p>}
      {copy.founderLine && <p>{copy.founderLine}</p>}
    </FnPhotoHero>
  )
}
