'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/field'
import { StatusChip } from '@/components/admin/status'
import { isError } from '@/lib/action-result'
import {
  sendSpaceConversationReplyAction,
  writeSpaceConversationReplyAction,
} from '@/app/(main)/spaces/[slug]/crm/conversations-actions'

// VERA WRITES A REPLY IN MESSAGES (EMAIL-160, plan 5.2, screens S5a / S5d / P9). On a waiting email thread the
// owner taps "Write a reply": Vera answers from the thread and the Space's own facts, and the reply shows here
// as "Reply ready" to read, change and Send. Or Vera says "This one is yours" with why. Nothing sends until the
// owner taps Send, which is the inbox's own reply action (consent, suppression, reply address, signature).

type State =
  | { step: 'idle' }
  | { step: 'ready'; body: string }
  | { step: 'yours'; why: string }
  | { step: 'sent' }
  | { step: 'error'; message: string }

export function VeraReply({ slug, threadId, href }: { slug: string; threadId: string; href: string }) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const [pending, start] = useTransition()

  const write = () =>
    start(async () => {
      const res = await writeSpaceConversationReplyAction(slug, threadId)
      if (isError(res)) return setState({ step: 'error', message: res.error })
      setState(res.data.kind === 'ready' ? { step: 'ready', body: res.data.body } : { step: 'yours', why: res.data.why })
    })

  const send = (body: string) =>
    start(async () => {
      const res = await sendSpaceConversationReplyAction(slug, { conversationId: threadId, body })
      if (isError(res)) return setState({ step: 'error', message: res.error })
      setState({ step: 'sent' })
    })

  if (state.step === 'sent') {
    return <p role="status" className="px-4 pb-3 text-body-sm text-success">Sent. It is on the thread now.</p>
  }

  return (
    <div className="space-y-2 px-4 pb-3">
      {state.step === 'idle' && (
        <Button variant="secondary" size="sm" onClick={write} disabled={pending} className="min-h-11">
          <Sparkles className="size-4" aria-hidden />
          {pending ? 'Vera is writing…' : 'Write a reply'}
        </Button>
      )}
      {state.step === 'ready' && (
        <div className="space-y-2 rounded-card border border-border bg-surface-elevated p-3">
          <StatusChip tone="brand">Reply ready</StatusChip>
          <label className="sr-only" htmlFor={`reply-${threadId}`}>Your reply</label>
          <Textarea
            id={`reply-${threadId}`}
            rows={6}
            value={state.body}
            onChange={(e) => setState({ step: 'ready', body: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send(state.body)} disabled={pending || !state.body.trim()} className="min-h-11">
              {pending ? 'Sending…' : 'Send'}
            </Button>
            <Link href={href} className="inline-flex min-h-11 items-center px-3 text-body-sm font-medium text-primary-strong underline-offset-2 hover:underline">
              Open the thread
            </Link>
          </div>
        </div>
      )}
      {state.step === 'yours' && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip tone="warning">This one is yours</StatusChip>
          <span className="text-body-sm text-muted">{state.why}</span>
          <Link href={href} className="inline-flex min-h-11 items-center px-2 text-body-sm font-medium text-primary-strong underline-offset-2 hover:underline">
            Open it
          </Link>
        </div>
      )}
      {state.step === 'error' && (
        <p role="alert" className="text-body-sm text-danger">
          {state.message}{' '}
          <Link href={href} className="font-medium text-primary-strong underline-offset-2 hover:underline">Open it</Link>
        </p>
      )}
    </div>
  )
}
