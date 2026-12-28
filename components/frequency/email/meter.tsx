import Link from 'next/link'
import { getPricingValues } from '@/lib/pricing/settings'
import { buildMeterUpsell, METER_UPSELL_CTA } from '@/lib/pricing/meter-upsell'
import { countMonthSends } from '@/lib/spaces/email'
import { isPlatformSpace } from '@/lib/spaces/platform-email'
import { Icon } from './icons'

// THE MONTH'S SENDS, NEARLY FULL (EMAIL-206, the space_email meter, moved here from the retired Email page). On the
// working path, when this month's sends pass 80% of the plan's allowance, Home says what the Space has and what a
// bigger plan changes, in the kit's note. Nothing is ever taken away at the limit. Renders nothing below 80%.

export async function EmailSendMeter({ spaceId, slug, plan }: { spaceId: string; slug: string; plan: string | null | undefined }) {
  const copy = await meterCopy(spaceId, plan)
  if (!copy) return null
  return (
    <section className="note" aria-label={`${copy.dimension} allowance`} data-meter-upsell="space_email">
      <Icon name="chart" />
      <span className="g v">
        <span className="t1">{copy.have}</span>
        <span className="t2">{copy.change} {copy.promise}</span>
      </span>
      <Link className="btn sm" href={`/spaces/${slug}/settings/billing`}>{METER_UPSELL_CTA}</Link>
    </section>
  )
}

/** The note's words, or null below 80%, on Frequency's own root Space (EMAIL-229: we never upsell ourselves), or when a
 *  read fails (the note is a nudge, never a blocker). */
async function meterCopy(spaceId: string, plan: string | null | undefined) {
  try {
    if (await isPlatformSpace(spaceId)) return null
    const [{ take_rate }, sends] = await Promise.all([getPricingValues(), countMonthSends(spaceId)])
    return buildMeterUpsell({ featureKey: 'space_email', currentTier: plan ?? 'free', usage: sends, rates: take_rate })
  } catch {
    return null
  }
}
