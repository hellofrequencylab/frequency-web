import { notFound, redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { envFlag } from '@/lib/env/string'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { spaceFunctionDef, spaceFunctionEnabled } from '@/lib/spaces/functions'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { loadSpaceMessages } from '@/lib/comms/space-messages'
import { loadEmailThread } from '@/lib/spaces/email-messages'
import { MessagesScreen, MessageThreadScreen } from '@/components/frequency/email/messages'

// MESSAGES (EMAIL-219, canvas S5 / S5a-S5e / P9), drawn by the Email app's one path route ([...path]/page.tsx). The
// gate is the old Conversations page's: a console Space, someone who edits it (staff get a read-only look), and
// the Space's inbox on. Without the inbox, the old page's lock still explains why.

async function messagesGate(slug: string, id?: string) {
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  const { space, staffViewing } = app
  if (!isConsoleSpaceType(space.type) || space.status !== 'active') notFound()
  const caller = await getCallerProfile()
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!staffViewing && !(await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan))) redirect(`/spaces/${space.slug}/crm/conversations${id ? `?id=${encodeURIComponent(id)}` : ''}`)
  return { app, viewer: caller?.id ?? '' }
}

/** MESSAGES (/email/messages): every email reply, site chat, contact form and booking, newest first. */
export async function EmailMessages({ slug }: { slug: string }) {
  const { app, viewer } = await messagesGate(slug)
  const availability = spaceFunctionDef('availability')
  const rows = await loadSpaceMessages(app.space.id, app.space.slug, viewer, !!availability && spaceFunctionEnabled(app.space, availability), true)
  return <MessagesScreen slug={app.space.slug} rows={rows} />
}

/** ONE MESSAGE (/email/messages/<id>): the conversation, Vera's drafted reply when one is owed, and a reply box. */
export async function EmailMessageOne({ slug, id }: { slug: string; id: string }) {
  const { app } = await messagesGate(slug, id) // LIVE-4975: a Sent row's thread still opens without the inbox
  const thread = await loadEmailThread(app.space.id, id)
  if (!thread) redirect(`/spaces/${app.space.slug}/email/messages`)
  return <MessageThreadScreen slug={app.space.slug} thread={thread} readOnly={app.readOnly} vera={envFlag('MESSAGES_VERA_REPLY_ENABLED')} />
}
