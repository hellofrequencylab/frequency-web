'use client'

import { useMemo, useRef, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { WritingQuestions } from '@/components/studio/writing-questions'

type Reply = { questions: string[] } | { error: string }

/** Only the caller can select reviewed questions. This panel has no edit or save callback.
 * Bind replies to an uninterrupted version of the selection, even across edits followed by undo. */
export function SectionCoach({ identity, ask, label, hint, buttonClass }: {
  identity: string
  ask: () => Promise<Reply>
  label: string
  hint: string
  buttonClass: string
}) {
  const context = useMemo(() => ({ identity }), [identity])
  const serial = useRef(0)
  const [review, setReview] = useState<{ context: typeof context; reply: Reply | null } | null>(null)
  const current = review?.context === context ? review : null
  const pending = current?.reply === null
  const reply = current?.reply
  async function request() {
    if (pending) return
    const turn = ++serial.current
    setReview({ context, reply: null })
    try {
      const result = await ask()
      if (turn === serial.current) setReview({ context, reply: result })
    } catch {
      if (turn === serial.current) setReview({ context, reply: { error: 'Could not load writing prompts. Try again.' } })
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void request()} disabled={pending} className={buttonClass}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
        {pending ? 'Thinking...' : label}
      </button>
      <p className="mt-0.5 text-2xs text-muted">{hint}</p>
      <div role="status">
        {reply && ('error' in reply
          ? <p className="mt-0.5 text-2xs text-danger">{reply.error}</p>
          : <WritingQuestions questions={reply.questions} />)}
      </div>
      {reply && <button type="button" className={buttonClass} onClick={() => setReview(null)}>Dismiss</button>}
    </div>
  )
}
