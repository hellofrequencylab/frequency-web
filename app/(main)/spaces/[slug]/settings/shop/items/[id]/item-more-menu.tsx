'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink, MoreHorizontal } from 'lucide-react'
import { tellConnectionLost } from '@/components/studio/spark/lost-connection'
import { buttonClasses } from '@/components/ui/button'
import { deleteSpaceProductAction, duplicateSpaceProductAction } from '../../shop-actions'

// The editor page's secondary actions (LIVE-3293): View the live listing, then a More menu holding the
// rare ones, Duplicate and Delete, the way Shopify keeps them off the main row. Delete asks once more
// before it runs. No em or en dashes.
export function ItemMoreMenu({ slug, id, viewHref }: { slug: string; id: string; viewHref: string | null }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const base = `/spaces/${slug}/settings/shop`

  return (
    <div className="flex flex-wrap items-center gap-2">
      {viewHref ? (
        <Link href={viewHref} target="_blank" className={buttonClasses('secondary', 'md')}>
          <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden />
          View listing
        </Link>
      ) : null}
      {confirming ? (
        <span className="inline-flex items-center gap-2">
          <span className="text-body-sm text-danger">Delete for good?</span>
          <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={buttonClasses('ghost', 'md')}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                const res = await deleteSpaceProductAction(slug, id).catch(tellConnectionLost(setError))
                if (!res) return
                if ('error' in res) setError(res.error)
                else router.push(base)
              })
            }
            className={buttonClasses('danger', 'md')}
          >
            Delete
          </button>
        </span>
      ) : (
        <details data-popover className="group relative">
          <summary className={`${buttonClasses('secondary', 'md')} list-none cursor-pointer`} aria-label="More actions">
            <MoreHorizontal className="h-4 w-4" aria-hidden />
            <span className="ml-1.5">More</span>
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-card border border-border bg-surface p-1 lift-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null)
                  const copy = await duplicateSpaceProductAction(slug, id).catch(tellConnectionLost(setError))
                  if (copy) router.push(`${base}/items/${copy}`)
                  else if (copy === null) setError('That item could not be copied. Reload the page and try again.')
                })
              }
              className="block w-full rounded-control-nested px-3 py-2 text-left text-body-sm text-text hover:bg-surface-elevated"
            >
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="block w-full rounded-control-nested px-3 py-2 text-left text-body-sm text-danger hover:bg-danger-bg"
            >
              Delete
            </button>
          </div>
        </details>
      )}
      {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
    </div>
  )
}
