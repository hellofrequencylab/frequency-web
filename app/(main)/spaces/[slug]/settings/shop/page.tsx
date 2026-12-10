import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { Coins, Receipt, Wallet } from 'lucide-react'
import { ConsoleDashboardTemplate } from '@/components/templates/console-templates'
import { StatCard } from '@/components/ui/stat-card'
import { SpacePayoutSetupPrompt } from '@/components/billing/payout-setup-prompt'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { readStorefrontConfig } from '@/lib/spaces/storefront'
import { readCompleteSpaceEarnings } from '@/lib/commerce/orders'
import { ShopTabs, toShopTab, type ShopTab } from '@/components/spaces/shop/shop-tabs'
import { CatalogTab } from './catalog-tab'
import { OrdersTab } from './orders-tab'
import { StorefrontTab } from './storefront-tab'
import { consoleBack } from '@/lib/spaces/console-back'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { loadUpgradeOffer } from '@/lib/pricing/business-offer'
import { ShopUpgradeMoment } from '@/components/spaces/shop/shop-upgrade-moment'
import Link from 'next/link'
import { CalendarClock, Plus } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { readCatalogQuery } from '@/lib/commerce/catalog-view'
import { readOrdersQuery } from '@/lib/commerce/orders-view'

// THE BUSINESS-SPACE SHOP CONSOLE (ADR-596). One DashboardTemplate page, three tabs (Catalog / Orders /
// Storefront), that REPLACES /settings/services. Mirrors the CRM board triad: this page owns the route +
// gate + chrome + stats; the tab bar is URL-driven (?tab=); each tab renders in its own Suspense. Selling
// is a Business-account feature, so the console gates on isConsoleSpaceType (business / nonprofit) exactly
// like the /manage console; free-vs-paid is the take rate (5% vs 3%), not a lock. No em or en dashes.
//
// GETTING PAID IS OFFERED WHERE THE PRICE IS TYPED (LIVE-538, ADR-1539). The Catalog tab is the
// console's DEFAULT tab and the one ItemForm takes a price on, and the Service Spark returns here; the
// one Connect prompt used to sit on the Storefront tab only, a tab an operator opens to rename it. So
// this page, which already holds the space and the viewer, mounts the shared prompt above the tab body
// for orders and bookings (a service sells through this same console) on every tab EXCEPT Storefront,
// which keeps its own whenReady status card: a ready owner still finds the dashboard link there, and a
// not-ready owner never reads two cards on one screen. Null once the owner is ready (ADR-1158).

export const metadata = { title: 'Shop' }

const TAB_COPY: Record<ShopTab, { title: string; description: string }> = {
  catalog: { title: 'Shop', description: 'Your products, services, and tickets. List an item and manage what is live.' },
  orders: { title: 'Orders', description: 'Your sales and what you have earned. Payouts run straight to your account.' },
  storefront: { title: 'Storefront', description: 'Your public Shop tab: its name, and whether it shows on your page.' },
}

export default async function SpaceShopConsolePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const sp = await searchParams
  const activeTab = toShopTab(sp.tab)

  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()
  // The Shop is a Business-account surface (business / nonprofit types), like the /manage console.
  if (!isConsoleSpaceType(space.type)) notFound()
  // Shop is now a gateable function: a real manager who fails the `shop` gate (turned off, or their space
  // role is below the min-role) is denied. A staff previewer keeps read-only access (writes re-gate below).
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'shop', caps.role)) notFound()

  const brandName = space.brandName ?? space.name
  const consoleHref = `/spaces/${slug}/settings/shop`
  const readOnly = !canManage && staffViewing
  // A Space below Business lists as inquiries (Message to buy). The console offers checkout here, in
  // place of the payout prompt, which only matters once the plan takes payment (design §7).
  const canTakePayment = await spaceCanTakePayments(space.id, { plan: space.plan ?? null })
  const upgrade =
    !canTakePayment && !readOnly
      ? {
          target: { spaceSlug: slug, canUpgrade: !!viewerProfileId && space.ownerProfileId === viewerProfileId },
          offer: await loadUpgradeOffer(),
        }
      : null

  return (
    <ConsoleDashboardTemplate
      back={consoleBack(slug, 'offerings')}
      eyebrow={brandName}
      title={TAB_COPY[activeTab].title}
      description={TAB_COPY[activeTab].description}
      actions={
        activeTab === 'catalog' && !readOnly ? (
          // ONE primary action, top right (LIVE-3293): every seller admin leads with it. A bookable
          // service keeps its own guided way in, the Service Spark (docs/STUDIO.md §0, ADR-986).
          <div className="flex flex-wrap gap-2">
            <Link href={`/spaces/${slug}/settings/services/new`} className={buttonClasses('secondary', 'md')}>
              <CalendarClock className="mr-1.5 h-4 w-4" aria-hidden />
              Add a service
            </Link>
            <Link href={`${consoleHref}/items/new`} className={buttonClasses('primary', 'md')}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden />
              Add an item
            </Link>
          </div>
        ) : undefined
      }
      stats={
        <Suspense fallback={<StatsSkeleton />}>
          <ShopStats spaceId={space.id} />
        </Suspense>
      }
      width="wide"
    >
      {readOnly && (
        <p className="rounded-card border border-border bg-surface-elevated/50 px-3 py-2 text-meta text-subtle">
          You are viewing this space as staff. Changes are turned off.
        </p>
      )}
      <ShopTabs consoleHref={consoleHref} active={activeTab} />

      {upgrade && activeTab !== 'storefront' ? <ShopUpgradeMoment setup={upgrade} /> : null}
      {!upgrade && activeTab !== 'storefront' && (
        <Suspense fallback={null}>
          <SpacePayoutSetupPrompt
            space={space}
            viewerProfileId={viewerProfileId}
            channels={['orders', 'bookings']}
            className="mt-4"
          />
        </Suspense>
      )}

      <Suspense fallback={<TabSkeleton />}>
        {activeTab === 'catalog' && (
          <CatalogTab
            slug={slug}
            spaceId={space.id}
            readOnly={readOnly}
            shopTabPublished={readStorefrontConfig(space.preferences).published}
            canTakePayment={canTakePayment}
            query={readCatalogQuery(sp)}
          />
        )}
        {activeTab === 'orders' && (
          <OrdersTab
            spaceId={space.id}
            slug={slug}
            readOnly={readOnly}
            canRefund={canManage && caps.role === 'admin'}
            query={readOrdersQuery(sp)}
          />
        )}
        {activeTab === 'storefront' && (
          <StorefrontTab slug={slug} spaceId={space.id} preferences={space.preferences} readOnly={readOnly} />
        )}
      </Suspense>
    </ConsoleDashboardTemplate>
  )
}

function usd(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

// The live earnings band for THIS space's commerce (settled orders). Fail-safe to zeros.
async function ShopStats({ spaceId }: { spaceId: string }) {
  const e = await readCompleteSpaceEarnings(spaceId)
  return (
    <>
      <StatCard size="sm" label="Net earned" value={e ? usd(e.netCents) : 'Unavailable'} icon={Wallet} />
      <StatCard size="sm" label="Gross sales" value={e ? usd(e.grossCents) : 'Unavailable'} icon={Coins} />
      <StatCard size="sm" label="Orders" value={e ? e.orderCount : 'Unavailable'} icon={Receipt} />
    </>
  )
}

function StatsSkeleton() {
  return (
    <>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-card bg-surface-elevated/50" />
      ))}
    </>
  )
}

function TabSkeleton() {
  return <div className="mt-4 h-40 animate-pulse rounded-card bg-surface-elevated/50" />
}
