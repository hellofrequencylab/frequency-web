import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailAudiences } from '@/lib/spaces/email-audiences'
import { duplicateRulesFor } from '@/lib/spaces/email-audiences-core'
import { optionsFor, type AudienceRuleRow } from '@/lib/spaces/email-audience-rules'
import { AudiencesScreen } from '@/components/frequency/email/audiences'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// AUDIENCES (EMAIL-195, canvas D7 / P10). Every list this Space can email, from the same reads the old Audiences view
// used, and every count is the send's own (unsubscribed, bounced, spam and do-not-contact people already left out).
// ?aud=<key> picks a list; ?new=1 starts a new audience, and &from=<key> duplicates a list's rules into it.

export const metadata = { title: 'Audiences' }

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

export default async function EmailAppAudiencesPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ aud?: string | string[]; new?: string | string[]; from?: string | string[] }>
}) {
  const { slug } = await params
  const sp = (await searchParams) ?? {}
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const isNew = one(sp.new) === '1' && !app.readOnly
  const from = isNew ? one(sp.from) : undefined
  const aud = one(sp.aud)
  const view = await loadEmailAudiences(app.space.id, from ?? aud).catch(() => null)
  if (!view) return <EmailLoadFailed title="Audiences" what="your audiences" />
  let creating: AudienceRuleRow[] | null = null
  if (isNew) {
    const rows = from ? (view.picked?.key === from && view.picked.edit ? view.picked.edit.rows : duplicateRulesFor(from) ?? []) : []
    // Only rules this Space can still pick: a forged or stale key opens an empty audience.
    creating = rows.filter((r) => optionsFor(r.kind, view.choices).some((o) => o.value === r.value))
  }
  return <AudiencesScreen spaceId={app.space.id} slug={app.space.slug} view={view} readOnly={app.readOnly} hasAud={Boolean(aud)} creating={creating} />
}
