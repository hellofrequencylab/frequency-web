import { notFound, redirect } from 'next/navigation'
import { contactsOwnerId } from '@/lib/connections/access'
import { getContact, listRemindersForContact } from '@/lib/connections/store'
import { listContactInteractions } from '@/lib/crm/interactions'
import { buildTimeline } from '@/lib/crm/timeline'
import { getConnectionSettings } from '@/lib/connections/connection-settings'
import { createAdminClient } from '@/lib/supabase/admin'
import { RelationshipTimeline } from '@/components/people/relationship-timeline'
import { LinkMemberCard } from '@/components/connections/link-member-card'
import { getProfileSummaries } from '@/lib/connections/matching'
import { resolveTierTeaseGate } from '@/lib/pricing/tease-gate'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { Detail } from './detail'
import { resolveDetailHero } from '@/lib/layout/detail-hero'

export const metadata = { title: 'Contact' }

export const dynamic = 'force-dynamic'

/** The member this capture was linked to, if any. `linked_profile_id` isn't on the
 *  store's NetworkContact projection, so read it directly here (owner-scoped). */
async function linkedProfileId(ownerId: string, contactId: string): Promise<string | null> {
  const db = createAdminClient()
  const { data } = await db
    .from('network_contacts')
    .select('linked_profile_id')
    .eq('id', contactId)
    .eq('owner_id', ownerId)
    .maybeSingle()
  return ((data as { linked_profile_id?: string | null } | null)?.linked_profile_id) ?? null
}

export default async function ProfileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ownerId = await contactsOwnerId()
  if (!ownerId) redirect('/feed')

  const { id } = await params
  const data = await getContact(ownerId, id)
  if (!data) notFound()

  // If this captured person became a member, show the caller's private shared
  // history with them (gated behind resonance, like the rest of P3). A non-member
  // contact has no Frequency event history, so we skip it entirely.
  const [settings, linkedId, reminders, interactions, hero] = await Promise.all([
    getConnectionSettings(),
    linkedProfileId(ownerId, id),
    listRemindersForContact(ownerId, id),
    listContactInteractions({ ownerProfileId: ownerId, subjectKind: 'network_contact', subjectId: id }),
    // The standard entity cover (PROG-P5, ADR-1136), resolved here because Detail is a client
    // island. /connections is deliberately UNMAPPED (a private work surface), so this is a no-op
    // until a section row exists.
    resolveDetailHero(`/connections/${id}`),
  ])
  // The unified CRM timeline for this contact (ADR-372): logged touches (follow-ups today,
  // email/sms/calls as later phases wire their adapters). Notes keep their own section, so they
  // are not folded in here.
  const timelineEntries = buildTimeline({ interactions })
  const timeline =
    settings.resonanceEnabled && linkedId ? (
      <RelationshipTimeline otherId={linkedId} title={`Your history with ${data.contact.displayName ?? 'them'}`} />
    ) : undefined

  // The linked member's public identity (for the On Frequency card), if linked.
  const linked = linkedId ? (await getProfileSummaries([linkedId])).get(linkedId) ?? null : null

  // Phase E upsell tease gate (ADR-466): at the saved-contact success moment, tease the CRM upgrade —
  // ONLY when billing is live AND the caller is below Crew. Dormant (HIDDEN) while billing_live is OFF.
  const crmTease = await resolveTierTeaseGate('crew')

  // The Spaces this member operates (ADR-778) — enables the 'Shared with a Space team' visibility tier.
  // Empty for a member who runs no Space, so the Sharing control never offers a tier they can't use.
  const operatedSpaces = (await listOperatedSpaces(ownerId)).map((s) => ({ id: s.id, name: s.name }))

  return (
    // Focus surface (page-chrome.ts → 'none'): centered, no rail. The Detail shell owns the
    // header band + the single back-link; the page never hand-rolls chrome (PAGE-FRAMEWORK §8).
    <div className="mx-auto max-w-2xl">
      <Detail hero={hero} initial={data} reminders={reminders} timeline={timeline} timelineEntries={timelineEntries} back={{ href: '/connections', label: 'My Contacts' }} crmTease={crmTease} operatedSpaces={operatedSpaces} />
      {/* Manual contact ↔ member link — the path for when the auto detector can't
          fire (card email differs from signup email, no phone on the profile). */}
      <LinkMemberCard contactId={id} contactName={data.contact.displayName} linked={linked} />
    </div>
  )
}
