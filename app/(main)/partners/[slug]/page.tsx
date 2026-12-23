import { safeWebsite } from '@/lib/profiles/website'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { MapPin, Globe, Ticket, ScanLine } from 'lucide-react'
import { getMyLoyalty, getPartnerView } from '@/lib/partners/read'
import { getMyProfileId } from '@/lib/auth'
import { LoyaltyStamps } from './loyalty-stamps'
import { DetailTemplate } from '@/components/templates/detail-template'
import { resolveDetailHero } from '@/lib/layout/detail-hero'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { RowCard } from '@/components/cards/row-card'

export const dynamic = 'force-dynamic'

// This app-shell page was the twin of /discover/partners/<slug>, which merged into /discover/spaces
// (2026-10-14). The member page is now the only partner page, and it stays out of the index (robots.ts
// disallows /partners), so it declares no canonical.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const partner = await getPartnerView(slug)
  if (!partner) return { title: 'Partner not found', robots: { index: false, follow: false } }
  const where = partner.city ? ` in ${partner.city}` : ''
  const full =
    partner.description ?? `${partner.name}${where}: a Frequency partner with member offers.`
  const description = full.length > 155 ? `${full.slice(0, 152).trimEnd()}…` : full
  return {
    title: partner.name,
    description,
  }
}

// Partner detail (Phase 3 partners module): a business + its live member offers.
export default async function PartnerPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const partner = await getPartnerView(slug)
  if (!partner) notFound()

  // The standard entity cover (PROG-P5, ADR-1136). Partners carry no image column, so the ladder
  // is the operator's /partners Settings image or nothing — a visual no-op until one is set.
  const hero = await resolveDetailHero(`/partners/${slug}`)

  // LIVE-710: loyalty cards sit apart from the plain offers, with the viewer's stamps.
  const cards = partner.offers.filter((o) => o.visitsRequired)
  const offers = partner.offers.filter((o) => !o.visitsRequired)
  const me = cards.length > 0 ? await getMyProfileId() : null
  const stamps = me ? await getMyLoyalty(me, partner.id, cards) : new Map()

  return (
    <div>
      <DetailTemplate
        {...hero}
        back={{ href: '/partners', label: 'All partners' }}
        title={partner.name}
        badges={
          partner.category ? (
            <span className="text-meta px-1.5 py-0.5 rounded-md bg-surface-elevated text-muted font-medium capitalize">
              {partner.category}
            </span>
          ) : undefined
        }
        subtitle={
          <div className="flex items-center gap-4 flex-wrap">
            {partner.city && (
              <Link
                href="/partners"
                className="flex items-center gap-1 hover:text-primary-strong transition-colors"
              >
                <MapPin className="w-3 h-3 shrink-0" />
                {partner.city}
              </Link>
            )}
            {partner.address && <span>{partner.address}</span>}
            {safeWebsite(partner.website) && (
              <a
                href={safeWebsite(partner.website)?.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 hover:text-primary-strong transition-colors"
              >
                <Globe className="w-3 h-3 shrink-0" />
                Website
              </a>
            )}
          </div>
        }
      >
        {partner.description && (
          <p className="mt-1 text-body-sm text-text leading-relaxed max-w-2xl">
            {partner.description}
          </p>
        )}

        {cards.length > 0 && (
          <div className="border-t border-border mt-6 pt-6">
            <SectionHeader title="Loyalty" count={cards.length} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {cards.map((c) =>
                me ? (
                  <LoyaltyStamps
                    key={c.id}
                    offerId={c.id}
                    title={c.title}
                    visits={stamps.get(c.id)?.visits ?? 0}
                    required={c.visitsRequired as number}
                  />
                ) : (
                  <RowCard
                    key={c.id}
                    href={`/sign-in?next=/partners/${partner.slug}`}
                    anchor={
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
                        <Ticket className="h-4 w-4" />
                      </div>
                    }
                    title={c.title}
                    context={`Earned after ${c.visitsRequired} visits. Sign in to collect stamps.`}
                    description={c.description ?? undefined}
                  />
                ),
              )}
            </div>
          </div>
        )}

        <div className="border-t border-border mt-6 pt-6">
          <SectionHeader title="Member offers" count={offers.length} />

          {offers.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="No offers right now"
              description="This partner has nothing live at the moment. Browse the other partners while you wait."
              action={
                <Link
                  href="/partners"
                  className="inline-flex items-center gap-1.5 rounded-control border border-border px-4 py-2 text-body-sm font-medium text-text transition-colors hover:bg-surface-elevated"
                >
                  Browse partners
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {offers.map((o) => (
                <RowCard
                  key={o.id}
                  href="/partners"
                  anchor={
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
                      <Ticket className="h-4 w-4" />
                    </div>
                  }
                  title={o.title}
                  // LIVE-673: a Quest sponsor reward says which Quest earns it.
                  context={o.quest ? `For finishing ${o.quest.name}` : (o.memberTerms ?? undefined)}
                  description={(o.quest ? o.memberTerms : o.description) ?? o.description ?? undefined}
                />
              ))}
            </div>
          )}

          <p className="mt-4 flex flex-wrap items-center gap-1 text-meta text-subtle">
            <ScanLine className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Tap this partner&apos;s plaque or{' '}
            <Link
              href="/scan?hint=partner"
              className="font-semibold text-primary-strong hover:underline"
            >
              scan their code
            </Link>{' '}
            in person to claim an offer and earn Zaps.
          </p>
        </div>
      </DetailTemplate>
    </div>
  )
}
