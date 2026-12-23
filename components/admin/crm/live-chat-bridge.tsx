'use client'

// Operator-side live panel for an in-app chat conversation (ADR-816). Replaces the email composer in the
// Conversations reader when the thread's channel is `in_app`: it joins the same token-named Broadcast
// channel as the visitor's widget, so messages and the typing indicator are live both ways. Message history
// is the durable server truth (loaded via the admin action); the operator's reply persists then broadcasts.

import { useRef, useState } from 'react'
import { useSupportChat } from '@/components/chat/use-support-chat'
import { sendOperatorChatReplyAction, loadOperatorChatHistoryAction } from '@/app/support-chat/operator-actions'
import { ChatComposer } from '@/components/ui/chat-composer'
import { useStickToBottom } from '@/components/ui/use-stick-to-bottom'
import type { ActionResult } from '@/lib/action-result'
import type { ChatMessage } from '@/lib/comms/support-chat'

/** A Space inbox passes its own pair. The defaults are Frequency staff only: for anyone else their guard
 *  redirects to the Feed, which is where a Space owner landed on opening a site message (LIVE-4723). */
export interface LiveChatActions {
  viewerName: string
  loadAction: (input: { conversationId: string }) => Promise<ActionResult<{ messages: ChatMessage[] }>>
  sendAction: (input: { conversationId: string; body: string }) => Promise<ActionResult<ChatMessage>>
}

export function LiveChatBridge({ chatRef, token, conversationId, space }: {
  chatRef: string
  token: string
  conversationId: string
  space?: LiveChatActions
}) {
  const [viewerId] = useState(() => `op-${crypto.randomUUID()}`)
  const { messages, loading, error, send, typingNames, notifyTyping } = useSupportChat({
    token,
    viewerId,
    viewerName: space?.viewerName ?? 'Frequency',
    role: 'staff',
    persist: (body) => space ? space.sendAction({ conversationId, body }) : sendOperatorChatReplyAction({ ref: chatRef, body }),
    loadHistory: () => space ? space.loadAction({ conversationId }) : loadOperatorChatHistoryAction({ ref: chatRef }),
  })
  const [draft, setDraft] = useState('')
  const inFlight = useRef<string | null>(null)
  const { ref: listRef, stickNow } = useStickToBottom<HTMLDivElement>([messages.length, typingNames.length])

  function onSend() {
    const body = draft.trim()
    // A second press lands before the box has cleared. The same words go once.
    if (!body || inFlight.current === body) return
    inFlight.current = body
    setDraft('')
    stickNow()
    // Put the words back if the send failed. Clearing the box and showing an error banner
    // while the reply itself evaporates is the worst of both.
    void send(body).then((sent) => {
      inFlight.current = null
      if (!sent) setDraft((cur) => (cur ? cur : body))
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:basis-64">
      <div className="flex items-center gap-2 border-t border-border px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wide text-primary-strong">
          <span className="size-1.5 animate-pulse rounded-pill bg-primary" /> Live chat
        </span>
        {typingNames.length > 0 && <span className="text-2xs text-muted">visitor is typing…</span>}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
        {loading && <p className="text-center text-2xs text-muted">Loading…</p>}
        {messages.map((m) => (
          <div key={m.id} className={m.author === 'staff' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={`max-w-[80%] whitespace-pre-wrap rounded-card px-3 py-2 text-body-sm ${
                m.author === 'staff' ? 'bg-primary/10 text-text' : 'bg-surface-elevated text-text'
              }`}
            >
              {m.body}
            </div>
          </div>
        ))}
      </div>
      <ChatComposer
        className="border-t border-border p-2"
        value={draft}
        onValueChange={(next) => { setDraft(next); notifyTyping() }}
        onSend={onSend}
        label="Reply live"
        placeholder="Reply live…"
        error={error}
        showHint={false}
      />
    </div>
  )
}
