import { gatheringInvitation, type PublicGathering } from '@/lib/events/gathering-invitation'
import { GatheringLinks } from '@/components/launch/gathering-links'
import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pencil, ScanLine } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { DashboardTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { SectionHeader } from '@/components/ui/section-header'
import { Skeleton } from '@/components/ui/skeleton'
import { EventSettingsModule } from '@/components/admin/modules/event-settings-module'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { EVENT_HUB_SECTIONS, asEventHubSection, type EventHubSection } from './hub'
import { EventMemberViewer } from './event-member-viewer'
import { EventBroadcastSection } from './broadcast-section'
import { RefundsOwedNotice } from './refunds-owed'
import { EventDangerZone } from './event-danger-zone'
import { EventDoorSection } from './door-section'
import { getCallerProfile, getMyProfileId } from '@/lib/auth'
import { doorAccess } from '@/lib/events/door-access'
import { spaceTeamIds, spaceTeamPeople } from '@/lib/threads/team'
import { ItemThread } from '@/components/threads/item-thread'
import { resolveHostingSpaceIdFromRow } from '@/lib/events/host-space'
import {
  HomeStatsStrip,
  RsvpBreakdownSection,
  RosterSection,
  InvitedGuestsSection,
  ApprovalsSection,
  FollowUpSection,
  QuestionnaireSection,
  TicketTiersSection,
  DispatchesSection,
} from './sections'

// The event MANAGE HUB (Events manage overhaul; formerly the flat Host Manage Dashboard,
// EVENTS-REWORK A2). ONE master dashboard for an event, restructured on the Space /manage
// model (space-hub.ts): a pill sub-menu navigates the areas via `?section=` (server-rendered,
// shareable), and the old standalone Message Attendees page is folded in — the message center
// leads the Home tab, right under a compact stat strip (owner directive: messaging up front,
// smaller stat boxes). /manage/crm now redirects here. Still the bespoke event dashboard the
// menu contract carves out (MENU-CONTRACT.md): the hub sections are a route-local grouping,
// not a module catalog.
//
//   Home      → the at-a-glance strip (core stats + page views, compact tiles) + the message
//               center (the shared LeaderCrmViewer over the going/maybe roster).
//   Guests    → RSVP status, the roster, captured guests, the approval queue, follow-ups.
//   Questions → questionnaire authoring + responses + CSV export.
//   Tickets   → named ticket tiers (only while ticketing is enabled).
//   Updates   → sent Event Dispatches.
//   Settings  → the full in-place event editor (the SAME event.settings module the admin rail
//               mounts — the catalog module, not a parallel form), plus the danger zone: cancel,
//               delete, and duplicate. This is the ONE event editor since LIVE-237 (ADR-1333):
//               /events/[slug]/edit (EventForm in edit mode) and /events/[slug]/settings (a Basics
//               + Danger console over the same module) both retired here, and the Journey picker
//               the edit page alone carried moved into the manifest (event.ts `journeyId`).
//
// Gated to the host/cohost; anyone else gets a 404 (we never confirm a private event exists).
// Speed is structural (PAGE-FRAMEWORK §5): the shell + nav paint immediately; every section
// streams behind its own <Suspense>.

export const metadata = {
  title: 'Manage event',
}

function SectionFallback() {
  return <Skeleton className="h-40 rounded-card" />
}

/** The pill sub-menu (the Space HubNav pattern, same classes): one tab per manage area. */
function EventHubNav({ slug, section }: { slug: string; section: EventHubSection }) {
  const sections = EVENT_HUB_SECTIONS.filter((s) => s.key !== 'tickets' || TICKETING_ENABLED)
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Manage areas">
      {sections.map((s) => {
        const on = s.key === section
        return (
          <Link
            key={s.key}
            href={`/events/${slug}/manage?section=${s.key}`}
            scroll={false}
            aria-current={on ? 'page' : undefined}
            className={
              'rounded-pill px-3 py-1.5 text-body-sm font-medium transition-colors ' +
              (on
                ? 'bg-primary text-on-primary'
                : 'border border-border text-muted hover:bg-surface-elevated hover:text-text')
            }
          >
            {s.label}
          </Link>
        )
      })}
    </nav>
  )
}

