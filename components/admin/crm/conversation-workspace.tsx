// The unified Conversation Workspace (ADR-812, Phase 3) — "Apple Mail wearing ticket chrome". A
// three-region operator inbox over the comms_* spine: a segments rail (Mine / Unassigned / All), the
// conversation list, and the thread reader with its docked composer + triage controls. Server-rendered
// (RSC-first, PAGE-FRAMEWORK §5); only the composer + triage are client islands. Selection is URL-state
// (?id=), so a deep link opens straight to a thread and the back button just works.

import Link from 'next/link'
import type { ReactNode } from 'react'
import { Inbox, Lock, Paperclip, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/field'
import type { ActionResult } from '@/lib/action-result'
import { ConversationComposer } from './conversation-composer'
import { FollowUpButton } from './follow-up-button'
import { ArchiveButton } from './archive-button'
import { ConversationTriage, type TriageAgent } from './conversation-triage'
import { LiveChatBridge, type LiveChatActions } from './live-chat-bridge'
import { ResizableReader, ThreadResizeHandle } from './thread-resize'
import {
  STATUS_LABELS,
  KIND_LABELS,
  DELIVERY_LABELS,
  channelLabel,
  statusTone,
  type ConversationStatus,
} from '@/lib/comms/labels'
import { makeChatToken } from '@/lib/comms/chat-token'
import { assignmentSentence } from '@/lib/comms/assignment-history'
import type {
  ConversationListRow,
  ConversationThread,
  ConversationThreadMessage,
  ConversationScope,
} from '@/lib/comms/workspace'

/** The injectable action set — the operator inbox uses the defaults; the leader inbox passes its own. */
export interface WorkspaceActions {
  draftScope?: string
  sendAction?: (input: { conversationId: string; body: string; isInternal?: boolean }) => Promise<ActionResult>
  draftAction?: (conversationId: string) => Promise<ActionResult<{ draft: string }>>
  /** BOOK-022: open booking times for the reply box. Only a Space inbox passes it. */
  offerTimesAction?: (conversationId: string) => Promise<ActionResult<{ text: string }>>
  triageAction?: (input: {
    conversationId: string
    status?: string
    priority?: string
    assignedTo?: string | null
    handoffNote?: string | null
  }) => Promise<ActionResult>
  summarizeAction?: (conversationId: string) => Promise<ActionResult<{ summary: string }>>
  aiTriageAction?: (conversationId: string) => Promise<ActionResult<{ priority: string; reason: string }>>
  /** Site messages. A Space inbox must pass its own; without it the panel uses the staff-only pair. */
  liveChat?: LiveChatActions
}

const SCOPES: { key: ConversationScope; label: string }[] = [
  { key: 'mine', label: 'Mine' },
  { key: 'unassigned', label: 'Unassigned' },
  { key: 'all', label: 'All' },
]

function when(at: string): string {
  const t = Date.parse(at)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function hrefWith(
  basePath: string,
  base: Record<string, string | undefined>,
  patch: Record<string, string | undefined>,
): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) params.set(k, v)
  const q = params.toString()
  return q ? `${basePath}?${q}` : basePath
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-pill px-1.5 py-0.5 text-3xs font-semibold ${statusTone(status)}`}>
      {STATUS_LABELS[status as ConversationStatus] ?? status}
    </span>
  )
}

// WHOSE TURN (owner 2026-12-03: "I don't really understand what everything does"). The ticket statuses (Open,
// Waiting, Resolved) are an operator's words; this says who has to act. Your turn = they wrote last.
function TurnPill({ row }: { row: ConversationListRow }) {
  const done = row.status === 'resolved' || row.status === 'closed'
  const label = row.status === 'closed' ? 'Archived' : done ? 'Done' : row.awaitingReply ? 'Your turn' : 'Their turn'
  const tone = done ? 'bg-surface-elevated text-muted' : row.awaitingReply ? 'bg-primary text-on-primary' : 'bg-surface-elevated text-text'
  return <span className={`inline-flex items-center rounded-pill px-1.5 py-0.5 text-3xs font-semibold ${tone}`}>{label}</span>
}

export function ConversationWorkspace({
  rows,
  thread,
  agents,
  scope,
  status,
  basePath = '/admin/crm/conversations',
  actions = {},
  showScopes = true,
  readOnly = false,
  view,
  source,
  visitorQuestions = false,
  showStatusFilters = true,
  turnLabels = false,
  archivable = false,
  followUp,
  findable = false,
  find,
  page = 1,
  hasOlder = false,
}: {
  rows: ConversationListRow[]
  thread: ConversationThread | null
  agents: TriageAgent[]
  scope: ConversationScope
  status?: string
  /** The route this workspace lives at (operator vs leader inbox). Drives every in-workspace link. */
  basePath?: string
  /** Injected server actions (reply / draft / triage / summarize). Defaults = the operator actions. */
  actions?: WorkspaceActions
  /** Hide the Mine/Unassigned/All scope tabs (the leader inbox is already scoped to their own threads). */
  showScopes?: boolean
  /** Read-only view (a staff previewer of a Space): render the thread but no composer / triage controls. */
  readOnly?: boolean
  /** The platform inbox's list view (`sent` = sends nobody answered), carried on every in-workspace link. */
  view?: string
  /** Showing only the questions visitors sent through Concierge. Carried on every in-workspace link. */
  source?: 'concierge'
  /** Offer that filter: this Space has Concierge on its contact page. */
  visitorQuestions?: boolean
  /** Hide the status chips (the platform inbox filters with its own tiles instead). */
  showStatusFilters?: boolean
  /** Label each row by whose turn it is (Your turn / Their turn / Done) instead of the ticket status. */
  turnLabels?: boolean
  /** Show Archive / Restore in the reader (archive = the closed status; a new message reopens it). */
  archivable?: boolean
  /** A Space supplies its own authorized action. Only the platform inbox uses the staff action. */
  followUp?: ReactNode
  /** Offer a find box over every thread, not only the ones on screen. */
  findable?: boolean
  find?: string
  /** Which page of threads is showing, newest first, and whether older ones follow. */
  page?: number
  hasOlder?: boolean
}) {
  const baseParams = { view, source, scope, status, find, page: page > 1 ? String(page) : undefined, id: thread?.id }

  return (
    <div className="space-y-3">
      {/* Segments rail: scope + status, URL-as-state. */}
      {(showScopes || showStatusFilters) && (
        <div className="flex flex-wrap items-center gap-1.5">
        {showScopes &&
          SCOPES.map((s) => (
            <Link
              key={s.key}
              href={hrefWith(basePath, { view, source, status, find }, { scope: s.key })}
              className={`rounded-control px-2.5 py-1 text-meta font-semibold transition-colors ${
                scope === s.key ? 'bg-primary text-on-primary' : 'border border-border text-muted hover:bg-surface-elevated'
              }`}
            >
              {s.label}
            </Link>
          ))}
        {showScopes && showStatusFilters && <span className="mx-1 h-4 w-px bg-border" aria-hidden />}
        {showStatusFilters && (
        <Link
          href={hrefWith(basePath, { view, source, scope, find }, { status: undefined })}
          className={`rounded-control px-2.5 py-1 text-meta font-semibold transition-colors ${
            !status ? 'bg-surface-elevated text-text' : 'text-muted hover:bg-surface-elevated'
          }`}
        >
          Any status
        </Link>
        )}
        {showStatusFilters && (['open', 'waiting', 'resolved'] as const).map((st) => (
          <Link
            key={st}
            href={hrefWith(basePath, { view, source, scope, find }, { status: st })}
            className={`rounded-control px-2.5 py-1 text-meta font-semibold transition-colors ${
              status === st ? 'bg-surface-elevated text-text' : 'text-muted hover:bg-surface-elevated'
            }`}
          >
            {STATUS_LABELS[st]}
          </Link>
        ))}
        {(visitorQuestions || source) && (
          <Link
            href={hrefWith(basePath, { view, scope, status, find }, { source: source ? undefined : 'concierge' })}
            aria-current={source ? 'true' : undefined}
            className={`rounded-control px-2.5 py-1 text-meta font-semibold transition-colors ${
              source ? 'bg-surface-elevated text-text' : 'text-muted hover:bg-surface-elevated'
            }`}
          >
            Visitor questions
          </Link>
        )}
        </div>
      )}

      {findable && (
        <form action={basePath} role="search" className="flex flex-wrap items-center gap-2">
          {Object.entries({ view, source, scope, status }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          <Input type="search" name="find" defaultValue={find} maxLength={80} aria-label="Find a conversation" placeholder="Name, email or subject" className="!w-64 max-w-full" />
          <Button type="submit" variant="secondary" size="sm">Find</Button>
          {find && <Link href={hrefWith(basePath, { view, source, scope, status }, {})} className="text-meta text-muted underline">Clear</Link>}
        </form>
      )}

      {rows.length === 0 && !thread ? (
        <EmptyState
          icon={Inbox}
          title={find ? 'No conversations match' : source ? 'No visitor questions here' : view === 'sent' ? 'Every send has an answer' : view === 'waiting' ? 'You are all caught up' : view === 'archived' ? 'Nothing archived' : 'No conversations here'}
          description={
            find
              ? 'Try part of a name, an email address or a word from the subject.'
              : source
              ? 'When a visitor asks something your published answers do not cover, it lands here with the Space owner assigned.'
              : view === 'sent'
              ? 'Emails nobody has replied to yet wait here.'
              : view === 'waiting'
                ? 'Nobody is waiting on a reply from you. When someone writes, they show up here.'
                : view === 'archived'
                  ? 'Archive a conversation to tuck it away here. It comes back if they write again.'
                : 'When someone writes in or replies to an email, the thread shows up here.'
          }
        />
      ) : (
        // The reader bounds its own height (default: the viewport; the pull handle can stretch it), so the
        // thread scrolls INSIDE the reader and the composer stays docked no matter how long the run gets.
        // 18rem list column: 16rem read too skinny, 22rem too wide, 19rem still a touch wide —
        // owner-tuned.
        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_1fr]">
          {/* List pane. */}
          <ul className="max-h-[72vh] space-y-1 overflow-y-auto rounded-control border border-border bg-surface p-1 lg:max-h-[calc(100dvh-13rem)]">
            {rows.map((r) => {
              const active = r.id === thread?.id
              return (
                <li key={r.id}>
                  <Link
                    href={hrefWith(basePath, baseParams, { id: r.id })}
                    className={`block rounded-md px-3 py-2 ${active ? 'bg-surface-elevated' : 'hover:bg-surface-elevated'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-body-sm font-medium text-text">
                        {r.counterpartName || r.counterpartEmail || 'Unknown'}
                      </span>
                      <span className="shrink-0 text-3xs text-muted">{when(r.lastActivityAt)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {r.awaitingReply && (
                        <span className="inline-block size-1.5 shrink-0 rounded-pill bg-primary" aria-label="Awaiting reply" />
                      )}
                      <span className="truncate text-meta text-muted">{r.snippet || r.subject}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      {turnLabels ? <TurnPill row={r} /> : <StatusPill status={r.status} />}
                      {r.spaceName && (
                        <span className="truncate rounded-pill bg-surface-elevated px-1.5 py-0.5 text-3xs font-medium text-muted">
                          {r.spaceName}
                        </span>
                      )}
                      {r.assigneeName && <span className="truncate text-3xs text-muted">{r.assigneeName}</span>}
                    </div>
                  </Link>
                </li>
              )
            })}
            {(page > 1 || hasOlder) && (
              <li className="flex justify-between gap-2 px-3 py-2 text-meta font-semibold text-primary">
                {page > 1 ? <Link href={hrefWith(basePath, baseParams, { page: page > 2 ? String(page - 1) : undefined })}>Newer</Link> : <span />}
                {hasOlder && <Link href={hrefWith(basePath, baseParams, { page: String(page + 1) })}>Older</Link>}
              </li>
            )}
          </ul>

          {/* Reader pane. */}
          {thread ? (
            <ThreadReader
              key={thread.id}
              followUp={followUp}
              staffFollowUp={basePath === '/admin/crm/conversations'}
              thread={thread}
              agents={agents}
              actions={actions}
              readOnly={readOnly}
              archiveAfterHref={archivable ? hrefWith(basePath, { view }, {}) : null}
              // A live in-app chat gets the capability token so the reader can join the visitor's Broadcast channel.
              chatToken={thread.channel === 'in_app' ? makeChatToken(thread.ref) : null}
            />
          ) : (
            <div className="hidden lg:flex lg:h-[calc(100dvh-13rem)] lg:flex-col lg:justify-center">
              <EmptyState
                variant="first-use"
                icon={Inbox}
                title="Pick a conversation"
                description="Choose a thread from the list to read it and reply."
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ThreadReader({
  thread,
  agents,
  actions,
  readOnly,
  chatToken,
  archiveAfterHref = null,
  followUp,
  staffFollowUp,
}: {
  thread: ConversationThread
  agents: TriageAgent[]
  actions: WorkspaceActions
  readOnly?: boolean
  /** When set, the reader shows Archive / Restore and lands here afterwards. */
  archiveAfterHref?: string | null
  followUp?: ReactNode
  staffFollowUp: boolean
  /** For a live in-app chat: the capability token to join the visitor's Broadcast channel. */
  chatToken?: string | null
}) {
  // A live in-app chat swaps the static transcript + email composer for the real-time bridge (own message
  // list + typing + live composer). Read-only previewers still get the static transcript.
  const liveChat = thread.channel === 'in_app' && !readOnly && !!chatToken
  return (
    // The reader is never shorter than its open panels: a fixed height squeezed Follow up to one line and cut
    // Send off (LIVE-4724). Only the message list gives way, down to its own basis, and it scrolls.
    <ResizableReader className="flex min-h-[60vh] flex-col overflow-hidden rounded-control border border-border bg-surface lg:min-h-fit">
      <div className="flex items-start justify-between gap-2 border-b border-border p-3">
        <div className="min-w-0">
          <p className="truncate text-body-sm font-medium text-text">{thread.counterpartName || 'Unknown'}</p>
          {thread.counterpartEmail && <p className="truncate text-meta text-muted">{thread.counterpartEmail}</p>}
          <p className="mt-0.5 truncate text-2xs text-muted">
            #{thread.ref} · {thread.subject}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* Ported from the retired flat inbox (ADR-820): one tap files a follow-up task on the
              contact behind this thread. Only when a CRM contact is attached and the viewer can act. */}
          {staffFollowUp && thread.contactId && !readOnly && (
            <FollowUpButton contactId={thread.contactId} contactName={thread.counterpartName} />
          )}
          {archiveAfterHref !== null && !readOnly && (
            <ArchiveButton
              conversationId={thread.id}
              archived={thread.status === 'closed'}
              afterHref={archiveAfterHref}
              triageAction={actions.triageAction}
            />
          )}
          <StatusPill status={thread.status} />
        </div>
      </div>

      {!readOnly && followUp}
      <ContextBand thread={thread} />
      <AssignmentHistory thread={thread} />

      {liveChat ? (
        <>
          <ConversationTriage
            conversationId={thread.id}
            status={thread.status}
            priority={thread.priority}
            assignedTo={thread.assignedTo}
            agents={agents}
            triageAction={actions.triageAction}
            summarizeAction={actions.summarizeAction}
            aiTriageAction={actions.aiTriageAction}
          />
          <LiveChatBridge chatRef={thread.ref} token={chatToken!} conversationId={thread.id} space={actions.liveChat} />
          {/* The same pull handle ThreadStatic gets: drag (or arrow-key) the live chat taller too. */}
          <ThreadResizeHandle />
        </>
      ) : (
        <ThreadStatic thread={thread} agents={agents} actions={actions} readOnly={readOnly} />
      )}
    </ResizableReader>
  )
}

/** The conversation's origin + what it is attached to: kind and channel, then links to the Space, the
 *  support ticket, and any event/circle the context/metadata references (only what exists). */
function ContextBand({ thread }: { thread: ConversationThread }) {
  const chips: { key: string; label: string; href: string | null }[] = []
  if (thread.spaceName) {
    chips.push({
      key: 'space',
      label: thread.spaceName,
      href: thread.spaceSlug ? `/spaces/${thread.spaceSlug}` : null,
    })
  }
  if (thread.supportTicketId) {
    chips.push({ key: 'ticket', label: 'Support ticket', href: `/admin/support/${thread.supportTicketId}` })
  }
  for (const [i, ref] of thread.contextRefs.entries()) {
    chips.push({ key: `ref-${i}`, label: ref.label, href: ref.href })
  }

  const chipClass =
    'inline-flex max-w-48 items-center truncate rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-medium'
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-1.5">
      <span className="text-2xs text-muted">
        {KIND_LABELS[thread.kind] ?? thread.kind} · started over {channelLabel(thread.channel)}
      </span>
      {chips.map((c) =>
        c.href ? (
          <Link key={c.key} href={c.href} className={`${chipClass} text-primary hover:bg-primary/10`}>
            {c.label}
          </Link>
        ) : (
          <span key={c.key} className={`${chipClass} text-muted`}>
            {c.label}
          </span>
        ),
      )}
    </div>
  )
}

