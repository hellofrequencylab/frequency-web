'use client'

// Edit before upload (LIVE-4871). For a control that takes a photo straight from the device (a post photo,
// a profile photo at sign-up, an event recap) instead of through the Loom: the chosen photo opens in the
// ONE image editor first, and the control's own upload runs on whatever comes back. Nothing about where
// the photo goes changes.
//
//   const edit = useEditBeforeUpload()
//   <input type="file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) edit.open(f, upload) }} />
//   {edit.dialog}
//
// Three ways out: "Use this edit" uploads the edit, "Use as is" uploads the photo untouched, Cancel
// uploads nothing. A photo the editor cannot open (an animated GIF, an SVG, a format this browser cannot
// decode) skips the step and uploads untouched, so the step can never block an upload that worked before.
// The editor code loads only when a photo is picked.

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { skipsEditing } from '@/lib/library/image-edit'

const ImageEditor = lazy(() => import('./image-editor'))

type Pending = { raw: File; src: string; mime: string; onReady: (file: File) => unknown }

export function useEditBeforeUpload({ aspect }: { aspect?: number } = {}): {
  open: (file: File, onReady: (file: File) => unknown) => void
  dialog: ReactNode
} {
  const [pending, setPending] = useState<Pending | null>(null)
  const live = useRef(pending)
  useEffect(() => {
    live.current = pending
  }, [pending])
  // Free the preview url when the step ends or the control unmounts.
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.src) }, [pending])

  const open = useCallback((raw: File, onReady: (file: File) => unknown) => {
    if (skipsEditing(raw.type, raw.name)) {
      void onReady(raw)
      return
    }
    // Prepare first so an iPhone HEIC arrives as a JPEG the editor can draw. If that fails, the control's
    // own prep will say why, so hand it the original untouched.
    void prepareImageForUpload(raw).then((prepared) => {
      if ('error' in prepared) {
        void onReady(raw)
        return
      }
      setPending({ raw, src: URL.createObjectURL(prepared.file), mime: prepared.file.type, onReady })
    }, () => void onReady(raw))
  }, [])

  const finish = (file: File | null) => {
    const p = live.current
    setPending(null)
    if (p && file) void p.onReady(file)
  }

  const dialog = pending ? (
    <Dialog open onClose={() => finish(null)} ariaLabel="Edit photo" topmost className="max-w-2xl">
      <div className="rounded-card border border-border bg-surface p-4 lift-3">
        <Suspense fallback={<div className="h-56 w-full animate-pulse rounded-card bg-surface-elevated" />}>
          <ImageEditor
            key={pending.src}
            src={pending.src}
            mime={pending.mime}
            aspect={aspect}
            fileName={pending.raw.name || 'photo'}
            heading="Edit photo"
            applyLabel="Use this edit"
            footnote="Crop, turn or brighten it first if you like, or use it as is."
            onCancel={() => finish(null)}
            onSkip={() => finish(pending.raw)}
            onLoadError={() => finish(pending.raw)}
            onApply={({ file }) => finish(file)}
          />
        </Suspense>
      </div>
    </Dialog>
  ) : null

  return { open, dialog }
}
