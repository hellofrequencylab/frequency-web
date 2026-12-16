'use client'

import { useCallback, useEffect, useRef, useState, useTransition, type DragEvent } from 'react'
import { Check, Crop, ImagePlus, Loader2, Search, Trash2, Upload } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { ImageCropper } from '@/components/ui/image-cropper'
import {
  listEmailLoomImages,
  uploadEmailLoomImage,
  type LoomImagePick,
} from '@/lib/email-studio/loom-actions'
import { isHeicFile, prepareImageForUpload } from '@/lib/library/image-shrink'
import { Input, Textarea } from '@/components/ui/field'
import { buttonClasses } from '@/components/ui/button'

// THE LOOM PHOTO POPUP (Email Studio canvas, Slice B). Clicking an image slot on the WYSIWYG email canvas
// opens this dialog to manage the slot's photo through Loom (the media library): PICK an existing image from
// the shared Loom, BULK UPLOAD new files into it, write ALT text, and CROP (a baked, full-resolution crop,
// since email clients cannot crop on their own). Every image resolves to a plain public URL, so a picked
// asset and an uploaded/cropped asset are interchangeable — the block just stores that URL plus a sibling
// alt string. Writes are gated + scoped server-side (lib/email-studio/loom-actions: writerGate + the root
// Loom). App-chrome tokens only (this is admin UI, not the email body), no hex; voice canon (no em dashes).

// DRAG AND DROP (LIVE-4192): the whole dialog card is a drop target. Dragging files over it shows a dashed
// "Drop photos to upload" overlay; dropping runs the SAME path as the Upload button (onFiles -> uploadFile ->
// prepareImageForUpload -> uploadEmailLoomImage), so HEIC conversion, the size gate and the server gate hold.
// Several files upload one after another with a live "Uploading 2 of 5" bar. Only real file drags react
// (dataTransfer.types has 'Files'), so dragging a grid photo or text does nothing. Drops never navigate the
// tab away, and stopPropagation keeps the email canvas's block reorder from seeing them. The Upload button is
// unchanged for keyboard and screen reader users; progress is announced in a polite live region.

/** True when a drag carries files from the desktop (not a dragged image, link or text selection). */
function isFileDrag(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files')
}

// A per-file ceiling kept safely UNDER the server-action body limit (next.config bodySizeLimit, 10mb), so a
// single upload request never overflows the framework boundary (which crashes the request instead of returning
// an error — the photo-upload bug). Larger files are rejected up front with a clear message.
const MAX_UPLOAD_BYTES = 9 * 1024 * 1024

