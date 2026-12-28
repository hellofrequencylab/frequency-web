// Space-scoped Conversation Workspace (ADR-812) — the per-tenant ticketed inbox. Every Business Space
// gets the SAME technology as the platform operator inbox: support/outreach/replies as one assignable,
// status-tracked thread, scoped to THIS space's conversations. Gated by space-manage access (a platform
// staffer gets a read-only preview); the thread reader is tenancy-checked so a manager can only open their
// own space's threads. Reuses <ConversationWorkspace> with the space-bound reply/triage actions injected.

import { spaceFunctionDef, spaceFunctionEnabled } from '@/lib/spaces/functions'
import { consoleBack } from '@/lib/spaces/console-back'
import { notFound, redirect } from 'next/navigation'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import type { Metadata } from 'next'
import { Inbox, MailQuestion, Users } from 'lucide-react'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { referenceForReply } from '@/lib/crm/relay-faq'
import { getSpaceFaqs } from '@/lib/spaces/content-data'
import { relatedThreads, relayNextStep } from '@/lib/crm/relay-history'
import { threadContext } from '@/lib/crm/thread-context'
import { conversationFollowUps, openFollowUpDeals } from '@/lib/crm/space-conversation-follow-up'
import { SpaceConversationFollowUp } from '@/components/admin/crm/space-conversation-follow-up'
import { conciergeAvailable } from '@/lib/concierge/published-questions'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { ConsoleDashboardTemplate } from '@/components/templates/console-templates'
import { StatCard } from '@/components/ui/stat-card'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import {
  listWorkspaceConversations,
  getWorkspaceThread,
  listSpaceAssignableAgents,
  type ConversationScope,
} from '@/lib/comms/workspace'
import { ConversationWorkspace } from '@/components/admin/crm/conversation-workspace'
import { MessagesList } from '@/components/spaces/messages/messages-list'
import { loadSpaceMessages } from '@/lib/comms/space-messages'
import { envFlag } from '@/lib/env/string'
import { SpaceConversationCompose } from '@/modules/crm'
import {
  addSpaceConversationFollowUp,
  completeSpaceConversationFollowUp,
  loadSpaceLiveChatAction,
  sendSpaceLiveChatReplyAction,
  sendSpaceConversationReplyAction,
  setSpaceConversationTriageAction,
  startSpaceConversationAction,
  draftSpaceConversationReplyAction,
  offerTimesSpaceConversationAction,
  summarizeSpaceConversationAction,
  suggestSpaceConversationTriageAction,
} from '../conversations-actions'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Conversations',
  description: 'Every ticketed conversation with your members and leads, in one place.',
  robots: { index: false, follow: false },
}

const SCOPES: ConversationScope[] = ['mine', 'unassigned', 'all']

/** Threads on one page of the list. */
const PAGE = 100

