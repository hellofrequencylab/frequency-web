import { pacificDay, betaOverAt } from '@/lib/core/launch-dates'
import type { HostFunnelCopy } from '@/lib/onboarding/funnel-context'
import { FnPhotoHero } from './parts'

/** The /start/host hero (LIVE-2233): the kit's photo hero with the region and founder lines under the lede. */
export function HostFunnelHero({ image, copy }: { image: string; copy: HostFunnelCopy }) {
  const now = new Date()
  const january = pacificDay(now).startsWith('2027-01-')
  const beforeTaster = now.getTime() < Date.parse('2027-01-19T18:00:00Z')
  return (
    <FnPhotoHero image={image} kicker={copy.eyebrow} title={copy.headline} lede={copy.body}>
      {!betaOverAt(now) && (
        <p>
          {january ? 'Our Creator Beta invitation is simple. Post one gathering in January.' : 'Post one gathering this week.'}
          {january && beforeTaster && ' Join our free course preview on January 19 at 10 AM Pacific.'}
          {' '}Everyone is welcome. No application or course purchase required.
        </p>
      )}
      {copy.regionLine && <p>{copy.regionLine}</p>}
      {copy.founderLine && <p>{copy.founderLine}</p>}
    </FnPhotoHero>
  )
}
