'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Heart } from 'lucide-react'
import {
  isListingSavedAction,
  saveListingAction,
  unsaveListingAction,
} from '@/app/(main)/(marketplace)/housing/[id]/edit/actions'
import { isClassifiedSavedAction, setClassifiedSavedAction } from '@/app/(main)/(marketplace)/classifieds/actions'
import { useViewer } from '@/components/layout/viewer-chrome'
import { FqIcon } from '@/components/frequency/icon'

// The heart toggle for a home (listing_saves) or a Classifieds listing (market_listing_saves). Optimistic: the
// heart flips instantly and quietly reverts if the server action fails. Signed-out
// visitors get the same heart as a link into /sign-in, so the affordance is always
// there. Mounted on both boards' cards and both detail pages.

const BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-pill border border-border bg-surface/90 text-muted lift-1 backdrop-blur transition-colors hover:text-text'

export function SaveListingButton({
  listingId,
  initialSaved,
  signedIn,
  signInNext = '/housing',
  market = false,
  board = 'housing',
  check = false,
}: {
  listingId: string
  /** Whether the viewer has already saved this listing (from the batched server read). */
  initialSaved: boolean
  signedIn: boolean
  /** Where /sign-in returns a signed-out visitor after they sign in. */
  signInNext?: string
  /** The Marketplace card's 44px round save (design_handoff_marketplace_redesign §3.1): a plus, then a check on the accent. */
  market?: boolean
  board?: 'housing' | 'classifieds'
  /** The page is cached for everyone, so ask whether THIS viewer saved it once we know who they are. */
  check?: boolean
}) {
  const [saved, setSaved] = useState(initialSaved)
  const [, start] = useTransition()
  const viewer = useViewer()
  const isSignedIn = viewer.signedIn || signedIn
  const noun = board === 'housing' ? 'this home' : 'this listing'

  useEffect(() => {
    if (!check || !isSignedIn) return
    let live = true
    ;(board === 'housing' ? isListingSavedAction : isClassifiedSavedAction)(listingId)
      .then((yes) => {
        if (live) setSaved(yes)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [check, isSignedIn, board, listingId])

  if (!isSignedIn) {
    return (
      <Link
        href={`/sign-in?next=${encodeURIComponent(signInNext)}`}
        aria-label={`Sign in to save ${noun}`}
        title={`Sign in to save ${noun}`}
        className={market ? 'mk-save' : BUTTON}
      >
        {market ? <FqIcon name="plus" /> : <Heart className="h-4 w-4" aria-hidden />}
      </Link>
    )
  }

  const toggle = () => {
    const next = !saved
    setSaved(next) // optimistic flip; revert below if the write fails
    start(async () => {
      try {
        if (board === 'classifieds') await setClassifiedSavedAction(listingId, next)
        else await (next ? saveListingAction(listingId) : unsaveListingAction(listingId))
      } catch {
        setSaved(!next)
      }
    })
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from saved' : `Save ${noun}`}
      title={saved ? 'Remove from saved' : `Save ${noun}`}
      className={market ? (saved ? 'mk-save on' : 'mk-save') : BUTTON}
    >
      {market ? (
        <FqIcon name={saved ? 'check' : 'plus'} />
      ) : (
        <Heart className={saved ? 'h-4 w-4 fill-primary text-primary' : 'h-4 w-4'} aria-hidden />
      )}
    </button>
  )
}
