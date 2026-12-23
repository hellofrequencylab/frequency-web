import { SearchConnectionNotice } from '@/components/spaces/search-connection-notice'
import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import {
  Building2,
  Users,
  Settings2,
  Crown,
  Plus,
  Globe,
  ShoppingBag,
  CalendarCheck,
  Ticket,
  Contact,
} from 'lucide-react'
import { IndexTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EntityCard } from '@/components/cards/entity-card'
import { getMyProfileId } from '@/lib/auth'
import { listOperatedSpaces, type OperatedSpace } from '@/lib/spaces/operated'
import { syncSpaceTeamRooms } from '@/lib/spaces/membership'
import { spaceConversationHrefForViewer } from '@/lib/comms/conversations'
import { planHrefForViewer } from '@/lib/calendar/plan-notify'
import { spaceNoticeHrefForViewer } from '@/lib/spaces/notice-href'
import { spaceTypeLabel } from '@/components/spaces/space-type'
import { newSpacePlanLine } from '@/lib/core/launch-dates'
import { readPickSpace, type PickSpace } from '@/lib/spaces/pick-space'

// "Spaces you run" — the operator's FRONT DOOR to the Spaces they own or admin (the hub the
// operator-context switcher links to as "Manage your spaces"). Distinct from /spaces/directory
// (browse the whole network) and /admin/spaces (the platform-wide operator table): this is the
// person's OWN set, each card opening that Space's /manage console.
//
// Composed, not authored (PAGE-FRAMEWORK §3): the Index template provides the header grammar and
// each Space renders through the shared EntityCard. The list is naturally scoped to the Spaces the
// caller operates (listOperatedSpaces re-derives ownership + active-admin membership from the DB),
// so the gate is simply "signed in". FRAMING note: this hub reads the operator set from real
// authority, never from the context cookie.

// Found by check:seo Scan C on the run that first looked outside app/(marketing) (2026-08-05).
// The gate here is "signed in", which this page applies by SCOPING rather than by redirecting, so
// an anonymous crawler gets a real 200 with an empty operator hub on it. It is not robots-disallowed
// (a blanket /spaces rule would deindex the public Space profiles), so the declaration has to live
// here: noindex so the empty shell never enters the index, follow so the links out still count.
export const metadata = {
  title: 'Spaces you run',
  description: 'Open the management console for any Space you own or help run.',
  robots: { index: false, follow: true },
}

// A dimension-matched skeleton grid — same shape/spacing as the real card grid, so the streamed
// grid lands with no layout shift (PAGE-FRAMEWORK §5.4).
function GridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 @lg:grid-cols-2 @2xl:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-40 rounded-2xl" />
      ))}
    </div>
  )
}

/** The brand anchor: the Space's logo (a plain <img>, like BrandMark/SpaceCard — an arbitrary
 *  operator URL), or a neutral building chip fallback. Decorative (alt=""): the card title carries
 *  the name, so the anchor is not announced twice. */
function SpaceAnchor({ logoUrl }: { logoUrl: string | null }) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- operator-supplied Space logo URL, not a build-time asset (matches BrandMark / SpaceCard)
      <img
        src={logoUrl}
        alt=""
        className="h-11 w-11 rounded-control border border-border bg-surface object-contain"
      />
    )
  }
  return (
    <span
      className="flex h-11 w-11 items-center justify-center rounded-control bg-surface-elevated text-subtle"
      aria-hidden
    >
      <Building2 className="h-5 w-5" />
    </span>
  )
}

/** One "space you run" card — a thin composition of the shared EntityCard, linking to that Space's
 *  /manage console. The type badge + an owner/admin marker + a member count read in the meta row. */
function OperatedSpaceCard({ space, then }: { space: OperatedSpace; then: string | null }) {
  const memberLabel =
    space.memberCount != null
      ? `${space.memberCount} ${space.memberCount === 1 ? 'member' : 'members'}`
      : null
  return (
    <EntityCard
      href={then ? `/spaces/${space.slug}${then}` : space.manageHref}
      anchor={<SpaceAnchor logoUrl={space.logoUrl} />}
      title={space.name}
      badge={
        <span className="shrink-0 rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-semibold text-muted">
          {spaceTypeLabel(space.type)}
        </span>
      }
      context={space.via === 'owner' ? 'You own this Space' : 'You help run this Space'}
      meta={
        <>
          <span className="flex items-center gap-1">
            {space.via === 'owner' ? (
              <Crown className="h-3 w-3" aria-hidden />
            ) : (
              <Settings2 className="h-3 w-3" aria-hidden />
            )}
            {space.via === 'owner' ? 'Owner' : 'Admin'}
          </span>
          {memberLabel && (
            <span className="flex items-center gap-1">
              <Users className="h-3 w-3" aria-hidden />
              {memberLabel}
            </span>
          )}
        </>
      }
    />
  )
}

// What a Business Space gives an operator — the concrete, benefit-led points on the no-spaces splash.
// Plain nouns, one honest benefit each (CONTENT-VOICE §3/§5, no hype words, no em dashes).
const SPACE_BENEFITS = [
  { Icon: Globe, title: 'One branded page', body: 'Everything you offer on a single page your people can find and share.' },
  { Icon: CalendarCheck, title: 'Bookings and payments', body: 'Take appointments and get paid without bolting on another tool.' },
  { Icon: ShoppingBag, title: 'A Shop that sells', body: 'List your products and services in the network members already browse.' },
  { Icon: Ticket, title: 'Events and tickets', body: 'Run an event and sell tickets from the same page you already keep.' },
  { Icon: Contact, title: 'One place for your people', body: 'Every contact, lead, and member tracked in your own CRM.' },
] as const

