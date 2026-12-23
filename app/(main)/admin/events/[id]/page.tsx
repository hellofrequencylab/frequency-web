import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { StatusChip } from '@/components/admin/status'
import { PageHeading } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { EventEditorWindow } from '@/components/studio/event/event-editor-window'
import { EventEditClient } from './event-edit-client'
import { loadSpaceAccessContext } from '@/lib/events/ticket-space-access'
import { loadSeriesCancelPlan } from '@/lib/events/cancellation'
import { listEventTicketTiers } from '@/lib/events/ticket-tiers'

export const metadata = { title: 'Event · Admin' }

export const dynamic = 'force-dynamic'

async function loadEvent(id: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select(
      `id, title, slug, description, location, starts_at, ends_at, is_cancelled, price_cents,
       host:profiles!host_id ( id, display_name, handle ),
       scope:circles!scope_circle_id ( id, name )`,
    )
    .eq('id', id)
    .maybeSingle()
  return data ?? null
}

// Ticket tiers for the editor (EVENTS-SYSTEM §2.2). ONE reader, shared with the host-facing
// Manage panel (lib/events/ticket-tiers.listEventTicketTiers), rather than a second hand-written
// select here. The two drifted the moment the sales window columns landed (ADR-1373): a console
// that read fewer columns than it WROTE would have blanked a host's window on every admin edit.
// `sold` is read-only here.

export default async function AdminEventEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requireAdmin('host', { staff: 'community' })

  // Verify the caller can edit this event before rendering the form.
  const [event, caps, tiers, spaceAccess, series] = await Promise.all([
    loadEvent(id),
    getEventCapabilities(id),
    listEventTicketTiers(id),
    // Membership-linked ticket access (ADR-823): the "Who can buy" control's context.
    loadSpaceAccessContext(id),
    // How many dates of this event's series are still to come, for the series control (LIVE-206).
    // An unreadable series offers nothing: a bulk money button must not guess its own count.
    loadSeriesCancelPlan(id)
      .then((p) => ({ recurring: p.recurring, cancellable: p.cancellable, truncated: p.truncated }))
      .catch(() => ({ recurring: false, cancellable: 0, truncated: false })),
  ])
  if (!event) notFound()
  // Can't edit this event's settings — send them home rather than to a dead end.
  if (!caps.has('event.editSettings')) redirect('/feed')

  // Supabase returns joined rows as arrays; the !fk hint collapses it to a single
  // object at runtime, but the generated types reflect the array shape.
  const host  = (Array.isArray(event.host)  ? event.host[0]  : event.host)  as unknown as { id: string; display_name: string; handle: string } | null | undefined
  const scope = (Array.isArray(event.scope) ? event.scope[0] : event.scope) as unknown as { id: string; name: string } | null | undefined

  // Who/where, as the kit-standard header description (one line, plain prose).
  const context = [scope?.name, host && `Hosted by ${host.display_name}`].filter(Boolean).join(' · ')

  return (
    <EventEditorWindow backHref="/admin/events">
      {/* Context band on the shared PageHeading grammar (PAGE-FRAMEWORK §8): one page <h1>,
          the live-event link in the actions slot, the Cancelled status as the eyebrow chip.
          adminBar={false} — this Studio window owns its chrome, so no operator Settings rule. */}
      <PageHeading
        title={
          <span className="inline-flex items-center gap-2 align-middle">
            <span className="truncate">{event.title}</span>
            {event.is_cancelled && <StatusChip tone="danger" size="sm">Cancelled</StatusChip>}
          </span>
        }
        description={context || undefined}
        actions={
          <Link
            href={`/events/${event.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('secondary', 'sm')}
          >
            View <ExternalLink className="h-3 w-3" />
          </Link>
        }
        inlineActions
        adminBar={false}
      />

      {/* Edit form + cancel/reinstate + ticket tiers */}
      <EventEditClient
        series={series}
        event={{
          id:           event.id,
          title:        event.title,
          slug:         event.slug,
          description:  event.description,
          location:     event.location,
          starts_at:    event.starts_at,
          ends_at:      event.ends_at,
          is_cancelled: event.is_cancelled,
          price_cents:  (event as { price_cents?: number | null }).price_cents ?? null,
        }}
        tiers={tiers}
        spaceAccess={spaceAccess}
      />
    </EventEditorWindow>
  )
}
