'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/field'
import { registerAskHost, type AskAnswer, type AskRequest } from '@/lib/ui/ask'

interface Pending {
  id: number
  request: AskRequest
  answer: (value: AskAnswer) => void
}

/** The house dialog behind askConfirm, askText and tell (lib/ui/ask.ts). Mounted once, inside the member shell,
 *  so it wears the same kit as everything it asks about. Two asks at once wait their turn. */
export function AskHost() {
  const [queue, setQueue] = useState<Pending[]>([])
  const next = useRef(0)
  const open = useRef(new Set<Pending>())

  useEffect(() => {
    const waiting = open.current
    const unregister = registerAskHost(
      (request) =>
        new Promise<AskAnswer>((resolve) => {
          const pending: Pending = {
            id: ++next.current,
            request,
            answer: (value) => {
              if (!waiting.delete(pending)) return
              setQueue((q) => q.filter((p) => p !== pending))
              resolve(value)
            },
          }
          waiting.add(pending)
          // A tick later on purpose. An ask raised inside startTransition(async …) would otherwise be part of
          // that transition, which cannot finish until it is answered, so the dialog would never paint.
          setTimeout(() => setQueue((q) => (waiting.has(pending) ? [...q, pending] : q)), 0)
        }),
    )
    return () => {
      unregister()
      // Leaving the page is a no, never a yes, and never a promise that hangs.
      for (const pending of [...waiting]) pending.answer(null)
    }
  }, [])

  const current = queue[0]
  return current ? <AskPanel key={current.id} request={current.request} answer={current.answer} /> : null
}

function AskPanel({ request, answer }: { request: AskRequest; answer: (value: AskAnswer) => void }) {
  const titleId = useId()
  const bodyId = useId()
  const [text, setText] = useState(request.kind === 'text' ? request.initial : '')
  const back = useCallback(() => answer(null), [answer])

  // Escape answers THIS question and stops there: a hand-built drawer underneath listens on the document too,
  // and would otherwise close along with it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      back()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [back])

  const danger = request.kind === 'confirm' && request.danger
  return (
    <Dialog open onClose={back} ariaLabelledBy={titleId} align="center" topmost className="max-w-md">
      <form
        aria-describedby={request.body ? bodyId : undefined}
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          answer(request.kind === 'text' ? text : true)
        }}
        className="w-full rounded-card border border-border bg-surface p-6 lift-3"
      >
        <h2 id={titleId} className="text-body-lg font-bold text-text [overflow-wrap:anywhere]">{request.title}</h2>
        {request.body && (
          <p id={bodyId} className="mt-2 whitespace-pre-line text-body-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{request.body}</p>
        )}
        {request.kind === 'text' && (
          <Input autoFocus aria-labelledby={titleId} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="mt-4" />
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {request.kind !== 'notice' && (
            <Button type="button" variant="secondary" size="sm" autoFocus={danger} onClick={back}>{request.no}</Button>
          )}
          <Button type="submit" variant={danger ? 'danger' : 'primary'} size="sm" autoFocus={!danger && request.kind !== 'text'}>{request.yes}</Button>
        </div>
      </form>
    </Dialog>
  )
}
