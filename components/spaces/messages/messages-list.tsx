'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Inbox } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { EmptyState } from '@/components/ui/empty-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { StatusChip } from '@/components/admin/status'
import { LocalTime } from '@/components/ui/local-time'
import { buttonClasses } from '@/components/ui/button'
import { VeraReply } from './vera-reply'
import {
  MESSAGE_FILTERS,
  MESSAGE_KIND_LABEL,
  filterMessages,
  waitingLine,
  type MessageFilter,
  type MessageRow,
} from '@/lib/comms/messages-core'

// ONE INBOX (EMAIL-159, plan 5.1, screens S5 / S5b / S5c). Email replies, site chat, contact form and event
// questions in one list with a source chip, plus upcoming bookings under Bookings. A row opens the thread in the
// full inbox, where the reply, Vera's draft and the follow-ups already live, so this list adds no new send path.

export function MessagesList({
  rows,
  workspaceHref,
  slug,
  veraReply = false,
}: {
  rows: MessageRow[]
  workspaceHref: string
  slug: string
  /** EMAIL-160: Vera may write a reply on a waiting email thread (MESSAGES_VERA_REPLY_ENABLED). */
  veraReply?: boolean
}) {
  const [filter, setFilter] = useState<MessageFilter>(() => (rows.some((r) => r.waiting) ? 'waiting' : 'all'))
  const shown = useMemo(() => filterMessages(rows, filter), [rows, filter])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-card-title text-text" aria-live="polite">{waitingLine(rows)}</p>
        <Link href={workspaceHref} className={buttonClasses('secondary', 'md')}>Open the full inbox</Link>
      </div>
      <SegmentedControl label="Show messages" value={filter} onChange={setFilter} segments={MESSAGE_FILTERS} />
      {shown.length === 0 ? (
        filter === 'waiting' || (filter === 'all' && rows.length === 0) ? (
          <EmptyState
            icon={Inbox}
            title="You are all caught up"
            description="Everyone who wrote has an answer."
            action={
              filter === 'waiting' ? (
                <button type="button" className={buttonClasses('secondary', 'md')} onClick={() => setFilter('all')}>See all messages</button>
              ) : undefined
            }
          />
        ) : (
          <EmptyState icon={Inbox} title="Nothing here" description="Pick another filter to see more." />
        )
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
          {shown.map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="flex min-h-11 items-start gap-3 px-4 py-3 hover:bg-surface-elevated">
                <Avatar src={null} name={r.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-body-sm font-semibold text-text">{r.name}</span>
                    <span className="shrink-0 text-meta text-muted"><LocalTime iso={r.at} /></span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2">
                    <StatusChip tone="neutral">{MESSAGE_KIND_LABEL[r.kind]}</StatusChip>
                    {r.waiting && <StatusChip tone="info">Waiting</StatusChip>}
                  </span>
                  <span className="mt-1 block truncate text-body-sm text-muted">{r.line}</span>
                </span>
              </Link>
              {veraReply && r.waiting && r.replyThreadId && <VeraReply slug={slug} threadId={r.replyThreadId} href={r.href} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
