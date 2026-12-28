'use client'

import { useState, useTransition } from 'react'
import { AlertCircle, Check, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { PARAGRAPH_TONES, TONE_LABEL, type ParagraphTone } from '@/lib/ai/email-paragraph-core'
import type { ActionResult } from '@/lib/action-result'

// THE VERA TAB (EMAIL-187, screens D3 / C06). Vera suggests and the person decides: the owner asks for anything,
// Vera's paragraph shows in a dashed card that means "not in your email yet", and only Use this puts it in the
// email. Shorter, Warmer, Clearer and Try again ask again. A failure leaves the owner's words unchanged.

export type VeraSuggest = (input: { ask: string; subject: string; current: string; previous?: string | null; tone?: ParagraphTone | null }) => Promise<ActionResult<{ text: string }>>

type State = { kind: 'idle' } | { kind: 'thinking' } | { kind: 'ready'; text: string } | { kind: 'failed'; message: string } | { kind: 'used' }

export function VeraPanel({
  suggest,
  subject,
  current,
  onUse,
}: {
  suggest: VeraSuggest
  subject: string
  current: string
  /** Put the paragraph in the email. False when there was nowhere to put it. */
  onUse: (text: string) => boolean
}) {
  const [ask, setAsk] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [, start] = useTransition()

  const run = (tone?: ParagraphTone) => {
    const previous = state.kind === 'ready' ? state.text : null
    setState({ kind: 'thinking' })
    start(async () => {
      const res = await suggest({ ask, subject, current, previous: tone ? previous : null, tone: tone ?? null }).catch(() => null)
      if (!res || 'error' in res) setState({ kind: 'failed', message: res?.error ?? 'Vera could not write that just now. Your words are unchanged.' })
      else setState({ kind: 'ready', text: res.data.text })
    })
  }

  const use = (text: string) => {
    if (onUse(text)) setState({ kind: 'used' })
    else setState({ kind: 'failed', message: 'There is no room for another text block. Pick a text block first, then tap Use this.' })
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (ask.trim().length >= 3) run()
        }}
      >
        <label className="block space-y-1">
          <span className="text-body-sm font-semibold text-text">Ask Vera</span>
          <Input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Ask for anything" maxLength={300} />
        </label>
        <Button type="submit" variant="primary" size="sm" disabled={ask.trim().length < 3 || state.kind === 'thinking'}>
          <Sparkles aria-hidden="true" className="size-4" />
          Write it
        </Button>
      </form>

      {state.kind === 'thinking' && (
        <div role="status" className="space-y-3 rounded-card border border-dashed border-border-strong p-4">
          <p className="text-body-sm font-semibold text-text">Vera is writing</p>
          <span aria-hidden="true" className="block h-3 w-full animate-pulse rounded-pill bg-surface-elevated" />
          <span aria-hidden="true" className="block h-3 w-3/5 animate-pulse rounded-pill bg-surface-elevated" />
        </div>
      )}

      {state.kind === 'ready' && (
        <div role="status" className="space-y-3 rounded-card border border-dashed border-border-strong p-4">
          <p className="text-meta font-semibold text-muted">Vera suggests</p>
          <p className="text-body text-text">{state.text}</p>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="primary" size="sm" onClick={() => use(state.text)}>
              <Check aria-hidden="true" className="size-4" />
              Use this
            </Button>
            {PARAGRAPH_TONES.map((t) => (
              <Button key={t} type="button" variant="ghost" size="sm" onClick={() => run(t)}>{TONE_LABEL[t]}</Button>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={() => run()}>Try again</Button>
          </div>
        </div>
      )}

      {state.kind === 'failed' && (
        <div role="alert" className="flex items-start gap-2 rounded-card border border-border p-4 text-body-sm text-text">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
          <span className="flex-1">{state.message}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => run()}>Try again</Button>
        </div>
      )}

      {state.kind === 'used' && (
        <p role="status" className="flex items-center gap-2 text-body-sm text-text">
          <Check aria-hidden="true" className="size-4 text-success" />
          Added to your email. Undo takes it out.
        </p>
      )}

      <p className="text-meta text-muted">Vera suggests and you decide. Nothing is added or sent until you tap.</p>
    </div>
  )
}
