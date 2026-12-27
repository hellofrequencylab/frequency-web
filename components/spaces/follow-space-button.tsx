'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Plus } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { followSpace, unfollowSpace } from '@/lib/spaces/follows-actions'
import { isError } from '@/lib/action-result'

// The FOLLOW affordance in the entity-profile context band (ENTITY-SPACES-BUILD §A.4). A secondary
// action a signed-in viewer taps to follow a Space. It now PERSISTS: the `space_follows` ledger
// (lib/spaces/follows.ts) backs the toggle via the followSpace / unfollowSpace server actions, so
// the relationship survives a reload and feeds the "Following" filter on the /spaces directory.
//
// The caller (the Space profile layout) resolves `initialFollowing` server-side and passes it in, so
// the button paints in the right state with no mount flicker. The click is OPTIMISTIC: the label
// flips immediately inside a useTransition, then the server action confirms. FAIL-SAFE: if the action
// errors (or returns one), the optimistic flip is rolled back so the UI never lies about the state.
//
// COPY (CONTENT-VOICE §10): "Follow" / "Following" are plain; no hype, no narrated feelings.
export function FollowSpaceButton({
  spaceId,
  spaceName,
  initialFollowing = false,
  refreshAfter = false,
  className,
  note = null,
}: {
  spaceId: string
  spaceName: string
  initialFollowing?: boolean
  /** Re-render the page once the follow lands, for a surface whose content depends on it (the
   *  Community wall's post note, LIVE-3948: a wall open to followers shows the box after a follow). */
  refreshAfter?: boolean
  /** Override the default `secondary md` button tokens — e.g. the on-cover styling the Hero overlay
   *  passes so Follow stays legible on a photo. Falls back to the standard secondary token string. */
  className?: string
  /** EMAIL-136: the follow note (lib/spaces/follow-note.ts). When set, a first tap on Follow shows it with
   *  a confirm, so the person reads it before the follow lets the Space email them. Unset: one tap, as before. */
  note?: string | null
}) {
  const [following, setFollowing] = useState(initialFollowing)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  const [asking, setAsking] = useState(false)
  const noteId = useId()
  const confirmRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (asking) confirmRef.current?.focus()
  }, [asking])

  function toggle() {
    // EMAIL-136: a follow that lets the Space email the person is confirmed after they read the note.
    if (!following && note && !asking) {
      setAsking(true)
      return
    }
    setAsking(false)
    const next = !following
    // Optimistic: flip the label now; roll back if the server action reports a failure.
    setFollowing(next)
    startTransition(async () => {
      const result = next ? await followSpace(spaceId) : await unfollowSpace(spaceId)
      if (isError(result)) setFollowing(!next)
      else if (refreshAfter) router.refresh()
    })
  }

  const button = (
    <button
      type="button"
      onClick={toggle}
      disabled={isPending}
      aria-pressed={following}
      aria-label={following ? `Following ${spaceName}` : `Follow ${spaceName}`}
      className={className ?? buttonClasses('secondary', 'md')}
    >
      {following ? (
        <>
          <Check className="h-3.5 w-3.5" aria-hidden />
          Following
        </>
      ) : (
        <>
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Follow
        </>
      )}
    </button>
  )
  if (!note) return button
  return (
    <span className="relative inline-flex">
      {button}
      {asking && (
        <span
          role="dialog"
          aria-labelledby={noteId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAsking(false)
          }}
          className="absolute right-0 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-border bg-surface p-4 text-left shadow-pop"
        >
          <span id={noteId} className="block text-body-sm text-text">
            {note}
          </span>
          <span className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setAsking(false)} className={buttonClasses('ghost', 'md')}>
              Not now
            </button>
            <button ref={confirmRef} type="button" onClick={toggle} className={buttonClasses('primary', 'md')}>
              Follow
            </button>
          </span>
        </span>
      )}
    </span>
  )
}
