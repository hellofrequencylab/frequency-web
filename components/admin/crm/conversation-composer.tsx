'use client'

// The docked composer for one conversation (ADR-812 Phase 3): a Reply / Note segmented toggle, the body
// field, an optional "Coach my reply" affordance (Phase 5), and the gated Send. A public reply enqueues
// an outbound email that threads back to this conversation; an internal note is staff-only. The reply +
// draft actions are INJECTED (default to the operator actions) so the same composer serves the operator
// inbox and the leader inbox.

import Link from 'next/link'
import { useRelayDraft } from '@/lib/comms/use-relay-draft'
import { earlierDrafts, forgetDrafts, keepDraft, replacesDraft, type EarlierDraft } from '@/lib/comms/draft-history'
import type { FaqReference } from '@/lib/crm/relay-faq'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, History, Loader2, Lock, Send, Sparkles } from 'lucide-react'
import { appendOffer } from '@/lib/messages/offer-times'
import { isError, type ActionResult } from '@/lib/action-result'
import { sendConversationReply } from '@/app/(main)/admin/crm/conversations/actions'
import { Textarea } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

type SendAction = (input: { conversationId: string; body: string; isInternal?: boolean }) => Promise<ActionResult>
type DraftAction = (conversationId: string) => Promise<ActionResult<{ draft: string }>>
type OfferTimesAction = (conversationId: string) => Promise<ActionResult<{ text: string }>>

type ComposerProps = {
  draftScope?: string
  sourceMessageId?: string
  faqReference?: FaqReference
  conversationId: string
  counterpartName: string | null
  /** The gated reply action (defaults to the operator action; the leader inbox injects its own). */
  sendAction?: SendAction
  /** Optional "Coach my reply" action; the button only shows when it is provided. */
  draftAction?: DraftAction
  /** BOOK-022: optional "Offer times" action. It adds real open booking times under what is written;
   *  nothing is sent until the person presses Send. The button only shows when it is provided. */
  offerTimesAction?: OfferTimesAction
}

export function ConversationComposer(props: ComposerProps) {
  // A reused inbox panel must never carry another guest's draft, note or pending offer.
  return <ThreadComposer key={`${props.draftScope}:${props.conversationId}`} {...props} />
}

