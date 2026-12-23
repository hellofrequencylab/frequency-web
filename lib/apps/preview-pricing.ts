// The live price model as it stands once the founding prices close: every plan at its list price. Local
// preview surfaces use it so the feature table, the questions and /llms.txt show the same Collective price
// as the calculator. The live surfaces never call this. PURE.
import type { CatalogItemKey } from '@/lib/billing/pricing-keys'
import type { ResolvedCatalogItem } from '@/lib/pricing/catalog-config'
import { effectiveCatalogAmounts } from '@/lib/pricing/beta'
import { effectiveTierPrice } from '@/lib/pricing/display'
import type { PricingGridInput } from '@/lib/pricing/pricing-grid'

export function listPricing(input: PricingGridInput): PricingGridInput {
  const plan = Object.fromEntries(
    Object.entries(input.values.plan).map(([key, price]) => [key, effectiveTierPrice(price, false)]),
  ) as PricingGridInput['values']['plan']
  const catalog = Object.fromEntries(
    Object.entries(input.catalog).map(([key, item]) => [
      key,
      { ...item, month: effectiveCatalogAmounts(item.month, false), year: effectiveCatalogAmounts(item.year, false) },
    ]),
  ) as Record<CatalogItemKey, ResolvedCatalogItem>
  return { ...input, betaActive: false, values: { ...input.values, plan }, catalog }
}
