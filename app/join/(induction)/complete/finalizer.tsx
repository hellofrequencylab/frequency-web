'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { finalizePendingInduction, uploadPendingAvatar } from '../actions'

// Deferred induction, final step (now authed). Uploads the avatar the signed-out
// flow parked in localStorage (server-side, so it can't fail as an unauthenticated
// `anon` storage write), then writes the profile from the stashed answers and drops
// the new Founder into the feed with Vera's lightbox. Best-effort on the avatar: if
// it's missing or won't upload, we finish without it (they add one later from their
// profile). Runs once on arrival, and again only when the member presses Try again.
//
// A FAILURE IS NOT A DEAD END (LIVE-4647). The page used to say "Taking you back" and stay put when the
// connection dropped, and sent people to the start of the join when the save failed, with their photo
// already thrown away. The answers are still saved either way, so it offers the save again. Only answers
// that are truly gone go back to the start.
const PENDING_AVATAR_KEY = 'fq_pending_avatar'

export function CompleteFinalizer() {
  const router = useRouter()
  const [mode, setMode] = useState<'working' | 'error' | 'startOver'>('working')
  const [error, setError] = useState('')
  const ran = useRef(false)

  const photo = useRef<string | null>(null)

  const finish = useCallback(() => {
    setMode('working')
    ;(async () => {

      // Upload the parked avatar, if any (best-effort). Only present when they
      // actually picked one, so a merge never disturbs an existing photo. The
      // upload runs server-side so it can't fail as an unauthenticated write.
      try {
        const dataUrl = localStorage.getItem(PENDING_AVATAR_KEY)
        if (dataUrl && !photo.current) photo.current = await uploadPendingAvatar(dataUrl)
      } catch {
        // Ignore — finish without the photo.
      }

      // A NICHE funnel carries its post-completion destination here as `?to=` (set on the
      // deferred sign-in `next`). Read it client-side; the server action re-validates it as a
      // safe in-app path before returning the landing target, so this raw value is never
      // trusted for the redirect on its own.
      const to = new URLSearchParams(window.location.search).get('to') ?? undefined
      const res = await finalizePendingInduction(photo.current, to)
      if (res.ok) {
        try {
          localStorage.removeItem(PENDING_AVATAR_KEY)
        } catch {
          // Storage is blocked; there was nothing parked in it.
        }
        // Where to land: the funnel destination the action validated (target), else the
        // default — a returning member (merged) → the bare feed; a brand-new Founder →
        // the feed with Vera's welcome.
        router.replace(res.target ?? (res.merged ? '/feed' : '/feed?welcome=vera'))
      } else {
        setError(res.error ?? 'Something went wrong.')
        setMode(res.startOver ? 'startOver' : 'error')
        // No stash (e.g. expired / direct nav) — send them back to start the run.
        if (res.startOver) setTimeout(() => router.replace('/join'), 1600)
      }
    })().catch(() => {
      // The server action threw (network, deploy skew): show the same message instead of a silent spinner.
      setError('We lost the connection. Your answers are saved.')
      setMode('error')
    })
  }, [router])

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    finish()
  }, [finish])

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-canvas px-6">
      <div className="relative z-10 max-w-sm text-center">
        <span className="brandmark mx-auto block h-10" aria-hidden />
        {mode === 'startOver' ? (
          <p role="status" className="mt-6 text-body-sm text-muted">{error} Taking you back to the start…</p>
        ) : mode === 'error' ? (
          <div role="alert">
            <p className="mt-6 text-body-sm text-muted">{error}</p>
            <Button type="button" onClick={finish} className="mt-4">Try again</Button>
          </div>
        ) : (
          <>
            <div className="mx-auto mt-8 h-8 w-8 animate-spin rounded-pill border-2 border-primary/30 border-t-primary" />
            <p className="mt-5 text-body-lg font-semibold text-text">Stepping you in…</p>
            <p className="mt-1 text-body-sm text-muted">Saving your spot, Founder.</p>
          </>
        )}
      </div>
    </main>
  )
}
