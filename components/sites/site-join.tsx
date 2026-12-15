import { notFound } from 'next/navigation'
import { listMembershipTiers } from '@/lib/spaces/memberships'
import { formatPriceCents } from '@/lib/commerce/types'
import { SITE_CONTAINER } from '@/components/sites/site-chrome'
import { SiteJoinForm } from '@/components/sites/site-join-form'

// JOIN A MEMBERSHIP ON THE WEBSITE ITSELF (LIVE-3880). `/join/<tier>` on a Space website draws the plan as the design
// system's PlanCard (kind, name, a large light price, what is included) beside the join form, inside the site's chrome.
// The visitor gives an email and pays in the on-page form; nothing sends them to Frequency (owner 2026-12-15). Only an
// ACTIVE tier of THIS Space is drawn; anything else is not a page of the site.

export async function readSiteJoinTier(spaceId: string, tierId: string) {
  const tiers = await listMembershipTiers(spaceId)
  return tiers.find((t) => t.id === tierId) ?? null
}

export async function SiteJoin({ spaceId, spaceSlug, tierId, brandName }: { spaceId: string; spaceSlug: string; tierId: string; brandName: string }) {
  const tier = await readSiteJoinTier(spaceId, tierId)
  if (!tier || !tier.id) notFound()
  const price = tier.priceCents > 0 ? formatPriceCents(tier.priceCents) : 'Free'
  const per = tier.priceCents > 0 ? (tier.interval === 'year' ? '/ year' : tier.interval === 'month' ? '/ month' : '') : ''
  const benefits = tier.benefits.filter((b) => b.trim())

  return (
    <div className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`}>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <article className="hs-plan-card rounded-card border border-border bg-surface p-8" data-site-plan={tier.id}>
          <p className="hs-eyebrow">Membership</p>
          <h1 className="hs-h2 mt-3">{tier.name}</h1>
          <p className="hs-plan-price mt-6">
            <span className="font-display text-5xl font-light leading-none">{price}</span>
            {per && <span className="ml-2 text-body text-muted">{per}</span>}
          </p>
          {tier.description && <p className="mt-6 max-w-prose text-body">{tier.description}</p>}
          {benefits.length > 0 && (
            <ul className="hs-plan-includes mt-8 space-y-3 border-t border-border pt-6 text-body">
              {benefits.map((b, i) => (
                <li key={i} className="flex gap-3">
                  <span aria-hidden="true" className="text-primary-strong">&#10003;</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
        <aside data-site-checkout="" className="hs-event-join space-y-4 rounded-card border border-border bg-surface p-6" aria-label={`Join ${tier.name}`}>
          <h2 className="hs-h4">Join {brandName}</h2>
          <SiteJoinForm spaceSlug={spaceSlug} tierId={tier.id} ctaLabel={`Join for ${price}${per ? ` ${per}` : ''}`} />
        </aside>
      </div>
    </div>
  )
}
