'use client'

// The docked composer for one conversation (ADR-812 Phase 3): a Reply / Note segmented toggle, the body
// field, an optional "Coach my reply" affordance (Phase 5), and the gated Send. A public reply enqueues
// an outbound email that threads back to this conversation; an internal note is staff-only. The reply +
// draft actions are INJECTED (default to the operator actions) so the same composer serves the operator
// inbox and the leader inbox.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, Loader2, Lock, Send, Sparkles } from 'lucide-react'
import { appendOffer } from '@/lib/messages/offer-times'
import { isError, type ActionResult } from '@/lib/action-result'
import { sendConversationReply } from '@/app/(main)/admin/crm/conversations/actions'
import { Textarea } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

type SendAction = (input: { conversationId: string; body: string; isInternal?: boolean }) => Promise<ActionResult>
type DraftAction = (conversationId: string) => Promise<ActionResult<{ draft: string }>>
type OfferTimesAction = (conversationId: string) => Promise<ActionResult<{ text: string }>>

export function ConversationComposer({
  conversationId,
  counterpartName,
  sendAction = sendConversationReply,
  draftAction,
  offerTimesAction,
}: {
  conversationId: string
  counterpartName: string | null
  /** The gated reply action (defaults to the operator action; the leader inbox injects its own). */
  sendAction?: SendAction
  /** Optional "Coach my reply" action; the button only shows when it is provided. */
  draftAction?: DraftAction
  /** BOOK-022: optional "Offer times" action. It adds real open booking times under what is written;
   *  nothing is sent until the person presses Send. The button only shows when it is provided. */
  offerTimesAction?: OfferTimesAction
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [drafting, startDraft] = useTransition()
  const [body, setBody] = useState('')
  const [internal, setInternal] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guidance, setGuidance] = useState<string | null>(null)
  const [offering, startOffer] = useTransition()

  function submit() {
    const text = body.trim()
    if (!text || pending) return
    setError(null)
    start(async () => {
      // A rejected action promise (server timeout, a redeploy invalidating the action reference, a
      // dropped connection) must NOT escape this transition — an uncaught rejection here bubbles to
      // the admin error boundary and takes down the whole workspace. Catch it and fail inline.
      let res: ActionResult
      try {
        res = await sendAction({ conversationId, body: text, isInternal: internal })
      } catch {
        setError(
          internal
            ? 'Could not save the note. Your text is still here. Try again.'
            : 'Could not send the reply. Your text is still here. Try again.',
        )
        return
      }
      if (isError(res)) {
        setError(res.error)
        return
      }
      setBody('')
      setGuidance(null)
      router.refresh()
    })
  }

  function draft() {
    if (!draftAction || drafting) return
    setError(null)
    startDraft(async () => {
      // Same guard as submit(): drafting calls a model server-side, so this is the request most
      // likely to time out. A rejection renders inline; the thread and the page stay up.
      let res: ActionResult<{ draft: string }>
      try {
        res = await draftAction(conversationId)
      } catch {
        setError('Vera could not review this thread right now. The thread is fine. Try again in a moment.')
        return
      }
      if (isError(res)) {
        setError(res.error)
        return
      }
      setGuidance(res.data.draft)
    })
  }

  function offerTimes() {
    if (!offerTimesAction || offering) return
    setError(null)
    startOffer(async () => {
      let res: ActionResult<{ text: string }>
      try {
        res = await offerTimesAction(conversationId)
      } catch {
        setError('Could not read your open times. Your text is still here. Try again.')
        return
      }
      if (isError(res)) {
        setError(res.error)
        return
      }
      const offer = res.data.text
      // Their own words stay exactly as typed; the times go underneath.
      setBody((own) => appendOffer(own, offer))
    })
  }

  return (
    <div className="border-t border-border p-3">
      <div className="mb-2 flex items-center gap-1 rounded-control bg-surface-elevated p-0.5 text-meta">
        <button
          type="button"
          onClick={() => setInternal(false)}
          aria-pressed={!internal}
          className={`flex-1 rounded-md px-2 py-1 font-semibold transition-colors ${
            !internal ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
          }`}
        >
          Reply
        </button>
        <button
          type="button"
          onClick={() => setInternal(true)}
          aria-pressed={internal}
          className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
            internal ? 'bg-surface text-warning lift-1' : 'text-muted'
          }`}
        >
          <Lock className="h-3 w-3" /> Note
        </button>
      </div>

      <Textarea
        value={body}
        onChange={(e) => {
          setBody(e.target.value)
          setGuidance(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
        }}
        rows={3}
        placeholder={internal ? 'A note only your team can see...' : `Reply to ${counterpartName || 'them'}...`}
        aria-label={internal ? 'Internal note' : 'Reply'}
        className="resize-none leading-relaxed"
      />
      {guidance && <aside aria-label="Reply coaching" className="mt-2 whitespace-pre-line rounded-control border border-border p-3 text-meta">{guidance}<p className="mt-2 text-muted">Your reply is unchanged. Write and send it in your own words.</p></aside>}
      {error && (
        <p role="alert" className="mt-1 text-meta text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        {(draftAction || offerTimesAction) && !internal ? (
          <div className="flex flex-wrap items-center gap-2">
          {draftAction ? (
          <button
            type="button"
            onClick={draft}
            disabled={drafting || pending}
            title="Get questions to help you write your reply"
            className="inline-flex items-center gap-1.5 rounded-control border border-border px-2.5 py-1.5 text-meta font-semibold text-muted transition-colors hover:bg-surface-elevated hover:text-text disabled:opacity-50"
          >
            {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Coach my reply
          </button>
          ) : null}
          {offerTimesAction ? (
          <button
            type="button"
            onClick={offerTimes}
            disabled={offering || pending}
            title="Add three open booking times to your reply"
            className="inline-flex items-center gap-1.5 rounded-control border border-border px-2.5 py-1.5 text-meta font-semibold text-muted transition-colors hover:bg-surface-elevated hover:text-text disabled:opacity-50"
          >
            {offering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
            Offer times
          </button>
          ) : null}
          </div>
        ) : (
          <p className="text-2xs text-muted">
            {internal ? 'Only your team sees notes.' : 'Their reply comes back to this thread. Opt-outs are honored.'}
          </p>
        )}
        <Button
          size="sm"
          type="button"
          onClick={submit}
          disabled={pending || !body.trim()}
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {internal ? 'Add note' : 'Send reply'}
        </Button>
      </div>
    </div>
  )
}
