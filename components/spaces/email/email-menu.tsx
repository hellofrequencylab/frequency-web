'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MoreHorizontal } from 'lucide-react'
import { IconButton } from '@/components/ui/icon-button'
import { askConfirm } from '@/lib/ui/ask'
import { isError, type ActionResult } from '@/lib/action-result'
import { EMAIL_ROW_ACTION_LABEL, emailRowActions, type EmailListRow } from '@/lib/spaces/email-list-core'
import {
  cancelScheduledSpaceCampaign,
  deleteSpaceDraftCampaign,
  duplicateSpaceCampaign,
} from '@/lib/spaces/campaigns-actions'

// THE EMAILS ROW MENU (EMAIL-157, screens D2g / P2g). An always-visible ··· on each campaign row: See results,
// Duplicate, Move to drafts, Delete. Every choice runs a guarded server action (editor gate, Space pin, status
// in the write), so the menu adds no new way to send. Delete and Move to drafts ask once. Outside click and Esc
// close it, like the other row menus.
export function EmailRowMenu({ spaceId, slug, row }: { spaceId: string; slug: string; row: EmailListRow }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const ref = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const actions = emailRowActions(row)

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const id = row.campaignId
  if (!id || actions.length === 0) return null
  const base = `/spaces/${slug}/settings/email`

  function run<T>(fn: () => Promise<ActionResult<T>>, after?: (data: T) => void) {
    setOpen(false)
    setError(null)
    start(async () => {
      const res = await fn()
      if (isError(res)) {
        setError(res.error)
        return
      }
      if (after) after(res.data)
      else router.refresh()
    })
  }

  function onDuplicate() {
    run(
      () => duplicateSpaceCampaign(spaceId, slug, id!),
      ({ id: copy }) => router.push(`${base}?edit=${encodeURIComponent(copy)}`),
    )
  }

  async function onDrafts() {
    setOpen(false)
    const yes = await askConfirm(`Move "${row.subject}" back to drafts? It will not send until you send or schedule it again.`, {
      yes: 'Move to drafts',
      no: 'Keep it scheduled',
    })
    if (yes) run(() => cancelScheduledSpaceCampaign(spaceId, slug, id!))
  }

  async function onDelete() {
    setOpen(false)
    const yes = await askConfirm(`Delete the draft "${row.subject}"? This cannot be undone.`, {
      yes: 'Delete draft',
      no: 'Keep it',
      danger: true,
    })
    if (yes) run(() => deleteSpaceDraftCampaign(spaceId, slug, id!))
  }

  const item =
    'flex min-h-11 w-full items-center px-3 text-left text-body-sm text-text transition-colors hover:bg-surface-elevated motion-reduce:transition-none'

  return (
    <div ref={ref} className="relative shrink-0">
      <IconButton
        variant="bordered"
        label={`More for ${row.subject}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={pending}
        className="bg-surface"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </IconButton>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-60 overflow-hidden rounded-lg border border-border bg-surface py-1 lift-3">
          {actions.map((a) =>
            a === 'results' ? (
              <Link key={a} href={`${base}?view=results`} role="menuitem" className={item}>
                {EMAIL_ROW_ACTION_LABEL[a]}
              </Link>
            ) : (
              <button
                key={a}
                type="button"
                role="menuitem"
                className={a === 'delete' ? `${item} text-danger` : item}
                onClick={a === 'duplicate' ? onDuplicate : a === 'drafts' ? onDrafts : onDelete}
              >
                {EMAIL_ROW_ACTION_LABEL[a]}
              </button>
            ),
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="absolute right-0 top-full z-30 mt-1 w-60 rounded-lg border border-danger bg-danger-bg px-3 py-2 text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
