import { useCallback, useEffect, useRef, useState } from 'react'
import { saveSetup } from './setup-actions'
import type { SpaceSetup } from './space-setup'

// Write the wizard answers rather than just the text inputs visible on the current
// screen. Keep saves ordered, flush on departure, and drain before creating a Space.
export function useSetupDraft(profileId: string, state: SpaceSetup, step: number) {
  const raw = JSON.stringify(state)
  const [initial] = useState(raw)
  const previousStep = useRef(step)
  const lastQueued = useRef(raw)
  const writes = useRef(Promise.resolve())
  const frozen = useRef(false)
  const [saved, setSaved] = useState(raw)
  const [failed, setFailed] = useState<string | null>(null)

  const flush = useCallback(() => {
    if (frozen.current || lastQueued.current === raw) return
    lastQueued.current = raw
    writes.current = writes.current.then(async () => {
      const ok = await saveSetup(profileId, raw, step).catch(() => false)
      if (ok) {
        setSaved(raw)
        setFailed(null)
      } else {
        if (lastQueued.current === raw) lastQueued.current = ''
        setFailed(raw)
      }
    })
  }, [profileId, raw, step])

  useEffect(() => {
    const ms = previousStep.current === step ? 500 : 0
    previousStep.current = step
    const timer = window.setTimeout(flush, ms)
    const hide = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [flush, step])

  const latest = useRef(flush)
  useEffect(() => { latest.current = flush }, [flush])
  useEffect(() => () => latest.current(), [])

  const label = failed === raw ? 'Setup could not be saved.' : saved !== raw ? 'Saving setup…'
    : saved === initial ? 'Your choices save to your drafts for seven days.' : 'Setup saved to your drafts.'
  return {
    label, retry: failed === raw ? flush : null,
    async pause() {
      flush()
      frozen.current = true
      await writes.current
    },
    unfreeze() { frozen.current = false },
  }
}
