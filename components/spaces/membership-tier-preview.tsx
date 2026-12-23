import { formatPriceCents } from '@/lib/commerce/types'
import { APPLIED_BENEFIT_SCOPES, resolveBenefit, type MemberBenefit } from '@/lib/spaces/benefits'
import { BENEFIT_KIND_OPTIONS, BENEFIT_SCOPE_OPTIONS, SAMPLE_PRICE_CENTS } from '@/lib/spaces/benefits-form'
import type { MembershipTier } from '@/lib/spaces/memberships'

/** A saved benefit no checkout reads yet: listed by name, never as a price. */
const notApplied = (b: MemberBenefit) => b.isActive && b.scope !== 'all' && !APPLIED_BENEFIT_SCOPES.includes(b.scope)

/** Show saved, active tiers side by side without checking out or using up a benefit. */
export function MembershipTierPreview({
  spaceId,
  tiers,
  benefits,
  now,
}: {
  spaceId: string
  tiers: ReadonlyArray<Pick<MembershipTier, 'id' | 'name' | 'isActive'>>
  benefits: readonly MemberBenefit[]
  now: string
}) {
  const active = tiers.filter(tier => tier.id && tier.isActive)
  if (!active.length || !benefits.length) return null
  return (
    <details className="mb-5 rounded-card border border-border bg-surface px-4 py-3">
      <summary className="cursor-pointer text-body-sm font-semibold text-text">Preview saved benefits by tier</summary>
      <p className="mt-2 text-meta text-muted">
        Each example starts at {formatPriceCents(SAMPLE_PRICE_CENTS)}. It uses today’s best saved benefit for an
        active member with no past uses. Save your edits to update the preview.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {active.map(tier => (
          <section key={tier.id} className="min-w-0">
            <h3 className="break-words text-body-sm font-semibold text-text">{tier.name}</h3>
            <dl className="mt-1 divide-y divide-border">
              {BENEFIT_SCOPE_OPTIONS.map(({ value: scope, label }) => {
                if (scope === 'all' || !APPLIED_BENEFIT_SCOPES.includes(scope)) return null
                const applied = resolveBenefit(benefits, {
                  spaceId, tierId: tier.id ?? null, listCents: SAMPLE_PRICE_CENTS, scope, now,
                })
                return (
                  <div key={scope} className="flex justify-between gap-2 py-2 text-meta">
                    <dt className="min-w-0 break-words text-muted">
                      {label}
                      {applied && <span className="block text-subtle">{applied.label}</span>}
                    </dt>
                    <dd className="shrink-0 font-semibold tabular-nums text-text">
                      {applied?.amountCents === 0 ? 'Included' : formatPriceCents(applied?.amountCents ?? SAMPLE_PRICE_CENTS)}
                    </dd>
                  </div>
                )
              })}
            </dl>
            {benefits.filter(b => notApplied(b) && b.spaceId === spaceId && b.tierIds.includes(tier.id ?? '')).map(b => (
              <p key={b.id} className="mt-1 break-words text-meta text-subtle">
                Not applied at checkout yet: {b.label} ({BENEFIT_KIND_OPTIONS.find(k => k.value === b.kind)?.label},{' '}
                {BENEFIT_SCOPE_OPTIONS.find(o => o.value === b.scope)?.label})
              </p>
            ))}
          </section>
        ))}
      </div>
    </details>
  )
}
