'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, ImageIcon, Loader2, Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { capsLabel } from '@/components/ui/caps-label'
import { useLoomEditUpload } from '@/components/image-edit/use-loom-edit-upload'
import { LoomPicker } from '@/components/loom/loom-picker'
import { imageUploadProblem } from '@/lib/library/upload-result'
import { ImageEditButton } from '@/components/image-edit/image-edit-dialog'
import { looksLikeImage } from '@/lib/library/upload-kinds'
import { prepareImageForUpload, SERVER_MAX_BYTES } from '@/lib/library/image-shrink'

// Multi-image sibling of ImageUpload (components/ui/image-upload). Manages an ORDERED
// array of storage PATHS in a public Supabase Storage bucket, under the signer's own
// path prefix (the bucket's RLS gates writes to split_part(name,'/',1) = auth.uid()).
// Used for the event gallery (events.gallery_image_paths). Controlled: the parent owns
// the array + the save; onChange hands back the full next array of paths.
//
// Paths (not URLs), mirroring ImageUpload's mode='path' — the grid resolves each path
// to a public URL via getPublicUrl for its preview.

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB, matching the event-media bucket limit.

// Applying the same crop again produces another File. Its name and size alone
// cannot distinguish a retry from a second adjustment.
async function sameUpload(a: File, b: File) {
  if (a.size !== b.size || a.type !== b.type) return false
  const [left, right] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  const bytes = new Uint8Array(right)
  return new Uint8Array(left).every((byte, i) => byte === bytes[i])
}

// Mirror the event-media bucket's MIME allowlist (migration 20261105000000) so a
// file the bucket would reject fails HERE with a clear message instead of a raw
// Storage 400. Covers what phones actually shoot (HEIC/HEIF) plus AVIF.
const ALLOWED_MIME = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'image/heic', 'image/heif', 'image/avif',
])
const ALLOWED_MIME_MESSAGE = 'That file type is not supported. Use a JPEG, PNG, GIF, WebP, HEIC, or AVIF image.'

/** A read-only image pinned as the FIRST tile of the grid — the event's key/cover image (e.g. the
 *  original poster), folded into the gallery so the whole set reads as one ordered strip. It lives
 *  OUTSIDE `value` (it may sit in a different bucket, resolved to a URL by the caller), so it never
 *  reorders and never counts against `max`. */
export interface LeadingImage {
  /** An already-resolved public or signed URL. */
  url: string
  /** Badge shown on the tile, e.g. 'Key image'. */
  label: string
  alt?: string
  /** Optional remove handler; omit to render the tile without a remove control. */
  onRemove?: () => void
}

export function MultiImageUpload(props: Parameters<typeof ScopedGallery>[0]) {
  // A change of destination discards the old picker, editor and retry path together,
  // even when both galleries display exactly the same image.
  const key = JSON.stringify([props.loomScopeKey, props.loom, props.bucket, props.folder])
  return <ScopedGallery key={key} {...props} />
}

