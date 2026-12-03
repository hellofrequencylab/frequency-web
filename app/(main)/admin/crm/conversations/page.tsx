// The unified Conversation Workspace (ADR-812, Phase 3) — the operator inbox over the comms_* spine:
// support, CRM outreach, leader notes, and inbound replies as ONE assignable, ticketed thread. Reads the
// spine (lib/comms/workspace.ts), gates like its CRM siblings, and composes the AdminTemplate shell with a
// StatCard row + the workspace body. Selection + segments are URL-state (?scope, ?status, ?id).

import { Inbox, MailQuestion, Send } from 'lucide-react'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { requireAdmin } from '@/lib/admin/guard'
import { isStaff } from '@/lib/core/roles'
import { listAssignableAgents } from '@/lib/support/store'
import {
  listWorkspaceConversations,
  getWorkspaceThread,
  conversationStatusCounts,
  type ConversationScope,
} from '@/lib/comms/workspace'
import { OPEN_CONVERSATION_STATUSES } from '@/lib/comms/labels'
import { ConversationWorkspace } from '@/components/admin/crm/conversation-workspace'
import { SpaceConversationCompose } from '@/modules/crm'
import {
  draftConversationReply,
  summarizeConversation,
  suggestConversationTriage,
  startConversationAction,
} from './actions'

export const dynamic = 'force-dynamic'

const SCOPES: ConversationScope[] = ['mine', 'unassigned', 'all']

export default async function CrmConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string; status?: string; id?: string; view?: string }>
}) {
  const { profileId, webRole } = await requireAdmin('janitor', { staff: 'marketing' })
  const sp = await searchParams
  const scope: ConversationScope = SCOPES.includes(sp.scope as ConversationScope) ? (sp.scope as ConversationScope) : 'all'
  const status = sp.status || undefined
  // THE INBOX IS REAL CONVERSATIONS (owner 2026-12-03: "I only want actual convos with customers here, let's do the
  // marketing messages in another tab"). Every campaign and outreach send opens a thread per person, so ~1,100
  // one-way sends buried the five people who wrote back. Inbox = threads the other person has written in; Sent, no
  // reply = everything that went out and is still one-way. A reply moves a thread into the inbox by itself.
  const view: 'inbox' | 'sent' = sp.view === 'sent' ? 'sent' : 'inbox'

  // F5 SEAL (owner ruling 2026-07-25): tenant Space lanes open ONLY to web_role admin/janitor. A
  // caller admitted via the marketing staff domain sees the platform lane alone; tenant threads
  // stay sealed even by deep link.
  const platformLaneOnly = !isStaff(webRole)

  const filter = { scope, viewerProfileId: profileId, status, limit: 300, platformLaneOnly, replied: view === 'inbox' }
  const [rows, counts, sentCounts, agents, thread] = await Promise.all([
    listWorkspaceConversations(filter),
    conversationStatusCounts({ scope, viewerProfileId: profileId, platformLaneOnly, replied: true }),
    conversationStatusCounts({ scope, viewerProfileId: profileId, platformLaneOnly, replied: false }),
    listAssignableAgents(),
    sp.id ? getWorkspaceThread(sp.id, { platformLaneOnly }) : Promise.resolve(null),
  ])

  const openCount = OPEN_CONVERSATION_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0)
  const inboxTotal = Object.values(counts).reduce((n, c) => n + c, 0)
  const sentTotal = Object.values(sentCounts).reduce((n, c) => n + c, 0)
  // Owed a reply: their last message is newer than ours. Read from the inbox list, which holds every replied thread.
  const awaiting = view === 'inbox' ? rows.filter((r) => r.awaitingReply).length : null

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Conversations"
      icon={Inbox}
      width="wide"
      description="Conversations with real people: anyone who wrote in or wrote back. Emails nobody has answered yet wait under Sent, no reply, and move here the moment someone replies."
      actions={
        /* New-outreach compose (ADR-821): start a ticketed 1:1 from here. The rich, block-based
           email editor lives one door over — the Message Member button on any member's detail pane
           (the site-wide studio editor, which already lands as a conversation). */
        <SpaceConversationCompose
          startAction={startConversationAction}
          description="Message a member or contact. It opens a tracked thread, and their reply comes back here. For a designed email, use Message Member on their detail pane."
        />
      }
    >
      <AdminFamilyTabs page="/admin/crm/conversations" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Open conversations" value={openCount} icon={Inbox} bordered />
        <StatCard label="Waiting on you" value={awaiting ?? '-'} icon={MailQuestion} bordered />
        <StatCard label="Sent, no reply" value={sentTotal} icon={Send} bordered />
      </div>

      <SegmentedLinks
        label="Conversation views"
        activeHref={view === 'sent' ? '/admin/crm/conversations?view=sent' : '/admin/crm/conversations'}
        links={[
          { href: '/admin/crm/conversations', label: `Conversations ${inboxTotal}` },
          { href: '/admin/crm/conversations?view=sent', label: `Sent, no reply ${sentTotal}` },
        ]}
      />

      <AdminSection>
        <ConversationWorkspace
          rows={rows}
          thread={thread}
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
          scope={scope}
          status={status}
          view={view === 'sent' ? 'sent' : undefined}
          actions={{
            draftAction: draftConversationReply,
            summarizeAction: summarizeConversation,
            aiTriageAction: suggestConversationTriage,
          }}
        />
      </AdminSection>
    </AdminTemplate>
  )
}
