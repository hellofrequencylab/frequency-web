'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, RotateCcw, X, Trash2, Loader2 } from 'lucide-react'
import { isError } from '@/lib/action-result'
import { setListingStatusAction, deleteListingAction } from '@/app/(main)/(marketplace)/classifieds/actions'
import { setHousingStatusAction, deleteHousingListingAction } from '@/app/(main)/marketplace/actions'
import type { ListingStatus } from '@/lib/marketplace'
import { capsLabel } from '@/components/ui/caps-label'
import { Button } from '@/components/ui/button'

const BTN = 'inline-flex items-center gap-1.5 rounded-control border border-border px-3 py-1.5 text-body-sm font-medium text-text transition-colors hover:bg-surface-elevated disabled:opacity-50'

export function ListingOwnerControls({
  id,
  status,
  board = 'classifieds',
}: {
  id: string
  status: ListingStatus
  board?: 'classifieds' | 'housing'
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const setStatus = (s: ListingStatus) =>
    start(async () => {
      setError(null)
      const res = await (board === 'housing' ? setHousingStatusAction : setListingStatusAction)(id, s)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })

  const remove = () =>
    start(async () => {
      setError(null)
      const res = await (board === 'housing' ? deleteHousingListingAction : deleteListingAction)(id)
      if (isError(res)) setError(res.error)
      else router.push(`/${board}`)
    })

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <p className={capsLabel('mb-2 text-2xs font-semibold text-muted')}>Manage your listing</p>
      <div className="flex flex-wrap items-center gap-2">
        {status === 'active' ? (
          <>
            <button type="button" disabled={pending} onClick={() => setStatus('claimed')} className={BTN}><Check className="h-4 w-4" /> {board === 'housing' ? 'Mark filled' : 'Mark claimed'}</button>
            <button type="button" disabled={pending} onClick={() => setStatus('closed')} className={BTN}><X className="h-4 w-4" /> Close</button>
          </>
        ) : (
          <button type="button" disabled={pending} onClick={() => setStatus('active')} className={BTN}><RotateCcw className="h-4 w-4" /> Reopen</button>
        )}
        {confirmDelete ? (
          <Button type="button" disabled={pending} onClick={remove} variant="danger" size="sm">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Confirm delete
          </Button>
        ) : (
          <button type="button" disabled={pending} onClick={() => setConfirmDelete(true)} className={`${BTN} hover:text-danger`}><Trash2 className="h-4 w-4" /> Delete</button>
        )}
      </div>
      {error && <p className="mt-2 text-meta text-danger">{error}</p>}
    </div>
  )
}