function ThreadComposer({
  conversationId,
  counterpartName,
  sendAction = sendConversationReply,
  draftAction,
  offerTimesAction,
  faqReference,
  draftScope,
  sourceMessageId,
}: ComposerProps) {
  const router = useRouter()
  const editor = useRef<HTMLTextAreaElement>(null)
  const [pending, start] = useTransition()
  const [drafting, startDraft] = useTransition()
  const scope = draftScope && `relay:${draftScope}:${conversationId}`
  const [reply, setReply, clearReply] = useRelayDraft(scope && `${scope}:reply`)
  const [note, setNote, clearNote] = useRelayDraft(scope && `${scope}:note`)
  const [internal, setInternal] = useState(false)
  const body = internal ? note : reply
  const setBody = internal ? setNote : setReply
  const draftKey = scope && `${scope}:${internal ? 'note' : 'reply'}`
  const [earlier, setEarlier] = useState<EarlierDraft[] | null>(null)
  function switchMode(next: boolean) {
    if (next === internal || pending) return
    setInternal(next)
    setEarlier(null)
    setError(null)
    setGuidance(null)
  }
  const [error, setError] = useState<string | null>(null)
  // Coaching may finish after a newer inbound question replaces the source.
  // Preserve the human's text, but never point older advice at the new message.
  const [review, setGuidance] = useState<{ source?: string; text: string } | null>(null)
  const guidance = review && review.source === sourceMessageId ? review.text : null
  const [offering, startOffer] = useTransition()

  function submit() {
    const text = body.trim()
    if (!text || pending || offering || drafting) return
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
      if (internal) clearNote()
      else clearReply()
      forgetDrafts(draftKey)
      setEarlier(null)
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
      setGuidance({ source: sourceMessageId, text: res.data.draft })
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
      keepDraft(draftKey, reply)
      // Their own words stay exactly as typed; the times go underneath.
      setReply((own) => appendOffer(own, offer))
    })
  }

  return (
    <div className="border-t border-border p-3">
      <div className="mb-2 flex items-center gap-1 rounded-control bg-surface-elevated p-0.5 text-meta">
        <button
          type="button"
          disabled={pending || drafting || offering}
          onClick={() => switchMode(false)}
          aria-pressed={!internal}
          className={`flex-1 rounded-md px-2 py-1 font-semibold transition-colors ${
            !internal ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
          }`}
        >
          Reply
        </button>
        <button
          type="button"
          disabled={pending || drafting || offering}
          onClick={() => switchMode(true)}
          aria-pressed={internal}
          className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
            internal ? 'bg-surface text-warning lift-1' : 'text-muted'
          }`}
        >
          <Lock className="h-3 w-3" /> Note
        </button>
      </div>

      {faqReference && !internal && (
        <details className="mb-2 max-h-40 overflow-y-auto rounded-control bg-surface-elevated px-3 py-2 text-meta">
          <summary className="cursor-pointer font-semibold text-primary-strong">
            {faqReference.source ? 'Concierge · Review a Space FAQ' : 'Concierge · Ask a teammate'}
          </summary>
          {faqReference.source ? (
            <>
              <p className="mt-1 font-semibold">{faqReference.source.question}</p>
              <p className="my-1 whitespace-pre-wrap break-words">{faqReference.source.answer}</p>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                disabled={pending || drafting || offering || reply.includes(faqReference.source.answer)}
                onClick={() => {
                  const text = faqReference.source?.answer.trim()
                  if (text) {
                    keepDraft(draftKey, reply)
                    setReply(own => [own.trimEnd(), text].filter(Boolean).join('\n\n'))
                    setGuidance(null)
                  }
                }}
              >Add to draft</Button>
            </>
          ) : (
            <>
              <p className="my-1">
                {faqReference.reason === 'personal'
                  ? 'Check the request with the team before replying. A public policy cannot confirm an individual case.'
                  : faqReference.reason === 'ambiguous'
                    ? 'Several answers match. Check which policy applies and clarify overlapping FAQs.'
                    : 'No clear FAQ match. If this comes up often, review a general answer with the team.'}
              </p>
              <p className="my-1">Leave a private note, then use Assignee to pass the question to a teammate.</p>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                disabled={pending || drafting || offering}
                onClick={() => {
                  switchMode(true)
                  editor.current?.focus()
                }}
              >Write a private note</Button>
            </>
          )}
          {faqReference.reason !== 'personal' && (
            <>
              <Link className="mt-1 block underline" href={faqReference.href} target="_blank" rel="noopener noreferrer">
                Review Space FAQs
              </Link>
              {!faqReference.source && <p>Write public guidance in your own words. No conversation details are copied.</p>}
            </>
          )}
        </details>
      )}
      <Textarea
        ref={editor}
        value={body}
        readOnly={pending}
        onChange={(e) => {
          if (replacesDraft(body, e.target.value)) keepDraft(draftKey, body)
          setBody(e.target.value)
          setGuidance(null)
        }}
        onBlur={() => keepDraft(draftKey, body)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
        }}
        rows={3}
        placeholder={internal ? 'A note only your team can see...' : `Reply to ${counterpartName || 'them'}...`}
        aria-label={internal ? 'Internal note' : 'Reply'}
        className="resize-none leading-relaxed"
      />
      {draftKey && (
        <div className="mt-1">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-expanded={!!earlier}
            disabled={pending}
            onClick={() => setEarlier(earlier ? null : earlierDrafts(draftKey).filter(row => row.text !== body))}
          >
            <History className="h-3.5 w-3.5" /> Earlier drafts
          </Button>
          {earlier && (earlier.length === 0 ? (
            <p className="px-2 text-2xs text-muted">No earlier versions yet. This tab keeps your last five for an hour.</p>
          ) : (
            <ul aria-label="Earlier drafts" className="mt-1 max-h-40 space-y-1 overflow-y-auto">
              {earlier.map(row => (
                <li key={row.at + row.text} className="flex items-center justify-between gap-2 rounded-control bg-surface-elevated px-3 py-1.5">
                  <span className="min-w-0 truncate text-meta text-text">{row.text}</span>
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => {
                      keepDraft(draftKey, body)
                      setBody(row.text)
                      setGuidance(null)
                      setEarlier(null)
                      editor.current?.focus()
                    }}
                  >Restore</Button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
      {guidance && <aside aria-label="Reply coaching" className="mt-2 whitespace-pre-line rounded-control border border-border p-3 text-meta">{guidance}
        {sourceMessageId && <a href={`#relay-message-${sourceMessageId}`} className="mt-2 block underline">Review source message</a>}
        <p className="mt-2 text-muted">Your reply is unchanged. Write and send it in your own words.</p></aside>}
      {error && (
        <p role="alert" className="mt-1 text-meta text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {(draftAction || offerTimesAction) && !internal ? (
          <div className="flex flex-wrap items-center gap-2">
          {draftAction ? (
          <Button
            type="button"
            onClick={draft}
            disabled={drafting || pending}
            title="Get questions to help you write your reply"
            variant="secondary"
            size="xs"
          >
            {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Coach my reply
          </Button>
          ) : null}
          {offerTimesAction ? (
          <Button
            type="button"
            onClick={offerTimes}
            disabled={offering || pending}
            title="Add three open booking times to your reply"
            variant="secondary"
            size="xs"
          >
            {offering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
            Offer times
          </Button>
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
          disabled={pending || drafting || offering || !body.trim()}
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {internal ? 'Add note' : 'Send reply'}
        </Button>
      </div>
    </div>
  )
}
