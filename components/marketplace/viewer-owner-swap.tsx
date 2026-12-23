'use client'

import Link from 'next/link'
import { useViewer } from '@/components/layout/viewer-chrome'
import { FqIcon } from '@/components/frequency/icon'

/**
 * The buy or message control on a listing page, swapped for the seller's own controls when the
 * person looking is the seller (LIVE-4698). Listing pages are cached for everyone, so the server
 * always draws the visitor's version and this decides once the viewer is known. The edit page
 * checks ownership itself; this only decides which button to show.
 */
export function ViewerOwnerSwap({
  sellerHandle,
  editHref,
  allHref,
  children,
}: {
  sellerHandle: string | null | undefined
  editHref: string
  /** Where this seller's own listings of this kind are kept. */
  allHref: string
  children: React.ReactNode
}) {
  const { profile } = useViewer()
  if (!sellerHandle || profile?.handle !== sellerHandle) return <>{children}</>
  return (
    <div className="mk-owner">
      <p className="w-full text-body-sm text-muted">This is your listing.</p>
      <Link className="btn sm" href={editHref}>
        <FqIcon name="edit" />
        Edit listing
      </Link>
      <Link className="btn sm quiet" href={allHref}>
        All your listings
      </Link>
    </div>
  )
}
