import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { loadSendHistory, resolvePerson } from '@/lib/crm/person'
import { sendStreamLabel, type SendHistoryEntry } from '@/lib/crm/send-history'
import { conversationManageUrl } from '@/lib/comms/manage-emails-link'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { DataTable } from '@/components/admin/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { formatDateMedium, formatTimeShort } from '@/lib/format-date'

export const metadata = { title: 'Contact · Admin' }

// THE CONTACT ROUTE: a resolver, and the person's send history (EMAIL-088).
//
// RESOLVER (ADR-459): the standalone member page is gone. Everything about a member shows inline on the Resonance
// CRM home (/admin/crm), so a contact with a member profile forwards there, pre-selected (`?member=` + the profile
// id). MOVED HERE from /admin/marketing/contacts/[id] with LIVE-239. `:id` is a CONTACT id and the destination needs
// a PROFILE id, so a next.config rule cannot do this job.
//
// SEND HISTORY (EMAIL-088, contact audit 2026-11-19 finding 5): campaigns, the persona nurture, the automatic
// follow-ups and the launch emails keep four logs, and nothing showed what one person was sent or why. This page
// does, read only: for a lead (who has no member view to forward to, and used to land on the CRM home with nothing),
// and for a member when the link asks for it (`?sends=1`, the roster's "Emails sent" link). Staff-gated, fail-safe.
export const dynamic = 'force-dynamic'

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sends?: string | string[] }>
}) {
  await requireAdmin('janitor')
  const { id } = await params
  const { sends } = await searchParams

  let person: Awaited<ReturnType<typeof resolvePerson>> = null
  try {
    person = await resolvePerson(id)
  } catch {
    person = null
  }
  if (!person) redirect('/admin/crm')
  const profileId = person.contact.profileId
  if (profileId && !sends) redirect(`/admin/crm?member=${profileId}`)

  let history: Awaited<ReturnType<typeof loadSendHistory>> = { entries: [], unread: ['every log'] }
  try {
    history = await loadSendHistory(person.contact.email, profileId)
  } catch {
    // Keep the "could not be read" note below: a short list must never pass for the whole truth.
  }
  const manageUrl = conversationManageUrl(profileId)
  const name = person.contact.displayName?.trim() || person.contact.email

  return (
    <AdminTemplate
      title={name}
      eyebrow="CRM contact"
      description={`Every email Frequency sent to ${person.contact.email}, across campaigns, nurture, automatic emails and launch emails. Consent: ${person.contact.consentState.replace(/_/g, ' ')}.`}
      back={{ href: profileId ? `/admin/crm?member=${profileId}` : '/admin/crm/contacts', label: profileId ? 'Member view' : 'Contacts' }}
      actions={manageUrl ? <Link href={manageUrl} className="text-body-sm text-primary hover:underline">Their email preferences</Link> : undefined}
    >
      <AdminSection title="Send history">
        {history.unread.length > 0 && (
          <p className="mb-3 text-body-sm text-warning">
            This list is partial: {history.unread.join(', ')} could not be read. Reload to try again.
          </p>
        )}
        <DataTable<SendHistoryEntry>
          caption="Send history"
          rows={history.entries}
          getRowId={(e) => e.id}
          density="compact"
          columns={[
            { key: 'at', header: 'When', type: 'date', render: (e) => `${formatDateMedium(e.at)}, ${formatTimeShort(e.at)}` },
            { key: 'stream', header: 'Kind', render: (e) => sendStreamLabel(e.stream) },
            { key: 'what', header: 'What went out' },
            { key: 'why', header: 'Why they got it' },
            { key: 'status', header: 'Status' },
            { key: 'stop', header: 'How it stops' },
          ]}
          empty={
            history.unread.length === 0 ? (
              <EmptyState variant="first-use" title="Nothing sent yet" description="No campaign, nurture step or automatic email has gone to this address." />
            ) : undefined
          }
        />
      </AdminSection>
    </AdminTemplate>
  )
}