// The no-spaces splash — the operator has nothing to manage yet, so this SELLS the Business Space
// instead of showing a dead end. Composed from the kit (the card shell + the shared button classes),
// benefit-led in the camp-counselor voice: concrete usage, no hype, no narrated feelings, no em dashes.
// Primary CTA opens the same create flow as the header action; the secondary points to the directory.
function NoSpacesSplash() {
  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface p-8 sm:p-10">
      <div className="max-w-2xl">
        <p className="mb-2 eyebrow text-primary-strong">Go Business</p>
        <h2 className="text-balance text-display-h3 font-bold text-text">Run your whole business here</h2>
        <p className="mt-3 text-body leading-relaxed text-muted">
          You do not run any Spaces yet. A Business Space is one page for everything you sell, everyone
          you serve, and every event you run. Your people find it in the same network they already
          browse, so getting listed is getting discovered.
        </p>
      </div>

      <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {SPACE_BENEFITS.map(({ Icon, title, body }) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-text">{title}</p>
              <p className="mt-0.5 text-body-sm leading-relaxed text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-9 flex flex-wrap items-center gap-4">
        <Link href="/spaces/new" className={buttonClasses('primary', 'md')}>
          <Plus className="h-4 w-4" aria-hidden />
          Create a Space
        </Link>
        <Link href="/spaces/directory" className={buttonClasses('secondary', 'md')}>
          Browse the directory
        </Link>
        <p className="text-body-sm text-subtle">{`${newSpacePlanLine()}. One connected network, shared discovery.`}</p>
      </div>
    </section>
  )
}

async function OperatedGrid({ profileId, pick }: { profileId: string | null; pick: PickSpace | null }) {
  const spaces = await listOperatedSpaces(profileId)

  if (spaces.length === 0) {
    return <NoSpacesSplash />
  }

  // A Space made before team rooms existed gets its room the first time someone who runs it lands
  // here (LIVE-2529). After the response, so the page never waits on it; a re-run writes nothing.
  after(() => syncSpaceTeamRooms(spaces.map((s) => s.id)))

  // The container-query grid (each card sizes to the grid, not the viewport) stays portable across
  // rail/no-rail widths (PAGE-FRAMEWORK ADR-295).
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-6 @lg:grid-cols-2 @2xl:grid-cols-3">
        {spaces.map((space) => (
          <OperatedSpaceCard key={space.id} space={space} then={pick?.then ?? null} />
        ))}
      </div>
    </div>
  )
}

export default async function SpacesOperatingPage({
  searchParams,
}: {
  searchParams?: Promise<{ search?: string | string[]; conversation?: string | string[]; plan?: string | string[]; notice?: string | string[]; ref?: string | string[]; then?: string | string[] }>
}) {
  const sp = await searchParams
  const outcome = sp?.search
  // Gate: signed in. The list is naturally scoped to the Spaces the caller operates.
  const profileId = await getMyProfileId()

  // EMAIL-074: a reply bell on a Space-lane thread carries only the thread id, so it lands here and is
  // sent on to that Space's own conversations. Only the thread's owner or assignee is sent on; anyone
  // else (or a miss) just sees the hub.
  const conversation = typeof sp?.conversation === 'string' ? sp.conversation : null
  if (conversation) {
    const href = await spaceConversationHrefForViewer(conversation, profileId)
    if (href) redirect(href)
  }
  // LIVE-2524: a tag on a Plan carries only the Plan id; it opens in the console of the team the
  // person works the Plan from, or (a miss) the hub.
  const plan = typeof sp?.plan === 'string' && /^[0-9a-f-]{36}$/i.test(sp.plan) ? sp.plan : null
  if (plan) {
    const href = await planHrefForViewer(plan, profileId)
    if (href) redirect(href)
  }

  // A partner, listing or chapter notice carries only an id; it opens the screen where the person can act.
  if (sp?.notice) {
    const href = await spaceNoticeHrefForViewer(sp.notice, sp.ref, profileId)
    if (href) redirect(href)
  }

  // SCAN-1638: a /pricing button (a Founding Year, an add-on) sent someone who runs several Spaces here to pick one.
  // Say what they are picking for, and send each card straight to that page inside the Space.
  const pick = readPickSpace(sp?.then)

  // A list of the Spaces you run needs no photo band (owner, 2026-10-14, SCAN-878): the plain title, the
  // one-line meta and Create a space.

  return (
    <IndexTemplate
      title={pick ? `Pick the Space for ${pick.label}` : 'Spaces you run'}
      description={
        pick
          ? 'You run more than one Space. Choose the one this is for and we will open the right page inside it.'
          : 'Open the management console for any Space you own or help run. This is your front door to the spaces you operate, separate from the directory you browse.'
      }
      action={
        <Link href="/spaces/new" className={buttonClasses('primary', 'md')}>
          <Building2 className="h-4 w-4" aria-hidden />
          Create a Space
        </Link>
      }
    >
      <SearchConnectionNotice outcome={outcome} />
      <Suspense fallback={<GridSkeleton />}>
        <OperatedGrid profileId={profileId} pick={pick} />
      </Suspense>
    </IndexTemplate>
  )
}