export default async function ManageEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ section?: string }>
}) {
  const { slug } = await params
  const { section: rawSection } = await searchParams
  const admin = createAdminClient()

  const { data: ev } = await admin
    .from('events')
    .select('id, title, slug, is_cancelled, space_id, host_space_id, host_id, visibility, status, removed_at, starts_at, ends_at')
    .eq('slug', slug)
    .maybeSingle()
  if (!ev) notFound()

  const event = ev as PublicGathering & { title: string; space_id: string | null; host_space_id: string | null }

  // Gate: only the host, a cohost, or someone who runs the event's circle (the
  // 'event.editSettings' capability) may manage it. 404 (not 403) so a private
  // event slug never leaks via this route.
  const caps = await getEventCapabilities(event.id)
  if (!caps.has('event.editSettings')) {
    const actor = await getMyProfileId()
    if (!actor || (await doorAccess(event.id, actor)) !== 'cohost') notFound()
    // A cohost can open the door without receiving the owner's CRM or financial controls.
    // A document navigation is required for the scanner's camera permissions.
    return (
      <DashboardTemplate eyebrow="Manage event" title={event.title} description="Cohost access"
        back={{ href: `/events/${event.slug}`, label: 'Back to event' }} width="default">
        {event.is_cancelled ? <p>This event has been cancelled.</p> : (
          <Button asChild><a href={`/scan/door/${event.slug}`}><ScanLine aria-hidden />Scan tickets</a></Button>
        )}
      </DashboardTemplate>
    )
  }

  // The door has its own, narrower gate (lib/events/door-access.ts): a Space editor who does not hold
  // Events manages the event and cannot scan. Offer the scanner only to someone it will open for.
  const actorId = await getMyProfileId()
  const canScan = !!(await doorAccess(event.id, actorId))
  const invitation = gatheringInvitation(event, actorId, new Date())

  // The team thread (LIVE-2527) belongs to the Space that hosts the event, and only its team sees it.
  // The one resolver excludes the root tenant, so a personal event has no team thread (LIVE-075).
  const threadSpaceId = await resolveHostingSpaceIdFromRow(event)
  const viewer = threadSpaceId ? await getCallerProfile() : null
  const onTeam = !!(viewer && threadSpaceId && (await spaceTeamIds(threadSpaceId)).has(viewer.id))
  const team = onTeam && threadSpaceId && viewer ? await spaceTeamPeople(threadSpaceId, viewer.id) : []

  let section = asEventHubSection(rawSection)
  if (section === 'tickets' && !TICKETING_ENABLED) section = 'home'
  const blurb = EVENT_HUB_SECTIONS.find((s) => s.key === section)?.blurb

  return (
    <DashboardTemplate
      eyebrow="Manage event"
      title={event.title}
      description="Your behind-the-scenes view: who is coming, what they told you, and a direct line to reach them."
      back={{ href: `/events/${event.slug}`, label: 'Back to event' }}
      width="default"
      actions={
        <div className="flex flex-wrap gap-2">
          {/* The door scanner (LIVE-4170). A plain <a>, not a Link: the scanner needs its own document to
              get the camera=(self) policy (next.config.ts CAMERA_ROUTES). */}
          {canScan && (
            <Button asChild size="sm">
              <a href={`/scan/door/${event.slug}`}>
                <ScanLine className="h-3.5 w-3.5" aria-hidden /> Scan tickets
              </a>
            </Button>
          )}
          <Button asChild variant="secondary" size="sm">
            <Link href={`/events/${event.slug}/manage?section=settings`}>
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit details
            </Link>
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <EventHubNav slug={event.slug} section={section} />
        {blurb && section !== 'home' && <p className="max-w-2xl text-body-sm text-muted">{blurb}</p>}
      </div>

      {section === 'home' && (
        <>
          {/* Refunds still owed on a cancelled event (scan2 L6-04). Nothing for a live event. */}
          <Suspense fallback={null}>
            <RefundsOwedNotice eventId={event.id} />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-20 rounded-xl" />}>
            <HomeStatsStrip eventId={event.id} slug={event.slug} />
          </Suspense>
          {invitation?.step === 'invite' && <GatheringLinks links={invitation.links} />}
          {invitation && invitation.step !== 'invite' && (
            <Button asChild variant="secondary" size="sm">
              <Link href={invitation.href}>
                {invitation.step === 'door' ? 'Check in guests' : 'Plan the next gathering'}
              </Link>
            </Button>
          )}
          {/* The door code (LIVE-945): print it or write it to a tag; a tap is the check-in. */}
          <Suspense fallback={<Skeleton className="h-40 rounded-card" />}>
            <EventDoorSection eventId={event.id} title={event.title} />
          </Suspense>
          <section>
            {/* The multi-channel broadcast composer (ADR-827 ruling 3): one message to the
                whole event audience over Email / Direct Message / Dispatch, Text coming
                soon. Streams behind its own Suspense (it loads the audience counts). */}
            <SectionHeader title="Message everyone" />
            <Suspense fallback={<Skeleton className="h-56 rounded-card" />}>
              <EventBroadcastSection eventId={event.id} slug={event.slug} />
            </Suspense>
          </section>
          <section>
            <SectionHeader title="Message center" />
            <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
              <EventMemberViewer eventId={event.id} slug={event.slug} />
            </Suspense>
          </section>
          {onTeam && threadSpaceId && (
            <section>
              <SectionHeader title="Team thread" />
              <ItemThread subjectType="event" subjectId={event.id} spaceId={threadSpaceId} people={team} placeholder="Write to your team about this event" />
            </section>
          )}
        </>
      )}

      {section === 'guests' && (
        <>
          <section>
            <SectionHeader title="RSVP status" />
            <Suspense fallback={<SectionFallback />}>
              <RsvpBreakdownSection eventId={event.id} />
            </Suspense>
          </section>
          <section>
            <SectionHeader title="Roster" />
            <Suspense fallback={<SectionFallback />}>
              <RosterSection eventId={event.id} slug={event.slug} />
            </Suspense>
          </section>
          <section>
            <SectionHeader title="Invited guests" />
            <Suspense fallback={<SectionFallback />}>
              <InvitedGuestsSection eventId={event.id} />
            </Suspense>
          </section>
          <section>
            <SectionHeader title="Approval queue" />
            <Suspense fallback={<SectionFallback />}>
              <ApprovalsSection eventId={event.id} slug={event.slug} />
            </Suspense>
          </section>
          <section>
            <SectionHeader title="Follow up" />
            <Suspense fallback={<SectionFallback />}>
              <FollowUpSection eventId={event.id} />
            </Suspense>
          </section>
        </>
      )}

      {section === 'questions' && (
        <section>
          <SectionHeader title="Questionnaire" />
          <Suspense fallback={<SectionFallback />}>
            <QuestionnaireSection eventId={event.id} slug={event.slug} eventTitle={event.title} />
          </Suspense>
        </section>
      )}

      {section === 'tickets' && TICKETING_ENABLED && (
        <section>
          <SectionHeader title="Ticket tiers" />
          <Suspense fallback={<SectionFallback />}>
            <TicketTiersSection eventId={event.id} slug={event.slug} />
          </Suspense>
        </section>
      )}

      {section === 'updates' && (
        <section>
          <SectionHeader title="Sent Dispatches" />
          <Suspense fallback={<SectionFallback />}>
            <DispatchesSection eventId={event.id} />
          </Suspense>
        </section>
      )}

      {section === 'settings' && (
        <section>
          {/* The SAME inline event.settings module the admin rail mounts (module-map), in the
              entity-console card treatment — the catalog module is the one event editor, never a
              parallel form (MENU-CONTRACT). It reads the event scope from the live path and
              self-gates; autosaves in place. */}
          <SectionHeader title="Event settings" />
          <div className="rounded-card border border-border bg-surface p-5 lift-1">
            <EventSettingsModule />
          </div>
          {/* Beside the rail, not in it (STUDIO: a non-field control goes beside the rail): the
              duplicate door and the two destructive actions the retired edit and settings pages
              held. Each action re-checks its own gate server-side. */}
          <EventDangerZone eventId={event.id} slug={event.slug} title={event.title} isCancelled={!!event.is_cancelled} />
        </section>
      )}
    </DashboardTemplate>
  )
}