function ScopedGallery({
  value,
  onChange,
  label = 'Gallery',
  hint,
  folder = 'gallery',
  bucket = 'event-media',
  max = 12,
  disabled = false,
  upload,
  onUploadPending,
  reorderable = false,
  leading = null,
  loom = false,
  loomScopeKey,
  onPickFromLoom,
}: {
  /** Ordered storage paths in `bucket`. */
  value: string[]
  /** Galleries that persist immediately return their save promise and an error string on failure. */
  onChange: (value: string[]) => void | Promise<void | string>
  label?: string
  hint?: string
  /** Path segment that groups these uploads, e.g. 'event-gallery'. */
  folder?: string
  /** Public storage bucket to upload into. */
  bucket?: string
  /** Cap on how many images the gallery holds. */
  max?: number
  disabled?: boolean
  /**
   * Optional SERVER upload action. When supplied, each file is uploaded through it (a server
   * action using the admin client) instead of the browser Storage client, and the returned PATH
   * is used. This is how the event gallery avoids the event-media INSERT RLS (writes gated to
   * `split_part(name,'/',1) = auth.uid()`), matching the cover upload. Absent = browser upload under
   * the signer's own uid prefix, which only works while the browser still holds a live Storage
   * session — every event surface now passes an action instead (LIVE-072).
   */
  upload?: (formData: FormData) => Promise<{ path: string } | { error: string }>
  /** Keep sibling gallery controls locked from the start of an upload through the gallery write. */
  onUploadPending?: (pending: boolean) => void
  /** Opt in to drag-and-drop + keyboard reordering of the tiles (persisted via onChange). */
  reorderable?: boolean
  /** A pinned first tile (the key/cover image) folded in ahead of the reorderable gallery. */
  leading?: LeadingImage | null
  /** Show a "Select from Loom" trigger that opens the shared multi-select picker (owner directive:
   *  every image upload opens the Loom). Picked URLs append into `value`. */
  loom?: boolean
  /** Limit a Space gallery to its own authorized Loom. Other galleries retain the scope switcher. */
  loomScopeKey?: string
  /** How picked Loom URLs become stored values. Omit -> the URLs append to `value` verbatim (for
   *  URL-tolerant columns). Provide it to transform first (e.g. events copy each URL into event-media
   *  server-side and return PATHS). Receives the picked URLs, returns the next full array. */
  onPickFromLoom?: (pickedUrls: string[]) => string[] | Promise<string[]>
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [loomOpen, setLoomOpen] = useState(false)
  // Retain at most one prepared copy while retrying a failed gallery write.
  // A different uploader, gallery snapshot or tile cannot inherit the path.
  const staged = useRef<{ upload: typeof upload; gallery: string[]; index: number; file: File; path: string } | null>(null)
  const active = useRef(true)
  const saving = useRef(false)
  const notify = useRef<typeof onUploadPending>(undefined)
  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
      staged.current = null
      notify.current?.(false)
      notify.current = undefined
    }
  }, [])

  // Lock synchronously. A second drop or click can precede the disabled render.
  function beginSave() {
    if (disabled || !active.current || saving.current) return false
    saving.current = true
    setBusy(true)
    setDragIndex(null)
    notify.current = onUploadPending
    notify.current?.(true)
    return true
  }

  function finishSave() {
    if (!active.current) return
    saving.current = false
    setBusy(false)
    notify.current?.(false)
    notify.current = undefined
  }

  async function changeGallery(next: () => string[] | Promise<string[]>) {
    if (!beginSave()) return
    setError(null)
    try {
      const paths = next()
      const result = Array.isArray(paths) ? paths : await paths
      if (active.current) await onChange(result)
    } catch {
      setError('Those photos could not be saved. Please try again.')
    } finally {
      finishSave()
    }
  }

  const saveToLoom = useLoomEditUpload(loomScopeKey)
  function addFromLoom(urls: string[]) {
    const room = max - value.length
    if (room <= 0) { setError(`You can add up to ${max} images.`); return }
    const picked = urls.slice(0, room)
    void changeGallery(() => onPickFromLoom ? onPickFromLoom(picked) : [...value, ...picked])
  }

  const supabase = createClient()
  // A value element is either a storage PATH (legacy) or a full Loom URL (new picks). Resolve a path;
  // pass a URL through as-is, so the two are interchangeable with no data migration.
  const publicUrl = (ref: string) =>
    /^https?:\/\//i.test(ref) ? ref : supabase.storage.from(bucket).getPublicUrl(ref).data.publicUrl
  const atMax = value.length >= max

  /** Move the tile at `from` to `to`, clamped, and persist the new order. */
  function move(from: number, to: number) {
    if (busy || disabled || to < 0 || to >= value.length || from === to) return
    const next = value.slice()
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    void changeGallery(() => next)
  }

  // `replaceIndex` swaps one tile for an edited copy (LIVE-4870) through the same upload path as an add.
  async function addFiles(files: File[], replaceIndex?: number) {
    if (saving.current || disabled || !active.current) return 'Wait for the current save to finish, then try again.'
    setError(null)
    // A batch can partly succeed. An edit is a single file and must return
    // any failure to the dialog so it keeps the user's work open.
    let problem: string | undefined
    function report(message: string) {
      problem = message
      setError(message)
      return message
    }
    if (!files.length) return

    const replacing = typeof replaceIndex === 'number'
    const room = replacing ? 1 : max - value.length
    if (room <= 0) {
      return report(`You can add up to ${max} images.`)
    }
    const batch = files.slice(0, room)
    if (files.length > room) {
      report(`Only ${room} more image${room === 1 ? '' : 's'} fit (max ${max}).`)
    }

    if (!beginSave()) return
    try {
      // The browser path needs the signer's uid for its owner-scoped storage prefix; the SERVER
      // path (upload action) doesn't — the action derives + gates the path itself.
      let userId: string | null = null
      // A full-URL gallery without its own adapter can save the edited copy
      // directly to its scoped library. Path-based galleries still map through their adapter.
      const directLoom = loom && loomScopeKey !== undefined && !upload && !onPickFromLoom
      if (!upload && !directLoom) {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) {
          return report('Sign in to upload photos.')
        }
        userId = user.id
      }

      const added: string[] = []
      for (const raw of batch) {
        if (!active.current) return
        // Accept by MIME OR by extension so a blank-type iPhone .heic is not wrongly rejected.
        if (!looksLikeImage(raw.type, raw.name)) {
          report('Choose image files only.')
          continue
        }
        // Reject a type the bucket allowlist would bounce, with a clear message instead of a raw
        // "Upload failed: 400". Skip when the type is blank (HEIC with no reported type): the bucket
        // still gates it. This component always uploads into the event-media bucket.
        if (raw.type && !ALLOWED_MIME.has(raw.type)) {
          report(ALLOWED_MIME_MESSAGE)
          continue
        }
        if (raw.size > MAX_BYTES) {
          report(`"${raw.name}" is ${(raw.size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB.`)
          continue
        }

        if (directLoom) {
          const saved = await saveToLoom(raw)
          if (!active.current) return
          if ('error' in saved) report(imageUploadProblem(saved.error, true))
          else added.push(saved.url)
          continue
        }
        // Prep in the browser first: an iPhone HEIC is converted to JPEG (a raw HEIC stores fine but
        // renders broken in every browser but Safari), then big photos are downscaled so they fit under
        // the platform's ~4.3 MB serverless body limit (a server upload action otherwise REJECTS the
        // request, which used to hang the spinner). An unconvertible HEIC gets an inline message.
        const prepared = await prepareImageForUpload(raw)
        if (!active.current) return
        if ('error' in prepared) {
          report(`"${raw.name}" could not be converted for upload. Save it as a JPEG and try again.`)
          continue
        }
        const file = prepared.file

        // SERVER upload (admin client, bypasses the bucket INSERT RLS) — the event gallery path.
        if (upload) {
          if (file.size > SERVER_MAX_BYTES) {
            report(`"${raw.name}" is too large to upload (over 4 MB and could not be resized here). Save it as a smaller JPEG and try again.`)
            continue
          }
          const prior = staged.current
          if (replacing && prior && prior.upload === upload && prior.gallery === value
            && prior.index === replaceIndex && await sameUpload(prior.file, file)) {
            added.push(prior.path)
            continue
          }
          if (!active.current) return
          const fd = new FormData()
          fd.append('file', file)
          // WRAP the action: a rejection (body-limit, transient network) must show an inline message and
          // let the loop continue, never escape and hang the spinner (the `finally` clears it regardless).
          let res: Awaited<ReturnType<typeof upload>>
          try {
            res = await upload(fd)
            if (!active.current) return
          } catch {
            report('That upload did not go through. Try again in a moment.')
            continue
          }
          if ('error' in res) {
            report(imageUploadProblem(res.error, true))
            continue
          }
          if (!res.path?.trim()) {
            report('The upload returned no photo. Please try again.')
            continue
          }
          if (replacing) staged.current = { upload, gallery: value, index: replaceIndex, file, path: res.path }
          added.push(res.path)
          continue
        }

        // BROWSER upload under the signer's own uid prefix (owner-scoped RLS).
        const ext = (file.name.split('.').pop() ?? 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
        // A random id per file keeps several picked at once collision-free (and keeps this
        // out of the react-hooks/purity rule, which forbids Date.now()/Math.random()).
        const path = `${userId}/${folder}/${crypto.randomUUID()}.${ext}`
        const { error: upErr } = await supabase.storage
          .from(bucket)
          .upload(path, file, { contentType: file.type, upsert: false })
        if (upErr) {
          report(imageUploadProblem(upErr.message))
          continue
        }
        added.push(path)
      }

      if (active.current && added.length) {
        const next = replacing
          ? value.map((v, idx) => (idx === replaceIndex ? added[0] : v))
          : [...value, ...added]
        const issue = await onChange(next)
        // The parent displays its own save error. Also return it to the open editor.
        if (issue) return imageUploadProblem(issue, true)
        staged.current = null
      }
      return problem
    } catch {
      return report('Those photos could not be saved. Please try again.')
    } finally {
      // ALWAYS clear the spinner, whatever happened above (including a thrown server action).
      finishSave()
    }
  }

  function removeAt(i: number) {
    void changeGallery(() => value.filter((_, idx) => idx !== i))
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className={capsLabel('inline-flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
        <ImageIcon className="h-3.5 w-3.5" /> {label}
        {value.length > 0 && <span className="font-normal text-muted">· {value.length}</span>}
      </span>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {/* The pinned key/cover image (e.g. the original poster), folded in as the first tile. It
            sits outside `value`, so it never drags and never counts toward `max`. */}
        {leading && (
          <div className="group relative aspect-square overflow-hidden rounded-card border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={leading.url} alt={leading.alt ?? ''} className="h-full w-full object-cover" />
            <span className={capsLabel('absolute bottom-1 left-1 rounded bg-ink/60 px-1.5 py-0.5 text-3xs font-semibold text-on-ink')}>
              {leading.label}
            </span>
            {leading.onRemove && (
              <button
                type="button"
                onClick={leading.onRemove}
                disabled={disabled || busy}
                aria-label={`Remove ${leading.label}`}
                className="absolute right-1.5 top-1.5 rounded-pill bg-ink/60 p-1 text-on-ink opacity-0 shadow-sm transition-opacity hover:bg-ink/80 focus:opacity-100 group-hover:opacity-100 disabled:opacity-60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {value.map((path, i) => (
          <div
            key={path}
            draggable={reorderable && !disabled && !busy}
            onDragStart={reorderable ? () => setDragIndex(i) : undefined}
            onDragEnd={reorderable ? () => setDragIndex(null) : undefined}
            onDragOver={reorderable ? (e) => e.preventDefault() : undefined}
            onDrop={
              reorderable
                ? (e) => {
                    e.preventDefault()
                    if (dragIndex !== null) move(dragIndex, i)
                    setDragIndex(null)
                  }
                : undefined
            }
            className={`group relative aspect-square overflow-hidden rounded-card border border-border ${
              reorderable && !disabled && !busy ? 'cursor-grab active:cursor-grabbing' : ''
            } ${dragIndex === i ? 'opacity-50' : ''}`}
          >
            {/* Unoptimized: gallery images come from Supabase Storage, not the configured
                next/image domains (same as ImageUpload's preview). */}
            <Image
              src={publicUrl(path)}
              alt=""
              width={240}
              height={240}
              unoptimized
              className="h-full w-full object-cover"
            />
            {/* The first gallery photo IS the header/cover, so mark it plainly. */}
            {reorderable && !leading && i === 0 && (
              <span className={capsLabel('absolute bottom-1 left-1 rounded bg-ink/60 px-1.5 py-0.5 text-3xs font-semibold text-on-ink')}>
                Header
              </span>
            )}
            <button
              type="button"
              onClick={() => removeAt(i)}
              disabled={disabled || busy}
              aria-label="Remove image"
              className="absolute right-1.5 top-1.5 rounded-pill bg-ink/60 p-1 text-on-ink opacity-0 shadow-sm transition-opacity hover:bg-ink/80 focus:opacity-100 group-hover:opacity-100 disabled:opacity-60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            {/* Edit and crop this photo (LIVE-4870): the edit uploads as a new file in the same slot. */}
            <ImageEditButton
              src={publicUrl(path)}
              fileName={folder}
              label=""
              disabled={disabled || busy}
              className="absolute left-1.5 top-1.5 rounded-pill border-0 bg-ink/60 p-1 text-on-ink opacity-0 lift-1 transition-opacity hover:bg-ink/80 hover:text-on-ink focus:opacity-100 group-hover:opacity-100"
              onEdited={({ file }) => addFiles([file], i)}
            />
            {/* Keyboard + click fallback for reordering (drag needs a pointer). */}
            {reorderable && value.length > 1 && (
              <div className="absolute bottom-1 right-1 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => move(i, i - 1)}
                  disabled={disabled || busy || i === 0}
                  aria-label="Move earlier"
                  className="rounded-pill bg-ink/60 p-1 text-on-ink lift-1 transition-colors hover:bg-ink/80 disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, i + 1)}
                  disabled={disabled || busy || i === value.length - 1}
                  aria-label="Move later"
                  className="rounded-pill bg-ink/60 p-1 text-on-ink lift-1 transition-colors hover:bg-ink/80 disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}

        {!atMax && (
          <button
            type="button"
            onClick={() => (loom ? setLoomOpen(true) : inputRef.current?.click())}
            disabled={disabled || busy}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-control border border-dashed border-border text-2xs text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            {busy ? 'Uploading…' : loom ? 'Choose' : 'Add'}
          </button>
        )}
      </div>

      {loom && (
        <LoomPicker
          open={loomOpen}
          scopeKey={loomScopeKey}
          onClose={() => setLoomOpen(false)}
          multiple
          onSelectMany={(urls) => void addFromLoom(urls)}
          title="Add images"
        />
      )}

      {!loom && (
        <input
          ref={inputRef}
          type="file"
          disabled={disabled || busy}
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            if (files.length) void addFiles(files)
            e.target.value = ''
          }}
        />
      )}

      {hint && <p className="text-2xs text-muted">{hint}</p>}
      {/* Persistent live region, same shape as `field.tsx` — see the note in image-upload.tsx. */}
      <p aria-live="polite" className="text-2xs text-danger">
        {error || null}
      </p>
    </div>
  )
}