export function LoomImagePopup({
  open,
  currentUrl,
  currentAlt,
  onClose,
  onSelect,
}: {
  open: boolean
  /** The slot's current image URL (highlighted + pre-selected), or '' when empty. */
  currentUrl: string
  /** The slot's current alt text. */
  currentAlt: string
  onClose: () => void
  /** Commit the chosen photo: the URL (empty string clears the slot) and its alt text. */
  onSelect: (url: string, alt: string) => void
}) {
  const [images, setImages] = useState<LoomImagePick[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedUrl, setSelectedUrl] = useState(currentUrl)
  const [alt, setAlt] = useState(currentAlt)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  // Batch progress for a multi-file upload: done of total (null when idle).
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  // A file drag is over the dialog. Counted, not boolean: dragenter/dragleave fire for every child element.
  const [dragDepth, setDragDepth] = useState(0)
  const dragging = dragDepth > 0
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [prevOpen, setPrevOpen] = useState(open)
  const [, startTransition] = useTransition()
  const reqRef = useRef(0)

  // Reset the working state the moment the dialog opens onto a slot. Done during render (the canonical
  // "adjust state on a prop change" pattern) rather than in an effect, so there is no cascading re-render.
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setSelectedUrl(currentUrl)
      setAlt(currentAlt)
      setError(null)
      setCropSrc(null)
      setDragDepth(0)
    }
  }

  // Load the library (debounced on the search query). A newer request always wins. The loading flag flips
  // inside the timer callback (not synchronously in the effect body) so the effect only schedules work.
  useEffect(() => {
    if (!open) return
    const req = ++reqRef.current
    const t = setTimeout(() => {
      setLoading(true)
      void listEmailLoomImages(query.trim() || undefined)
        .then((rows) => {
          if (req === reqRef.current) setImages(rows)
        })
        .catch(() => {
          if (req === reqRef.current) setImages([])
        })
        .finally(() => {
          if (req === reqRef.current) setLoading(false)
        })
    }, 250)
    return () => clearTimeout(t)
  }, [open, query])

  const refresh = useCallback(async () => {
    const rows = await listEmailLoomImages(query.trim() || undefined).catch(() => [])
    setImages(rows)
  }, [query])

  // Upload one file into Loom; on success select it and fold it into the grid. Shared by the bulk file
  // input and the cropper's output. Guards were the bug (#5): a normal phone photo over the framework's
  // server-action body limit (next.config bodySizeLimit, 10mb) never reached the action — the request
  // overflowed and threw, hanging the upload with no feedback. So we reject oversize files up front and
  // catch any thrown error, always returning cleanly.
  const uploadFile = useCallback(
    async (raw: File): Promise<string | null> => {
      // Some systems hand a dropped HEIC over with an empty type; let the name stand in for it.
      if (!raw.type.startsWith('image/') && !isHeicFile(raw)) {
        return `${raw.name} is not an image.`
      }
      // Prep in the browser first (the shared seam): an iPhone HEIC is converted to JPEG (a raw HEIC
      // stores fine but renders broken in every browser but Safari — and email clients cannot show it
      // at all), then big photos are downscaled. The size gate applies to the CONVERTED file; an
      // unconvertible HEIC gets an inline message instead of a broken upload.
      const prepared = await prepareImageForUpload(raw)
      if ('error' in prepared) return prepared.error
      const file = prepared.file
      if (file.size > MAX_UPLOAD_BYTES) {
        return `${raw.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB. Use one under 9 MB.`
      }
      try {
        const fd = new FormData()
        fd.append('file', file)
        const res = await uploadEmailLoomImage(fd)
        if ('error' in res) return res.error
        setSelectedUrl(res.url)
        setImages((prev) => [{ id: res.id, title: file.name, url: res.url, alt: null }, ...prev])
        return null
      } catch {
        return `${raw.name} did not upload. Try again.`
      }
    },
    [],
  )

  // Shared by the Upload button AND a drop: one path, one set of guards.
  const onFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return
      // Snapshot the FileList before the input is reset by the caller (a live FileList would empty out).
      const list = Array.from(files)
      setUploading(true)
      setError(null)
      setProgress({ done: 0, total: list.length })
      const failures: string[] = []
      try {
        // Sequential so the grid grows in a stable order and the progress count is honest.
        for (const [i, file] of list.entries()) {
          const err = await uploadFile(file)
          if (err) failures.push(err)
          setProgress({ done: i + 1, total: list.length })
        }
      } finally {
        setUploading(false)
        setProgress(null)
      }
      if (failures.length === 1) setError(failures[0])
      else if (failures.length > 1) {
        const ok = list.length - failures.length
        setError(`${ok} of ${list.length} uploaded. ${failures.length} did not: ${failures.join(' ')}`)
      }
    },
    [uploadFile],
  )

  // Drag handlers for the whole card. Every one stops propagation (the dialog is portaled, but React events
  // still bubble up the component tree into the email canvas's drag-to-reorder rows).
  const onDragEnter = (e: DragEvent) => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (cropSrc || uploading) return
    setDragDepth((d) => d + 1)
  }
  const onDragOver = (e: DragEvent) => {
    if (!isFileDrag(e)) return
    // preventDefault is what makes this a drop target (and stops the browser opening the file in the tab).
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = cropSrc || uploading ? 'none' : 'copy'
  }
  const onDragLeave = (e: DragEvent) => {
    if (!isFileDrag(e)) return
    e.stopPropagation()
    setDragDepth((d) => Math.max(0, d - 1))
  }
  const onDrop = (e: DragEvent) => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    setDragDepth(0)
    if (cropSrc || uploading) return
    void onFiles(Array.from(e.dataTransfer.files))
  }

  const onCropped = useCallback(
    (file: File) => {
      setCropSrc(null)
      setUploading(true)
      startTransition(async () => {
        setError(await uploadFile(file))
        setUploading(false)
        void refresh()
      })
    },
    [uploadFile, refresh],
  )

  const commit = () => {
    onSelect(selectedUrl.trim(), alt.trim())
    onClose()
  }
  const clear = () => {
    onSelect('', '')
    onClose()
  }

  return (
    <Dialog open={open} onClose={onClose} ariaLabel="Choose a photo" className="max-w-3xl">
      <div
        className="relative overflow-hidden rounded-3xl border border-border bg-surface lift-3"
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {dragging && (
          // The drop overlay. pointer-events-none so the drag events keep landing on the card underneath.
          <div
            className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-primary-bg/85 text-center"
            aria-hidden
          >
            <Upload className="h-7 w-7 text-primary-strong" />
            <p className="text-body font-bold text-text">Drop photos to upload</p>
            <p className="text-meta text-muted">They go into your Loom library. Drop several at once if you like.</p>
          </div>
        )}
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-body font-bold text-text">Choose a photo</h2>
            <p className="text-meta text-muted">
              Pick from your Loom library, upload or drag in new photos, or crop one to fit.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1.5 text-body-sm font-medium text-muted transition-colors hover:bg-surface-elevated hover:text-text"
          >
            Close
          </button>
        </header>

        {cropSrc ? (
          // CROP mode — the cropper takes over the body; applying uploads the baked crop as a new Loom asset.
          <div className="p-5">
            <ImageCropper
              src={cropSrc}
              fileName="email-photo"
              onCancel={() => setCropSrc(null)}
              onCropped={onCropped}
            />
          </div>
        ) : (
          <div className="grid gap-0 sm:grid-cols-[minmax(0,1fr)_260px]">
            {/* LEFT — search + the library grid + bulk upload. */}
            <div className="min-w-0 space-y-3 p-5">
              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
                  <Input
                    type="search"
                    aria-label="Search your photos"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search your photos"
                    className="pl-9 pr-3"
                  />
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
                  {uploading ? 'Uploading' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      void onFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>

              {/* Batch progress. Polite live region so a screen reader hears "Uploading 2 of 5". */}
              <div aria-live="polite" className={progress ? 'space-y-1' : 'sr-only'}>
                {progress && (
                  <>
                    <p className="text-meta font-medium text-muted">
                      Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}
                    </p>
                    <div
                      className="h-1.5 overflow-hidden rounded-pill bg-surface-elevated"
                      role="progressbar"
                      aria-label="Upload progress"
                      aria-valuemin={0}
                      aria-valuemax={progress.total}
                      aria-valuenow={progress.done}
                    >
                      <div
                        className="h-full rounded-pill bg-primary transition-[width] duration-300"
                        style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                      />
                    </div>
                  </>
                )}
              </div>

              {error && (
                <p className="rounded-lg bg-danger-bg px-3 py-2 text-meta font-medium text-danger" role="alert">
                  {error}
                </p>
              )}

              <div className="min-h-[220px]">
                {loading ? (
                  <div className="flex min-h-[220px] items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-subtle" aria-hidden />
                  </div>
                ) : images.length === 0 ? (
                  <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border text-center">
                    <ImagePlus className="h-6 w-6 text-subtle" aria-hidden />
                    <p className="text-body-sm text-muted">No photos yet. Drag photos here, or use Upload.</p>
                  </div>
                ) : (
                  <>
                  <ul className="grid max-h-[46vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                    {images.map((img) => {
                      const on = img.url === selectedUrl
                      return (
                        <li key={img.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUrl(img.url)
                              if (img.alt) setAlt(img.alt)
                            }}
                            aria-pressed={on}
                            className={`relative block aspect-square w-full overflow-hidden rounded-lg border-2 transition-colors ${
                              on ? 'border-primary' : 'border-transparent hover:border-border-strong'
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- operator Loom asset URL, not a build asset */}
                            <img src={img.url} alt={img.alt ?? ''} className="h-full w-full object-cover" />
                            {on && (
                              <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-pill bg-primary text-on-primary">
                                <Check className="h-3 w-3" aria-hidden />
                              </span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <p className="pt-2 text-center text-meta text-subtle">
                    Tip: drag photos from your computer anywhere onto this window to upload them.
                  </p>
                  </>
                )}
              </div>
            </div>

            {/* RIGHT — the selected photo: preview, alt text, crop, and the confirm/remove actions. */}
            <div className="space-y-3 border-t border-border bg-surface-elevated/30 p-5 sm:border-l sm:border-t-0">
              <p className="text-2xs font-semibold uppercase tracking-wide text-muted">Selected</p>
              {selectedUrl ? (
                <>
                  <div className="overflow-hidden rounded-card border border-border bg-surface">
                    {/* eslint-disable-next-line @next/next/no-img-element -- operator Loom asset URL, not a build asset */}
                    <img src={selectedUrl} alt={alt} className="max-h-40 w-full object-contain" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCropSrc(selectedUrl)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text"
                  >
                    <Crop className="h-4 w-4" aria-hidden /> Crop
                  </button>
                  <label className="block">
                    <span className="mb-1 block text-2xs font-semibold uppercase tracking-wide text-muted">
                      Alt text
                    </span>
                    <Textarea
                      value={alt}
                      onChange={(e) => setAlt(e.target.value)}
                      rows={2}
                      placeholder="Describe the photo for screen readers and when images are off."
                      className="resize-none"
                    />
                  </label>
                </>
              ) : (
                <p className="rounded-card border border-dashed border-border px-3 py-8 text-center text-meta text-muted">
                  Pick or upload a photo to preview it here.
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={commit}
                  disabled={!selectedUrl}
                  className={buttonClasses('primary', 'sm', 'w-full')}
                >
                  Use this photo
                </button>
                {currentUrl && (
                  <button
                    type="button"
                    onClick={clear}
                    className={buttonClasses('dangerOutline', 'sm', 'w-full')}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden /> Remove photo
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}
