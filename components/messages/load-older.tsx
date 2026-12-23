'use client'

import { useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { Button } from '@/components/ui/button'
import { isError, type ActionResult } from '@/lib/action-result'
import { oldestOf, prependOlder, THREAD_PAGE, type OlderCursor } from '@/lib/messages/older'

type State = 'more' | 'loading' | 'failed' | 'start' | 'none'

/** Older messages for a thread (the Messages page, the dock and rooms all run this). The reader keeps
 *  their place: the line they were reading stays where it was while the older ones land above it. */
export function useOlderMessages<M extends OlderCursor>({ messages, setMessages, listRef, unpin, load }: {
  messages: M[]
  setMessages: Dispatch<SetStateAction<M[]>>
  listRef: RefObject<HTMLElement | null>
  unpin: () => void
  load: (before: OlderCursor) => Promise<ActionResult<{ messages: M[]; hasMore: boolean }>>
}): { state: State; error: string; loadOlder: () => void } {
  const [state, setState] = useState<State>(() => messages.length >= THREAD_PAGE ? 'more' : 'none')
  const [error, setError] = useState('')
  const place = useRef<{ height: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = listRef.current, was = place.current
    place.current = null
    if (el && was) el.scrollTop = was.top + (el.scrollHeight - was.height)
  }, [messages, listRef])

  async function loadOlder() {
    const before = oldestOf(messages)
    if (!before || state === 'loading') return
    setState('loading')
    const result = await load(before).catch(() => ({ error: 'Older messages could not be loaded. Try again.' }))
    if (isError(result)) { setError(result.error); setState('failed'); return }
    const el = listRef.current
    if (el && result.data.messages.length) {
      unpin()
      place.current = { height: el.scrollHeight, top: el.scrollTop }
    }
    setMessages(prev => prependOlder(result.data.messages, prev))
    setState(result.data.hasMore ? 'more' : 'start')
  }
  return { state, error, loadOlder: () => { void loadOlder() } }
}

export function LoadOlder({ state, error, loadOlder }: ReturnType<typeof useOlderMessages>) {
  if (state === 'none') return null
  return (
    <div className="flex flex-col items-center gap-2 pb-2 text-center">
      {state === 'start' ? <p role="status" className="text-meta text-muted">This is where the conversation starts.</p> : (
        <Button type="button" size="sm" variant="secondary" disabled={state === 'loading'} onClick={loadOlder}>
          {state === 'loading' ? 'Loading' : 'Load older messages'}
        </Button>
      )}
      {state === 'failed' && <p role="alert" className="text-meta text-danger">{error}</p>}
    </div>
  )
}