/** The assignment trail (scan2 L9-10): every hand-off this thread has had, newest first, folded
 *  behind a one-line summary so the reader pane stays about the messages. Rendered only when there
 *  is a trail; a thread nobody has assigned yet says nothing here. */
function AssignmentHistory({ thread }: { thread: ConversationThread }) {
  if (!thread.assignments?.length) return null
  const latest = thread.assignments[0]
  return (
    <details className="border-b border-border px-3 py-1.5">
      <summary className="flex cursor-pointer items-center gap-1.5 text-2xs text-muted">
        <UserCheck className="h-3 w-3 shrink-0" aria-hidden />
        <span className="truncate">
          {assignmentSentence(latest)} · {when(latest.createdAt)}
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          {thread.assignments.length} {thread.assignments.length === 1 ? 'hand-off' : 'hand-offs'}
        </span>
      </summary>
      <ul className="mt-1.5 space-y-1 pb-1">
        {thread.assignments.map((a) => (
          <li key={a.id} className="flex items-baseline justify-between gap-2 text-2xs text-muted">
            <span className="truncate text-text">{assignmentSentence(a)}</span>
            <span className="shrink-0">{when(a.createdAt)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function ThreadStatic({
  thread,
  agents,
  actions,
  readOnly,
}: {
  thread: ConversationThread
  agents: TriageAgent[]
  actions: WorkspaceActions
  readOnly?: boolean
}) {
  const sourceMessageId = thread.messages.findLast(m => !m.isInternal && m.direction === 'inbound')?.id
  return (
    <>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 lg:basis-32">
        {thread.earlierHidden && (
          <p className="text-center text-2xs text-muted">Showing the latest {thread.messages.length} messages. Older ones are still saved.</p>
        )}
        {thread.messages.length === 0 && <p className="text-body-sm text-muted">No messages yet.</p>}
        {thread.messages.map((m) =>
          m.isInternal ? (
            <div key={m.id} className="rounded-control border border-warning/40 bg-warning-bg/50 px-3 py-2">
              <p className="flex items-center gap-1 text-2xs uppercase tracking-wide text-warning">
                <Lock className="h-3 w-3" /> Note · {m.authorName} · {when(m.occurredAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-body-sm text-text">{m.body}</p>
            </div>
          ) : (
            <MessageBubble key={m.id} message={m} />
          ),
        )}
      </div>

      {/* The pull handle: drag to make the chat area taller; double-click resets. */}
      <ThreadResizeHandle />

      {readOnly ? (
        <p className="border-t border-border p-3 text-2xs text-muted">
          You are previewing this space. Replying and triage are available to the space owner.
        </p>
      ) : (
        <>
          <ConversationTriage
            conversationId={thread.id}
            status={thread.status}
            priority={thread.priority}
            assignedTo={thread.assignedTo}
            agents={agents}
            triageAction={actions.triageAction}
            summarizeAction={actions.summarizeAction}
            aiTriageAction={actions.aiTriageAction}
            sourceMessageId={sourceMessageId}
          />
          <ConversationComposer
            draftScope={actions.draftScope}
            sourceMessageId={sourceMessageId}
            conversationId={thread.id}
            counterpartName={thread.counterpartName}
            faqReference={thread.faqReference}
            sendAction={actions.sendAction}
            draftAction={actions.draftAction}
            offerTimesAction={actions.offerTimesAction}
          />
        </>
      )}
    </>
  )
}

/** Human file size (KB / MB). */
function fileSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** The files the sender attached, each a download link (LIVE-3146). Renders nothing when there are none. */
function AttachmentList({ attachments }: { attachments?: ConversationThreadMessage['attachments'] }) {
  if (!attachments?.length) return null
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5 border-t border-border pt-2" aria-label="Attachments">
      {attachments.map((a) => (
        <li key={a.url}>
          <a
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-control border border-border bg-surface px-2 py-1 text-2xs font-medium text-text hover:border-primary/40"
          >
            <Paperclip className="h-3 w-3 shrink-0 text-muted" aria-hidden />
            <span className="truncate">{a.filename}</span>
            {fileSize(a.size) && <span className="shrink-0 text-muted">{fileSize(a.size)}</span>}
          </a>
        </li>
      ))}
    </ul>
  )
}

/**
 * ONE bubble, per-channel variants (no forks): in_app = clean chat bubble, sms = compact text-message
 * style, email = an email card whose NEW content is the readable body and whose quoted trail (if any)
 * sits behind a collapsed "Show earlier messages" toggle. Every bubble carries a footer caption naming
 * how it came in (Site Message / Email / Text) plus the delivery state when it is worth knowing.
 */
function MessageBubble({ message: m }: { message: ConversationThreadMessage }) {
  const outbound = m.direction === 'outbound'
  const delivery = DELIVERY_LABELS[m.deliveryStatus]
  const deliveryTone = m.deliveryStatus === 'bounced' || m.deliveryStatus === 'failed' ? 'text-danger' : 'text-subtle'

  let bubble: ReactNode
  if (m.channel === 'email') {
    bubble = (
      <div
        className={`w-fit max-w-[88%] rounded-control border px-3 py-2 ${
          outbound ? 'border-primary/25 bg-primary/10' : 'border-border bg-surface-elevated'
        }`}
      >
        <p className="text-2xs font-semibold text-muted">{m.authorName}</p>
        <p className="mt-1 whitespace-pre-wrap text-body-sm text-text">{m.body}</p>
        {m.quotedTrail && (
          <details className="group mt-2 border-t border-border pt-1.5">
            <summary className="cursor-pointer list-none text-2xs font-medium text-muted hover:text-text [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Show earlier messages</span>
              <span className="hidden group-open:inline">Hide</span>
            </summary>
            <p className="mt-1.5 whitespace-pre-wrap text-meta text-subtle">{m.quotedTrail}</p>
          </details>
        )}
        <AttachmentList attachments={m.attachments} />
      </div>
    )
  } else if (m.channel === 'sms') {
    bubble = (
      <div
        className={`w-fit max-w-[70%] rounded-card px-3 py-1.5 ${
          outbound ? 'bg-primary/10' : 'bg-surface-elevated'
        }`}
      >
        <p className="whitespace-pre-wrap text-body-sm text-text">{m.body}</p>
      </div>
    )
  } else {
    bubble = (
      <div
        className={`w-fit max-w-[80%] rounded-control px-3 py-2 ${outbound ? 'bg-primary/10' : 'bg-surface-elevated'}`}
      >
        <p className="whitespace-pre-wrap text-body-sm text-text">{m.body}</p>
      </div>
    )
  }

  return (
    <div id={`relay-message-${m.id}`} className={`flex flex-col gap-0.5 ${outbound ? 'items-end' : 'items-start'}`}>
      {bubble}
      <p className="px-1 text-3xs text-muted">
        {m.authorName} · {channelLabel(m.channel)} · {when(m.occurredAt)}
        {m.answerSource && <span> · Used your answer to “{m.answerSource}”</span>}
        {delivery && (
          <span className={deliveryTone}> · {delivery}</span>
        )}
      </p>
    </div>
  )
}
