import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadAutopilotScreen, loadWaitingOne } from '@/lib/spaces/email-autopilot'
import { AutopilotScreen, LookBeforeSending } from '@/components/frequency/email/autopilot'

// AUTOPILOT'S TWO SCREENS (EMAIL-217, canvas S2 / S4), drawn by the Email app's one path route ([...path]/page.tsx).

/** AUTOPILOT (/email/autopilot): the emails waiting for your OK, then the Autopilot emails with their switches and
 *  how they send. Home's "waiting for your OK" row, the approval push and Results' Automatic emails all open it. */
export async function EmailAutopilot({ slug }: { slug: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const screen = await loadAutopilotScreen(app.space.id, app.space.type)
  return <AutopilotScreen spaceId={app.space.id} slug={app.space.slug} brand={app.name} screen={screen} readOnly={app.readOnly} />
}

/** LOOK BEFORE SENDING (/email/autopilot/<enrollment>, S4b): one held email as it will read, with Send and Skip. A
 *  push for one email opens it; an email already let go shows S4c. Not this Space's: back to Autopilot. */
export async function EmailAutopilotOne({ slug, id }: { slug: string; id: string }) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  if (app.locked) redirect(`/spaces/${slug}/settings/email`)
  const one = await loadWaitingOne(app.space.id, id)
  if (!one) redirect(`/spaces/${app.space.slug}/email/autopilot`)
  return <LookBeforeSending spaceId={app.space.id} slug={app.space.slug} brand={app.name} one={one} readOnly={app.readOnly} />
}
