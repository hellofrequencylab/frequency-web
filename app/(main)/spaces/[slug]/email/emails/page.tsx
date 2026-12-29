import { notFound, redirect } from 'next/navigation'
import { envFlag } from '@/lib/env/string'
import { emailNow, resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailList } from '@/lib/spaces/email-list'
import { rowWhen } from '@/lib/spaces/email-app-core'
import { EmailsScreen, type EmailsRow } from '@/components/frequency/email/emails'
import { EmailLoadFailed } from '@/components/frequency/email/home'

// EMAILS (EMAIL-190, canvas D2 / P2). The read is the old list's (loadEmailList: campaigns, sequence emails,
// clicks, linked replies, and since LIVE-4975 one-to-one emails and sequence send counts); the When words are made here in the Space's time zone so the page draws the same
// on the server and the phone. A failed read draws "Could not load".

export const metadata = { title: 'Emails' }

export default async function EmailAppEmailsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const { space, readOnly } = app
  const nowMs = emailNow()
  const list = await loadEmailList(space.id, space.slug, !readOnly).catch(() => null)
  if (!list) return <EmailLoadFailed title="Emails" what="your emails" />
  const tz = space.timeZone ?? null
  // LIVE-4975: a sequence email that has gone out says when it last went, not just "Ongoing".
  const rows: EmailsRow[] = list.map((r) => ({
    ...r,
    when: r.sends?.lastSentAt ? `Last sent ${rowWhen('sent', r.sends.lastSentAt, tz, nowMs)}` : rowWhen(r.status, r.at, tz, nowMs),
  }))
  return <EmailsScreen spaceId={space.id} slug={space.slug} rows={rows} readOnly={readOnly} vera={envFlag('EMAIL_VERA_COMPOSE_ENABLED')} />
}
