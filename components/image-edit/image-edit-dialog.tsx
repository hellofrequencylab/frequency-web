'use client'

// The one image editor in its own popup (LIVE-4870). Any field that already shows a picture can offer
// "Edit" with this: it opens the editor on the current picture and hands the baked File back to the
// field, which uploads it through its own path (so a bucket-path field and a Loom field both work).
//
// The editor code loads only when the popup opens (React.lazy, not next/dynamic: node probes load these
// modules outside Next), so a field that never edits never pays for it.

import { lazy, Suspense, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { ImageEditResult } from './image-editor'

const ImageEditor = lazy(() => import('./image-editor'))

export function ImageEditDialog({
  open,
  src,
  mime,
  aspect,
  fileName,
  footnote = 'Saves a new copy. The original stays in your Loom.',
  onClose,
  onEdited,
}: {
  open: boolean
  src: string | null
  mime?: string | null
  aspect?: number
  fileName?: string
  footnote?: string
  onClose: () => void
  /** Upload / store the edited file. Return an error string to keep the popup open and show it. */
  onEdited: (result: ImageEditResult) => Promise<string | null | void> | string | null | void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    if (busy) return
    setError(null)
    onClose()
  }
  if (!open || !src) return null
  return (
    <Dialog open={open} onClose={close} ariaLabel="Edit photo" topmost className="max-w-2xl">
      <div className="rounded-card border border-border bg-surface p-4 shadow-xl">
        <Suspense fallback={<div className="h-56 w-full animate-pulse rounded-card bg-surface-elevated" />}>
          <ImageEditor
            key={`${src}|${aspect ?? ''}`}
            src={src}
            mime={mime}
            aspect={aspect}
            fileName={fileName}
            footnote={footnote}
            busy={busy}
            error={error}
            onCancel={close}
            onApply={async (result) => {
              setError(null)
              setBusy(true)
              try {
                const problem = await onEdited(result)
                if (problem) {
                  setError(problem)
                  return
                }
                onClose()
              } catch {
                setError('That edit did not save. Try again in a moment.')
              } finally {
                setBusy(false)
              }
            }}
          />
        </Suspense>
      </div>
    </Dialog>
  )
}

/** The small "Edit" button a field shows beside its picture, with the popup wired in. */
export function ImageEditButton({
  src,
  mime,
  aspect,
  fileName,
  disabled,
  className,
  label = 'Edit',
  onEdited,
}: {
  src: string | null
  mime?: string | null
  aspect?: number
  fileName?: string
  disabled?: boolean
  className?: string
  label?: string
  onEdited: (result: ImageEditResult) => Promise<string | null | void> | string | null | void
}) {
  const [open, setOpen] = useState(false)
  if (!src) return null
  return (
    <>
      <button
        type="button"
        data-image-edit-button
        disabled={disabled}
        title="Edit and crop"
        aria-label={label ? undefined : 'Edit and crop photo'}
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1 rounded-control border border-border bg-surface px-2 py-1 text-meta font-semibold text-muted transition-colors hover:border-primary hover:text-text disabled:opacity-50',
          className,
        )}
      >
        <Pencil className="h-3 w-3" aria-hidden />
        {label}
      </button>
      <ImageEditDialog
        open={open}
        src={src}
        mime={mime}
        aspect={aspect}
        fileName={fileName}
        onClose={() => setOpen(false)}
        onEdited={onEdited}
      />
    </>
  )
}
