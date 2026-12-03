// The unified Conversation Workspace (ADR-812, Phase 3) — the operator inbox over the comms_* spine:
// support, CRM outreach, leader notes, and inbound replies as ONE assignable, ticketed thread. Reads the
// spine (lib/comms/workspace.ts), gates like its CRM siblings, and composes the AdminTemplate shell with a
// StatCard row + the workspace body. Selection + the tile filter are URL-state (?view, ?id).

import { Inbox, MailQuestion, MessagesSquare, Send } from 'lucide-react'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { requireAdmin } from '@/lib/admin/guard'
import { isStaff } from '@/lib/core/roles'
import { listAssignableAgents } from '@/lib/support/store'
import { listWorkspaceConversations, getWorkspaceThread, conversationStatusCounts } from '@/lib/comms/workspace'
import { isInternalAddress } from '@/lib/comms/internal-addresses'
import { ConversationWorkspace } from '@/components/admin/crm/conversation-workspace'
import { SpaceConversationCompose } from '@/modules/crm'
import {
  draftConversationReply,
  summarizeConversation,
  suggestConversationTriage,
  startConversationAction,
} from './actions'

export const dynamic = 'force-dynamic'

type Tab = 'waiting' | 'all' | 'sent'
const BASE = '/admin/crm/conversations'

// ONE CONTROL (owner 2026-12-03: "This is a mess, I don't really understand what everything does, and I have no way
// to access what's waiting on me"). The three tiles ARE the filter: Waiting on you (they wrote last, your turn), All
// conversations (everyone who has written to you), Sent, no reply (emails nobody has answered). The Mine/Unassigned
// scopes and the Open/Waiting/Resolved chips are gone from this page; each row says whose turn it is instead.
function tabHref(tab: Tab): string {
  return tab === 'all' ? BASE : `${BASE}?view=${tab}`
}

export default async function CrmConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; view?: string }>
}) {
  const { profileId, webRole } = await requireAdmin('janitor', { staff: 'marketing' })
  const sp = await searchParams
  const tab: Tab = sp.view === 'sent' ? 'sent' : sp.view === 'waiting' ? 'waiting' : 'all'
  // THE INBOX IS REAL CONVERSATIONS (owner 2026-12-03: "I only want actual convos with customers here"). Inbox =
  // threads the other person has written in; Sent, no reply = everything that went out and is still one-way.
  const view: 'inbox' | 'sent' = tab === 'sent' ? 'sent' : 'inbox'

  // F5 SEAL (owner ruling 2026-07-25): tenant Space lanes open ONLY to web_role admin/janitor. A
  // caller admitted via the marketing staff domain sees the platform lane alone; tenant threads
  // stay sealed even by deep link.
  const platformLaneOnly = !isStaff(webRole)

  const base = { scope: 'all' as const, viewerProfileId: profileId, limit: 300, platformLaneOnly }
  // The list for this view, plus (on the Sent view) the replied threads, which the two other tiles count.
  const [listRows, repliedRows, sentCounts, agents, thread] = await Promise.all([
    listWorkspaceConversations({ ...base, replied: view === 'inbox' }),
    view === 'sent' ? listWorkspaceConversations({ ...base, replied: true }) : Promise.resolve(null),
    conversationStatusCounts({ ...base, replied: false }),
    listAssignableAgents(),
    sp.id ? getWorkspaceThread(sp.id, { platformLaneOnly }) : Promise.resolve(null),
  ])

  // Our own inboxes (Daniel writing to himself, comms tests) are not customers: they never show here.
  const people = (repliedRows ?? listRows).filter((r) => !isInternalAddress(r.counterpartEmail))
  const done = (s: string) => s === 'resolved' || s === 'closed'
  // Waiting on you: they wrote last and the thread is not closed out.
  const waiting = people.filter((r) => r.awaitingReply && !done(r.status))
  const sentTotal = Object.values(sentCounts).reduce((n, c) => n + c, 0)
  const rows = tab === 'waiting' ? waiting : tab === 'sent' ? listRows.filter((r) => !isInternalAddress(r.counterpartEmail)) : people

  const tiles: { tab: Tab; label: string; value: number; icon: typeof Inbox; detail: string }[] = [
    { tab: 'waiting', label: 'Waiting on you', value: waiting.length, icon: MailQuestion, detail: 'They wrote last. Your turn.' },
    { tab: 'all', label: 'All conversations', value: people.length, icon: MessagesSquare, detail: 'Everyone who wrote to you' },
    { tab: 'sent', label: 'Sent, no reply', value: sentTotal, icon: Send, detail: 'Emails nobody answered yet' },
  ]

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Conversations"
      icon={Inbox}
      width="wide"
      description="Emails with real people. Tap a box to filter: Waiting on you means they wrote last and it is your turn to reply."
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

      <nav aria-label="Filter conversations" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div
            key={t.tab}
            aria-current={tab === t.tab ? 'page' : undefined}
            className={tab === t.tab ? 'rounded-card ring-2 ring-primary' : 'rounded-card opacity-80 hover:opacity-100'}
          >
            <StatCard label={t.label} value={t.value} icon={t.icon} detail={t.detail} href={tabHref(t.tab)} title={`Show ${t.label.toLowerCase()}`} bordered />
          </div>
        ))}
      </nav>

      <AdminSection>
        <ConversationWorkspace
          rows={rows}
          thread={thread}
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
          scope="all"
          view={tab === 'all' ? undefined : tab}
          showScopes={false}
          showStatusFilters={false}
          turnLabels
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
