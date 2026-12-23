import { formatDateShort } from '@/lib/format-date'
import Link from 'next/link'
import { cardFeePassThroughFrom } from '@/lib/billing/card-fee'
import {
  Check,
  Star,
  Clock,
  Users,
  Megaphone,
  Radio,
  MessageSquare,
  Zap,
  Eye,
  Hourglass,
  UserCheck,
  Ticket,
} from 'lucide-react'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { StatCard } from '@/components/ui/stat-card'
import { PersonCard } from '@/components/cards/person-card'
import {
  loadRoster,
  loadPendingApprovals,
  loadQuestionnaire,
  loadSentDispatches,
  loadPageViews,
  loadRsvpBreakdown,
  loadFollowUps,
  type ManageGuest,
} from './load'
import { tierBreakdown } from './roster-tiers'
import { RosterCsvButton, type RosterCsvRow } from './roster-csv-button'
import { ResendTicketButton } from './resend-ticket-button'
import { RefundTicketFromRosterButton } from './refund-ticket-button'
import { CompTicketForm, ReleaseCompButton, TransferTicketButton, type CompTierOption } from './ticket-holder-buttons'
import { loadEventCoreStats } from '@/lib/events/event-stats'
import {
  loadEventCrmAccess,
  EVENT_CRM_LOCKED_MESSAGE,
  EVENT_CRM_UPSELL_LINE,
  EVENT_CRM_UPSELL_HREF,
} from '@/lib/events/crm-access'
import { EventCoreStatsCards } from '@/components/events/event-core-stats'
import { TICKETING_ENABLED } from '@/lib/events/ticketing'
import { ApproveButton, DeclineButton } from './approve-button'
import { AttendedButton } from './attended-button'
import { CsvExportButton } from './csv-export-button'
import { QuestionEditor } from './question-editor'
import { FollowUpButton } from './follow-up-button'
import { TicketTiersPanel } from './ticket-tiers-panel'
import { listEventTicketTiers } from '@/lib/events/ticket-tiers'
import { loadSpaceAccessContext, loadTicketTierUpgrade } from '@/lib/events/ticket-space-access'
import { getCallerProfile } from '@/lib/auth'
import { listEventGuests, type EventGuestListItem, type GuestRsvpStatus } from '@/lib/events/guests'

// The Manage Dashboard's body sections (EVENTS-REWORK A2). Each is an async Server
// Component that fetches its own slice, so the page can stream them behind their
// own <Suspense> (PAGE-FRAMEWORK §5). The page already authorized the caller as
// host/cohost; these only read.

function fmtDate(iso: string): string {
  return formatDateShort(iso)
}

function money(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)
}

const STATUS_CHIP: Record<
  ManageGuest['status'],
  { Icon: typeof Check; cls: string; label: string }
> = {
  going: { Icon: Check, cls: 'bg-success-bg text-success', label: 'Going' },
  maybe: { Icon: Star, cls: 'bg-primary-bg text-primary-strong', label: 'Interested' },
  waitlist: { Icon: Clock, cls: 'bg-surface-elevated text-muted', label: 'Waitlist' },
  not_going: { Icon: Users, cls: 'bg-surface-elevated text-subtle', label: 'Not going' },
}

function GuestName({ guest }: { guest: ManageGuest }) {
  // A signed-out guest has no profile to link to. The marker is there so the host reads the missing
  // link and missing avatar as "this person has no account yet" rather than as a broken row — and
  // so they know this seat is reachable only by email.
  const guestMarker = guest.profileId === null && (
    <span className="ml-2 shrink-0 rounded-pill bg-surface-elevated px-1.5 py-0.5 text-2xs font-semibold text-muted">
      No account
    </span>
  )

  return guest.handle ? (
    <Link href={`/people/${guest.handle}`} className="block truncate font-medium text-text hover:underline">
      {guest.displayName}
    </Link>
  ) : (
    <span className="flex min-w-0 items-center">
      <span className="truncate font-medium text-text">{guest.displayName}</span>
      {guestMarker}
    </span>
  )
}

