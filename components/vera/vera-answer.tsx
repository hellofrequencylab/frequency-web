'use client'

import { useState } from 'react'
import { FEEDBACK, type Feedback } from '@/lib/ai/vera/outcomes'
import type { VeraTopic } from '@/lib/ai/vera/recovery'
import { rateVeraReply } from '@/app/onboarding/vera-actions'

// Keep the composer aligned with VERA_TURN_BODY without importing server validation.
export const VERA_MESSAGE_LIMIT = 4000

export function VeraLengthHint({ length }: { length: number }) {
  const over = length - VERA_MESSAGE_LIMIT
  return over > 0 ? (
    <p role="status" className="text-meta text-muted">
      Shorten your message by {over} {over === 1 ? 'character' : 'characters'} to send it.
    </p>
  ) : null
}

// Only ordinary internal destinations. Keep external URLs and untrusted markup
// as text, and never turn member messages or a partial stream into actions.
const internal = /^\/(?:help|events|practices|circles|discover|spaces|people|support|settings|feed|journeys|messages)(?:\/[a-zA-Z0-9_-]+)*\/?(?:#[\w-]+)?$/
const link = /\[([^\]\n]{1,120})\]\((\/[^)\s]+)\)|(?<![\w/:.])(\/[\w-]+(?:\/[\w-]+)*(?:#[\w-]+)?)(?=[.,!?;:]?(?:\s|$))/g

export function VeraAnswer({ text }: { text: string }) {
  const pieces: React.ReactNode[] = []
  let start = 0
  for (const match of text.matchAll(link)) {
    const href = match[2] || match[3]
    if (!internal.test(href)) continue
    pieces.push(text.slice(start, match.index))
    pieces.push(<a key={match.index} className="underline underline-offset-2" href={href}>{match[1] || href}</a>)
    start = match.index + match[0].length
  }
  return <span className="whitespace-pre-wrap break-words">{pieces}{text.slice(start)}</span>
}

export function VeraFeedback({ topic }: { topic: VeraTopic }) {
  const [status, setStatus] = useState<'idle' | 'reasons' | 'saving' | 'saved' | 'failed'>('idle')
  async function submit(reason: Feedback) {
    setStatus('saving')
    try { setStatus(await rateVeraReply(reason, topic) ? 'saved' : 'failed') }
    catch { setStatus('failed') }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta" role="group" aria-label="Rate this answer">
      {status === 'idle' && <>
        <button className="min-h-8 underline" type="button" onClick={() => submit('helpful')}>Helpful</button>
        <button className="min-h-8 underline" type="button" onClick={() => setStatus('reasons')}>Missed the mark</button>
      </>}
      {status === 'reasons' && <>
        {(Object.keys(FEEDBACK) as Feedback[]).filter(key => key !== 'helpful').map(key =>
          <button key={key} type="button" className="min-h-8 underline" onClick={() => submit(key)}>{FEEDBACK[key]}</button>
        )}
        <button type="button" className="min-h-8 underline" onClick={() => setStatus('idle')}>Cancel</button>
      </>}
      <span role="status">{status === 'saving' ? 'Saving feedback…' : status === 'saved' ? 'Thanks for the feedback.' : status === 'failed' ? 'Feedback wasn’t saved. Check your analytics setting or try later.' : null}</span>
      {status === 'failed' && <button type="button" className="underline" onClick={() => setStatus('idle')}>Try again</button>}
    </div>
  )
}