export default async function SpaceConversationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ scope?: string; status?: string; id?: string; source?: string; find?: string; page?: string; view?: string }>
}) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()
  if (!isConsoleSpaceType(space.type) || space.status !== 'active') notFound()
  const caps = await getSpaceCapabilities(space, viewerProfileId, { freshMembership: true })
  if (!staffViewing && (!caps.canEditProfile || !await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan))) notFound()

  const sp = await searchParams
  // EMAIL-159: behind MESSAGES_UNIFIED_ENABLED a bare visit opens the one Messages list. Any filter, an open
  // thread or ?view=inbox keeps the full inbox below, so every saved link still lands where it did.
  const bare = !sp.id && !sp.scope && !sp.status && !sp.source && !sp.find && !sp.page && sp.view !== 'inbox'
  if (envFlag('MESSAGES_UNIFIED_ENABLED') && bare) {
    // EMAIL-219: Messages lives in the Email app (canvas S5 / P9). This list stays for a Space whose app is locked.
    const app = await resolveEmailApp(space.slug).catch(() => null)
    if (app && !app.locked) redirect(`/spaces/${space.slug}/email/messages`)
    const availabilityDef = spaceFunctionDef('availability')
    const messages = await loadSpaceMessages(
      space.id,
      space.slug,
      viewerProfileId ?? '',
      !!availabilityDef && spaceFunctionEnabled(space, availabilityDef),
    )
    return (
      <ConsoleDashboardTemplate
        eyebrow={space.brandName ?? space.name}
        title="Messages"
        width="wide"
        adminBar={false}
        description="Every email reply, site chat, contact form and booking, in one place."
        back={consoleBack(space.slug, 'resonance')}
        banner={staffViewing ? <StaffPreviewBanner spaceName={space.brandName ?? space.name} /> : undefined}
      >
        <MessagesList rows={messages} slug={space.slug} veraReply={envFlag('MESSAGES_VERA_REPLY_ENABLED')} workspaceHref={`/spaces/${space.slug}/crm/conversations?view=inbox`} />
      </ConsoleDashboardTemplate>
    )
  }
  const scope: ConversationScope = SCOPES.includes(sp.scope as ConversationScope) ? (sp.scope as ConversationScope) : 'all'
  const status = sp.status || undefined
  const source = sp.source === 'concierge' ? ('concierge' as const) : undefined
  const viewer = viewerProfileId ?? ''

  const find = sp.find?.trim().slice(0, 80) || undefined
  const page = Math.min(Math.max(Math.floor(Number(sp.page) || 1), 1), 1000)

  const [found, agents, rawThread] = await Promise.all([
    listWorkspaceConversations({ scope, viewerProfileId: viewer, spaceId: space.id, status, source, find, offset: (page - 1) * PAGE, limit: PAGE + 1 }),
    listSpaceAssignableAgents(space.id, space.ownerProfileId ?? null),
    sp.id ? getWorkspaceThread(sp.id, { spaceId: space.id }) : Promise.resolve(null),
  ])
  // One extra row answers "is there an older page".
  const rows = found.slice(0, PAGE)
  const hasOlder = found.length > PAGE
  // TENANCY: the reader reads through the service-role client, so scope it to this space's own threads.
  const thread = rawThread && rawThread.spaceId === space.id ? rawThread : null
  const references = thread && canManage && viewerProfileId
    ? getSpaceFaqs(space.id).then(faqs => referenceForReply(
      thread.messages, faqs, consoleBack(space.slug, 'settings').href + '#space-faq-heading',
    ))
    : undefined
  let followUp = null
  if (thread?.contactId && canManage && viewerProfileId) {
    if (await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan)) {
      const [deals, tasks, context, history] = await Promise.all([
        openFollowUpDeals(space.id, thread.contactId),
        conversationFollowUps({ spaceId: space.id, contactId: thread.contactId, slug: space.slug, conversationId: thread.id }),
        spaceFunctionAccessLive(space, 'email', caps.role, space.plan)
          .then(allowed => threadContext(space.id, thread.contactId!, thread.campaignId ?? null, allowed)),
        relatedThreads(space.id, thread.contactId, thread.id),
      ])
      followUp = (
        <SpaceConversationFollowUp
          key={thread.id}
          slug={space.slug}
          deals={deals}
          tasks={tasks}
          viewer={viewerProfileId}
          agents={agents}
          context={context}
          history={history}
          recommendation={relayNextStep(thread, tasks?.some(task => task.status !== 'done') ?? null)}
          completeAction={completeSpaceConversationFollowUp.bind(null, space.slug, thread.id, thread.contactId)}
          saveAction={addSpaceConversationFollowUp.bind(null, space.slug, thread.id, thread.contactId)}
        />
      )
    }
  }
  const awaiting = rows.filter((r) => r.awaitingReply).length
  // BOOK-022: the Offer times button shows only while this Space takes bookings.
  const availability = spaceFunctionDef('availability')
  const offersBooking = !!availability && spaceFunctionEnabled(space, availability)

  return (
    <ConsoleDashboardTemplate
      eyebrow="Frequency Relay"
      title="Conversations"
      width="wide"
      adminBar={false}
      description="Reply as your Space, hand a thread to a teammate or add a follow-up to a deal."
      back={consoleBack(space.slug, 'resonance')}
      actions={
        canManage ? (
          <SpaceConversationCompose startAction={startSpaceConversationAction.bind(null, space.slug)} senderName={space.brandName ?? space.name} />
        ) : undefined
      }
      banner={staffViewing ? <StaffPreviewBanner spaceName={space.brandName ?? space.name} /> : undefined}
      stats={
        <>
          <StatCard label="Conversations" value={hasOlder || page > 1 ? `${rows.length} on this page` : rows.length} icon={Inbox} bordered />
          <StatCard label={hasOlder || page > 1 ? 'Awaiting reply on this page' : 'Awaiting reply'} value={awaiting} icon={MailQuestion} bordered />
          <StatCard label="Your team" value={agents.length} icon={Users} bordered />
        </>
      }
    >
      <ConversationWorkspace
        rows={rows}
        findable
        find={find}
        page={page}
        hasOlder={hasOlder}
        thread={thread ? { ...thread, faqReference: await references } : null}
        followUp={followUp}
        agents={agents}
        scope={scope}
        status={status}
        source={source}
        visitorQuestions={conciergeAvailable(space)}
        basePath={`/spaces/${space.slug}/crm/conversations`}
        readOnly={!canManage}
        actions={{
          draftScope: `${space.id}:${viewer}`,
          sendAction: sendSpaceConversationReplyAction.bind(null, space.slug),
          triageAction: setSpaceConversationTriageAction.bind(null, space.slug),
          draftAction: draftSpaceConversationReplyAction.bind(null, space.slug),
          offerTimesAction: offersBooking ? offerTimesSpaceConversationAction.bind(null, space.slug) : undefined,
          summarizeAction: summarizeSpaceConversationAction.bind(null, space.slug),
          aiTriageAction: suggestSpaceConversationTriageAction.bind(null, space.slug),
          liveChat: {
            viewerName: space.brandName ?? space.name,
            loadAction: loadSpaceLiveChatAction.bind(null, space.slug),
            sendAction: sendSpaceLiveChatReplyAction.bind(null, space.slug),
          },
        }}
      />
    </ConsoleDashboardTemplate>
  )
}