// ── Roster ──────────────────────────────────────────────────────────────────

function RosterGroup({
  title,
  guests,
  eventId,
  slug,
}: {
  title: string
  guests: ManageGuest[]
  eventId: string
  slug: string
}) {
  if (guests.length === 0) return null
  return (
    <div>
      <SectionHeader title={title} count={guests.length} />
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
        {guests.map((g) => {
          const chip = STATUS_CHIP[g.status]
          return (
            /* Keyed on the SEAT, not the profile: a guest seat has no profileId, so keying on it
               would give every guest in the list the same `null` key, and an RSVP row and a ticket
               row are two id spaces (PROG-GD4). */
            <li key={`${g.seat.kind}:${g.seat.id}`} className="flex items-center gap-3 px-4 py-3">
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 text-2xs font-semibold ${chip.cls}`}
              >
                <chip.Icon className="h-3 w-3" />
                {chip.label}
              </span>
              <div className="min-w-0 flex-1">
                <GuestName guest={g} />
                {(g.ticket || g.seat.kind === 'ticket') && (
                  /* What they hold (LIVE-2548): the tier, how many seats, and what they paid. A ticket
                     holder has no RSVP row (LIVE-317); a member with both carries the ticket here. */
                  <span className="ml-2 inline-flex items-center gap-1 rounded-pill bg-surface-elevated px-1.5 py-0.5 text-2xs font-semibold text-muted">
                    <Ticket className="h-3 w-3" />
                    {g.ticket?.tierName ?? 'Ticket'}
                    {g.ticket && g.ticket.qty > 1 ? ` ×${g.ticket.qty}` : ''}
                    {g.ticket && g.ticket.amountCents > 0 ? ` · ${money(g.ticket.amountCents, g.ticket.currency)}` : ''}
                    {g.ticket?.comped ? ' · Comp' : ''}
                  </span>
                )}
                {g.plusOnes > 0 && (
                  <span className="ml-2 text-meta text-subtle">
                    +{g.plusOnes} {g.plusOnes === 1 ? 'guest' : 'guests'}
                    {g.plusOneNames.length > 0 && ` (${g.plusOneNames.join(', ')})`}
                  </span>
                )}
              </div>
              {/* TWO MARKS, SIDE BY SIDE (PROG-GD4). "Checked in" is the member's own record, the
                  ledger row that paid their Zaps; only a profile can hold it. "Attended" is the
                  host's, written to the seat row from the button beside it, and any seat can hold
                  it: a member, a guest RSVP, a ticket holder. Neither implies the other. */}
              {g.checkedIn && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-success-bg px-2 py-0.5 text-2xs font-semibold text-success">
                  <Zap className="h-3 w-3" />
                  Checked in
                </span>
              )}
              {g.attendedAt && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-primary-bg px-2 py-0.5 text-2xs font-semibold text-primary-strong">
                  <UserCheck className="h-3 w-3" />
                  Attended
                </span>
              )}
              {g.ticket && <ResendTicketButton eventId={eventId} ticketId={g.ticket.ticketId} />}
              {g.ticket && !g.attendedAt && (
                /* Move the seat to someone else (LIVE-2571). The payer stays on record for a refund. */
                <TransferTicketButton eventId={eventId} slug={slug} ticketId={g.ticket.ticketId} />
              )}
              {g.ticket?.comped && <ReleaseCompButton eventId={eventId} slug={slug} ticketId={g.ticket.ticketId} />}
              {g.ticket && g.ticket.amountCents > 0 && (
                /* The same refund the Sales list offers, where the host is already looking at the
                   holder. The action re-checks the caller and the money path server-side. */
                <RefundTicketFromRosterButton
                  ticketId={g.ticket.ticketId}
                  eventId={eventId}
                  slug={slug}
                  amountLabel={money(g.ticket.amountCents, g.ticket.currency)}
                />
              )}
              <AttendedButton eventId={eventId} slug={slug} seat={g.seat} attended={g.attendedAt != null} />
              <span className="shrink-0 text-meta text-muted">{fmtDate(g.createdAt)}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export async function RosterSection({ eventId, slug }: { eventId: string; slug: string }) {
  const [roster, tierRows] = await Promise.all([
    loadRoster(eventId),
    // The comp form is an extra on the roster: a failed tier read hides it, never the guest list.
    TICKETING_ENABLED ? listEventTicketTiers(eventId).catch((err: unknown) => {
          console.error('[tickets] comp form: tier read failed; the form is hidden', { eventId, err })
          return []
        }) : Promise.resolve([]),
  ])
  // People still waiting on the host are in the approval queue below, not on this list (LIVE-4707).
  const going = roster.filter((g) => g.status === 'going' && g.approvalStatus !== 'pending')
  const maybe = roster.filter((g) => g.status === 'maybe')
  const waitlist = roster.filter((g) => g.status === 'waitlist')
  // A comp takes a seat on one of the event's ticket types (LIVE-2571).
  const compTiers: CompTierOption[] = tierRows.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name }))
  const compForm = compTiers.length > 0 ? <CompTicketForm eventId={eventId} slug={slug} tiers={compTiers} /> : null

  if (going.length === 0 && maybe.length === 0 && waitlist.length === 0) {
    return (
      <div className="space-y-4">
        {compForm}
        <EmptyState
          variant="first-use"
          title="No RSVPs yet"
          description="When people respond, they show up here grouped by going, interested, and the waitlist."
        />
      </div>
    )
  }

  const tiers = tierBreakdown(roster)
  const csvRows: RosterCsvRow[] = [...going, ...maybe, ...waitlist].map((g) => ({
    name: g.displayName,
    email: g.guestEmail ?? '',
    status: STATUS_CHIP[g.status].label,
    tier: g.ticket ? (g.ticket.tierName ?? 'General') : '',
    tickets: g.ticket ? String(g.ticket.qty) : '',
    amount: g.ticket ? money(g.ticket.amountCents, g.ticket.currency) : '',
    attended: g.attendedAt ? 'Yes' : '',
    joined: fmtDate(g.createdAt),
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {tiers.length > 0 ? (
          /* Who holds what, per ticket type (LIVE-2548). */
          <ul className="flex flex-wrap gap-2" aria-label="Ticket holders by type">
            {tiers.map((t) => (
              <li key={t.tier} className="inline-flex items-center gap-1 rounded-pill bg-surface-elevated px-2.5 py-1 text-meta text-text">
                <Ticket className="h-3.5 w-3.5 text-muted" />
                <span className="font-semibold">{t.tier}</span>
                <span className="text-muted">
                  {t.seats} {t.seats === 1 ? 'ticket' : 'tickets'}
                  {t.holders !== t.seats ? `, ${t.holders} ${t.holders === 1 ? 'buyer' : 'buyers'}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <span />
        )}
        <span className="inline-flex flex-wrap items-center gap-2">
          {compForm}
          <RosterCsvButton rows={csvRows} fileName={`${slug || 'event'}-guests.csv`} />
        </span>
      </div>
      <RosterGroup title="Going" guests={going} eventId={eventId} slug={slug} />
      <RosterGroup title="Interested" guests={maybe} eventId={eventId} slug={slug} />
      <RosterGroup title="Waitlist" guests={waitlist} eventId={eventId} slug={slug} />
    </div>
  )
}

// ── Approval queue ────────────────────────────────────────────────────────────

export async function ApprovalsSection({ eventId, slug }: { eventId: string; slug: string }) {
  const pending = await loadPendingApprovals(eventId)

  if (pending.length === 0) {
    return (
      <EmptyState
        variant="cleared"
        title="Nobody is waiting"
        description="Requests to join show up here. Approve one and the guest is in (a full event still sends them to the waitlist)."
      />
    )
  }

  return (
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
      {pending.map((p) => (
        <li key={p.rsvpId} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            {p.handle ? (
              <Link href={`/people/${p.handle}`} className="block truncate font-medium text-text hover:underline">
                {p.displayName}
              </Link>
            ) : (
              <span className="block truncate font-medium text-text">{p.displayName}</span>
            )}
            <span className="text-meta text-subtle">requested {fmtDate(p.createdAt)}</span>
          </div>
          <ApproveButton eventId={eventId} slug={slug} rsvpId={p.rsvpId} />
          <DeclineButton eventId={eventId} slug={slug} rsvpId={p.rsvpId} name={p.displayName} />
        </li>
      ))}
    </ul>
  )
}

// ── Questionnaire: authoring + responses + CSV ────────────────────────────────

export async function QuestionnaireSection({
  eventId,
  slug,
  eventTitle,
}: {
  eventId: string
  slug: string
  eventTitle: string
}) {
  const { questions, responses } = await loadQuestionnaire(eventId)

  const fileName = `${slug || 'event'}-responses.csv`
  const columns = questions.map((q) => ({ id: q.id, prompt: q.prompt }))

  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Questions" count={questions.length} />
        <QuestionEditor eventId={eventId} slug={slug} questions={questions} />
      </div>

      {questions.length > 0 && (
        <div>
          <SectionHeader
            title="Responses"
            count={responses.length}
            action={
              <CsvExportButton
                rows={responses.map((r) => ({
                  displayName: r.displayName,
                  handle: r.handle,
                  answers: r.answers,
                }))}
                columns={columns}
                fileName={fileName}
              />
            }
          />
          {responses.length === 0 ? (
            <EmptyState
              variant="first-use"
              title="No answers yet"
              description={`When guests answer the questions for ${eventTitle}, every response lands here, ready to export.`}
            />
          ) : (
            <div className="overflow-x-auto rounded-card border border-border bg-surface">
              <table className="w-full text-left text-body-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 text-meta font-semibold text-subtle">Guest</th>
                    {questions.map((q) => (
                      <th key={q.id} className="px-4 py-2.5 text-meta font-semibold text-subtle">
                        {q.prompt}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {responses.map((r) => (
                    <tr key={r.respondentKey} className="align-top">
                      <td className="px-4 py-2.5 font-medium text-text">
                        {r.handle ? (
                          <Link href={`/people/${r.handle}`} className="hover:underline">
                            {r.displayName}
                          </Link>
                        ) : (
                          r.displayName
                        )}
                      </td>
                      {questions.map((q) => (
                        <td key={q.id} className="px-4 py-2.5 text-muted">
                          {r.answers[q.id] || <span className="text-subtle">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Section A: the Home at-a-glance strip ─────────────────────────────────────
// Labeled clusters of soft compact tiles (StatCard size "xs", no white cards — owner
// directive) on the hub's Home tab: Tickets (paid only) and Guests from the shared
// core-stats set, plus a Reach cluster with page views. Every tile links into its
// relevant area (guests/tickets sections; page views → the public event page).

export async function HomeStatsStrip({ eventId, slug }: { eventId: string; slug: string }) {
  const [coreStats, views] = await Promise.all([loadEventCoreStats(eventId), loadPageViews(slug)])
  const manage = `/events/${slug}/manage`
  return (
    <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
      <EventCoreStatsCards
        stats={coreStats}
        variant="strip"
        links={{
          tickets: TICKETING_ENABLED ? `${manage}?section=tickets` : `${manage}?section=guests`,
          guests: `${manage}?section=guests`,
        }}
      />
      <div>
        <p className="mb-1 text-2xs font-semibold uppercase tracking-wide text-muted">Reach</p>
        <div className="flex flex-wrap gap-1.5">
          <StatCard
            size="xs"
            icon={Eye}
            label="Page views"
            value={views.total.toLocaleString()}
            detail={
              views.last7 > 0
                ? `${views.last7.toLocaleString()} in the last 7 days`
                : 'None in the last 7 days'
            }
            href={`/events/${slug}`}
          />
        </div>
      </div>
    </div>
  )
}

// ── Section B: RSVP-status breakdown ──────────────────────────────────────────

export async function RsvpBreakdownSection({ eventId }: { eventId: string }) {
  const b = await loadRsvpBreakdown(eventId)

  if (b.total === 0 && b.pendingApproval === 0) {
    return (
      <EmptyState
        variant="first-use"
        title="No RSVPs yet"
        description="Once people respond, the count for each status shows up here."
      />
    )
  }

  const tiles: { label: string; value: number; icon: typeof Check }[] = [
    { label: 'Going', value: b.going, icon: Check },
    { label: 'Interested', value: b.interested, icon: Star },
    { label: 'Waitlist', value: b.waitlist, icon: Clock },
    { label: "Can't go", value: b.notGoing, icon: Users },
    { label: 'Pending approval', value: b.pendingApproval, icon: Hourglass },
  ]

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((t) => (
        <StatCard key={t.label} bordered size="xs" icon={t.icon} label={t.label} value={t.value} />
      ))}
    </div>
  )
}

// ── Section C: buying-intent follow-up ────────────────────────────────────────

const FOLLOW_UP_SIGNAL: Record<'started_checkout' | 'rsvp_no_purchase', string> = {
  started_checkout: 'Started checkout',
  rsvp_no_purchase: "RSVP'd, hasn't bought",
}

export async function FollowUpSection({ eventId }: { eventId: string }) {
  // The access-tier seam (ADR-836): the follow-up list stays VISIBLE for every tier, but the
  // Message button drops once a personal-tier viewer's messaging locks (post-event). The
  // server action (openFollowUpDm) re-checks the same seam, so this is presentation parity.
  const [candidates, access] = await Promise.all([loadFollowUps(eventId), loadEventCrmAccess(eventId)])

  if (candidates.length === 0) {
    return (
      <EmptyState
        variant="cleared"
        title="No one to follow up with yet"
        description="When someone starts a checkout or RSVPs to a paid event without buying, they show up here to reach out to."
      />
    )
  }

  return (
    <div className="space-y-3">
      {!access.canMessage && (
        <p className="text-2xs text-muted">
          {EVENT_CRM_LOCKED_MESSAGE}{' '}
          <Link href={EVENT_CRM_UPSELL_HREF} className="font-medium text-primary hover:underline">
            {EVENT_CRM_UPSELL_LINE}
          </Link>
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {candidates.map((c) => (
          <li key={c.profileId}>
            <PersonCard
              handle={c.handle}
              displayName={c.displayName}
              avatarUrl={c.avatarUrl}
              context={FOLLOW_UP_SIGNAL[c.signal]}
              action={
                access.canMessage ? (
                  <FollowUpButton eventId={eventId} memberProfileId={c.profileId} />
                ) : undefined
              }
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── Invited guests (the captured-guest list, ADR-154) ─────────────────────────
// The people captured through a member's attributed event invite (the public RSVP
// capture form behind /q/<slug>), written to event_guests. Read-only for the host;
// the page already authorized the caller (event.editSettings), so listEventGuests
// just reads. Card-only fields — event_guests carries no notes/tags to leak.

const GUEST_RSVP_CHIP: Record<GuestRsvpStatus, { Icon: typeof Check; cls: string; label: string }> = {
  going: { Icon: Check, cls: 'bg-success-bg text-success', label: 'Going' },
  maybe: { Icon: Star, cls: 'bg-primary-bg text-primary-strong', label: 'Maybe' },
  declined: { Icon: Users, cls: 'bg-surface-elevated text-subtle', label: 'Declined' },
}

function GuestRsvpChip({ status }: { status: GuestRsvpStatus | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-semibold text-muted">
        No reply
      </span>
    )
  }
  const chip = GUEST_RSVP_CHIP[status]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-2xs font-semibold ${chip.cls}`}
    >
      <chip.Icon className="h-3 w-3" />
      {chip.label}
    </span>
  )
}

export async function InvitedGuestsSection({ eventId }: { eventId: string }) {
  const guests: EventGuestListItem[] = await listEventGuests(eventId)

  if (guests.length === 0) {
    return (
      <EmptyState
        variant="first-use"
        title="No guests captured yet"
        description="When someone RSVPs through a member's event invite, they land here with who invited them, ready for you to welcome."
      />
    )
  }

  return (
    <div>
      <SectionHeader title="Captured guests" count={guests.length} />
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-body-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-2.5 text-meta font-semibold text-subtle">Guest</th>
              <th className="px-4 py-2.5 text-meta font-semibold text-subtle">RSVP</th>
              <th className="px-4 py-2.5 text-meta font-semibold text-subtle">Invited by</th>
              <th className="px-4 py-2.5 text-meta font-semibold text-subtle">Captured</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {guests.map((g) => (
              <tr key={g.id} className="align-top">
                <td className="px-4 py-2.5">
                  <p className="font-medium text-text">{g.displayName || 'A guest'}</p>
                  {g.email && <p className="text-meta text-subtle break-all">{g.email}</p>}
                </td>
                <td className="px-4 py-2.5">
                  <GuestRsvpChip status={g.rsvpStatus} />
                </td>
                <td className="px-4 py-2.5 text-muted">{g.inviterName || <span className="text-subtle">—</span>}</td>
                <td className="px-4 py-2.5 text-subtle">{fmtDate(g.capturedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Ticket tiers (audit finding #9) ───────────────────────────────────────────
// Lets the host build named tiers with the full pricing-mode range (fixed / free /
// pay-what-you-can / sliding-scale / donation) themselves, instead of only the flat
// event price. The page already authorized the caller (event.editSettings); the
// host actions re-check that same capability on every write.

export async function TicketTiersSection({ eventId, slug }: { eventId: string; slug: string }) {
  const [tiers, spaceAccess, upgrade] = await Promise.all([
    listEventTicketTiers(eventId),
    loadSpaceAccessContext(eventId),
    // A host that cannot take payments yet gets the upgrade moment on a refused priced tier (LIVE-758).
    getCallerProfile().then((viewer) => loadTicketTierUpgrade(eventId, viewer?.id ?? null)),
  ])
  return (
    <TicketTiersPanel
      eventId={eventId}
      slug={slug}
      tiers={tiers}
      spaceAccess={spaceAccess}
      upgrade={upgrade ?? undefined}
      cardFeeFrom={cardFeePassThroughFrom()?.toISOString() ?? null}
    />
  )
}

// ── Sent Event Dispatches ─────────────────────────────────────────────────────

export async function DispatchesSection({ eventId }: { eventId: string }) {
  const dispatches = await loadSentDispatches(eventId)

  if (dispatches.length === 0) {
    return (
      <EmptyState
        variant="first-use"
        title="No updates sent yet"
        description="Post an update from the event page. It always lands on the page, and you can also send it as a Dispatch to reach guests."
      />
    )
  }

  return (
    <ul className="space-y-3">
      {dispatches.map((d) => (
        <li key={d.id} className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {d.title && <p className="text-body-sm font-bold text-text">{d.title}</p>}
              <p className="mt-0.5 whitespace-pre-wrap text-body-sm text-muted">{d.body}</p>
            </div>
            <span className="shrink-0 text-meta text-subtle">{fmtDate(d.createdAt)}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-2xs text-muted">
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3" />
              On the page
            </span>
            {d.toDispatch && (
              <span className="inline-flex items-center gap-1 rounded-pill bg-broadcast-bg px-2 py-0.5 text-broadcast-strong">
                <Radio className="h-3 w-3" />
                Sent as a Dispatch
              </span>
            )}
            {d.toSms && (
              <span className="inline-flex items-center gap-1 rounded-pill bg-surface-elevated px-2 py-0.5">
                <Megaphone className="h-3 w-3" />
                Texted the group
              </span>
            )}
            {d.authorName && <span>by {d.authorName}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
}
