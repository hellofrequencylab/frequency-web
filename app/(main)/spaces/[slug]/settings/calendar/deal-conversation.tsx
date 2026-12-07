'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import type { DealConversationMessage } from '@/lib/crm/deal-conversation'
import { loadDealConversation } from './deal-conversation-actions'

// THE CONVERSATION ON A DEAL'S CARD (owner 2026-12-02: Projects' Messages tab "about the same layout as our
// CRM messaging function"). Every email this Space has traded with the deal's person, oldest first, theirs on
// the left and ours on the right, read from the same threads People & Messages shows. Read only: the message
// box above writes the next one, and a full thread opens in the inbox.

function when(at: string): string {
  const t = Date.parse(at)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function DealConversation({ slug, planId }: { slug: string; planId: string }) {
  const [messages, setMessages] = useState<DealConversationMessage[] | null>(null)
  const [inboxHref, setInboxHref] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, start] = useTransition()

  const load = () =>
    start(async () => {
      const res = await loadDealConversation(slug, planId).catch(() => null)
      if (!res || isError(res)) {
        setFailed(true)
        return
      }
      setFailed(false)
      setMessages(res.data.messages)
      setInboxHref(res.data.inboxHref)
    })

  useEffect(() => {
    load()
    // Once per deal opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, planId])

  return (
    <section aria-labelledby={`deal-conversation-${planId}`} className="space-y-3 rounded-card border border-border bg-surface p-4" data-deal-conversation>
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`deal-conversation-${planId}`} className="text-body font-semibold text-text">Conversation</h3>
        <div className="flex items-center gap-3">
          {inboxHref ? (
            <Link href={inboxHref} className="text-meta font-semibold text-primary-strong hover:underline">
              Open in People &amp; Messages
            </Link>
          ) : null}
          <Button type="button" variant="ghost" size="sm" onClick={load} disabled={loading}>
            {loading ? 'Loading' : 'Refresh'}
          </Button>
        </div>
      </div>
      {failed ? (
        <p className="text-body-sm text-muted">The conversation could not load. Try Refresh.</p>
      ) : messages === null ? (
        <p className="text-body-sm text-muted">Loading the conversation.</p>
      ) : messages.length === 0 ? (
        <p className="text-body-sm text-muted">No emails with them yet. The first one you send shows here, and so does their reply.</p>
      ) : (
        <ol className="space-y-3">
          {messages.map((m) => (
            <li key={m.id} className={`flex ${m.direction === 'outbound' ? 'justify-end' : 'justify-start'}`} data-direction={m.direction}>
              <div className={`max-w-[85%] rounded-card px-3 py-2 ${m.direction === 'outbound' ? 'border border-primary/25 bg-primary/10' : 'border border-border bg-surface-elevated'}`}>
                <p className="text-meta text-muted">
                  {m.authorName} · {when(m.occurredAt)}
                </p>
                <p className="whitespace-pre-wrap break-words text-body-sm text-text">{m.body}</p>
                {m.attachments?.length ? (
                  <ul className="mt-2 space-y-1 border-t border-border pt-2" aria-label="Attachments">
                    {m.attachments.map((a) => (
                      <li key={a.url}>
                        <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-meta font-semibold text-primary-strong hover:underline">
                          {a.filename}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
