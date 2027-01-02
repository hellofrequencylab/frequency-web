'use client'

import { useRef, useState, type ComponentProps, type DragEvent } from 'react'
import Image from 'next/image'
import { ImageIcon, Loader2, Upload, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { capsLabel } from '@/components/ui/caps-label'
import { Input } from '@/components/ui/field'
import { useLoomEditUpload } from '@/components/image-edit/use-loom-edit-upload'
import { useActiveImageSession } from '@/components/image-edit/use-active-image-session'
import { LoomPicker } from '@/components/loom/loom-picker'
import { ImageEditButton } from '@/components/image-edit/image-edit-dialog'
import { droppedFileProblem, looksLikeImage } from '@/lib/library/upload-kinds'
import { prepareImageForUpload, SERVER_MAX_BYTES } from '@/lib/library/image-shrink'
import { imageUploadProblem, valueFromServerUpload, type ServerUploadResult } from '@/lib/library/upload-result'
import type { ColumnImage } from '@/lib/library/column-image'

// One reusable header/cover photo control for every Studio popup editor (Journey, Practice,
// Circle, Event). Uploads the chosen file to a public Supabase Storage bucket under the signer's
// own path prefix (the bucket's RLS gates writes to split_part(name,'/',1) = auth.uid()).
//
// Two value shapes, by `mode`:
//   'url'  (default) — onChange hands back the PUBLIC URL. For columns that store a full URL
//                      (journey cover_image, practice header_image, circle image_url). A
//                      paste-a-URL fallback stays so existing URL covers keep working.
//   'path'          — onChange hands back the STORAGE PATH. For columns that store a path and
//                      resolve it via getPublicUrl at render (event cover_image_path). The
//                      preview resolves the path to a public URL itself; no URL paste.
// Controlled: the parent owns the value + the save.

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB, matching the event-media bucket limit.

// Mirror the event-media bucket's MIME allowlist (migration 20261105000000) so a
// file the bucket would reject fails HERE with a clear message instead of a raw
// Storage 400. Covers what phones actually shoot (HEIC/HEIF) plus AVIF.
const ALLOWED_MIME = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'image/heic', 'image/heif', 'image/avif',
])
const ALLOWED_MIME_MESSAGE = 'That file type is not supported. Use a JPEG, PNG, GIF, WebP, HEIC, or AVIF image.'

export function ImageUpload(props: ComponentProps<typeof ImageUploadSession>) {
  return <ImageUploadSession key={props.scopeKey} {...props} />
}

function ImageUploadSession({
  value,
  onChange,
  onChangeAsset,
  label = 'Header image',
  hint,
  folder = 'covers',
  bucket = 'event-media',
  mode = 'url',
  disabled = false,
  uploadFn,
  loom = true,
  scopeKey,
  noUrlPaste = false,
  kinds,
  aspect,
}: {
  /** A public URL (mode 'url') or a storage path (mode 'path'). */
  value: string | null
  /** Called with the new public URL (mode 'url') or storage path (mode 'path'), or null when cleared. */
  onChange: (value: string | null) => void
  /** Column-backed parents persist the Loom id beside the url (HYG-068). */
  onChangeAsset?: (image: ColumnImage) => void
  label?: string
  hint?: string
  /** Path segment that groups these uploads, e.g. 'journey-covers'. */
  folder?: string
  /** Public storage bucket to upload into. */
  bucket?: string
  mode?: 'url' | 'path'
  disabled?: boolean
  /** Optional SERVER-side upload (a gated server action). When provided, the file is uploaded through it
   *  instead of the browser Storage client, so the upload never depends on a live browser session token
   *  reaching Storage. It returns whatever THIS control's mode stores — `{ url }` for mode 'url',
   *  `{ path }` for mode 'path' (either shape, or both) — and the mode-aware branch below picks the
   *  right one, so a path-mode control can be server-routed too (LIVE-072). */
  uploadFn?: (file: File) => Promise<ServerUploadResult>
  /** Open the universal Loom picker (browse your Loom + upload multi / drag-drop) instead of a bare file
   *  input. On by default for URL-mode controls (owner directive: every image upload opens the Loom).
   *  Path-mode controls (which store a storage path, not a URL) keep the direct file input. */
  loom?: boolean
  /** Lock the Loom picker to ONE scope ('mine' or a Space id) — the context being edited — so it shows
   *  only that library, not every Space the caller operates. Undefined = the full multi-scope picker. */
  scopeKey?: string
  /** Hide the "or paste an image URL" fallback (url mode). Used where an external URL would be dropped by
   *  a server-side allowlist (e.g. the profile avatar), so the affordance can't silently no-op. */
  noUrlPaste?: boolean
  /** PURPOSE scoping forwarded to the Loom picker — the asset families relevant here. e.g. a logo passes
   *  ['image','icon'] so the popup offers both Images and Icons; a plain photo passes ['image']. */
  kinds?: string[]
  /** Lock the Edit step's crop to this width / height ratio (LIVE-4870). Unset = any shape. */
  aspect?: number
}) {
  const active = useActiveImageSession()
  function emit(url: string | null, assetId: string | null = null) {
    if (!active.current) return
    onChange(url)
    onChangeAsset?.({ url, assetId: url ? assetId : null })
  }

  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  // True while a file is dragged over the drop zone, so the zone lights up (LIVE-2318).
  const [dragOver, setDragOver] = useState(false)
  // The Loom picker returns a public URL, so it only applies to URL-mode controls.
  const useLoom = loom && mode === 'url'
  const saveToLoom = useLoomEditUpload(scopeKey)
  const openSource = () => (useLoom ? setPickerOpen(true) : inputRef.current?.click())

  // What the <img> preview shows. In path mode the stored value is a path, so resolve it.
  const previewSrc =
    value && mode === 'path' ? createClient().storage.from(bucket).getPublicUrl(value).data.publicUrl : value

  // Drag-and-drop (LIVE-2318). Without these handlers the browser treats a drop as "open this file",
  // which navigates away (Safari) and loses whatever the person had typed into the form. Every drag
  // event is cancelled here; a dropped image uploads straight through `pick` (the same gates as the
  // file input), and a non-image gets a plain message instead.
  const canDrop = !disabled && !busy
  function onDragOver(e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!canDrop) {
      e.dataTransfer.dropEffect = 'none'
      return
    }
    e.dataTransfer.dropEffect = 'copy'
    if (!dragOver) setDragOver(true)
  }
  function onDragLeave(e: DragEvent) {
    // Ignore leaves into a child of the zone; only clear when the pointer really left it.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setDragOver(false)
  }
  function onDrop(e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    if (!canDrop) return
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const problem = droppedFileProblem(file.type, file.name)
    if (problem) {
      setError(problem)
      return
    }
    void pick(file)
  }

  async function pick(raw: File) {
    if (!active.current) return
    setError(null)
    // ImageEditDialog closes only after a successful write. Return the same failure
    // it should show so the crop and adjustments survive a retry.
    function fail(message: string) {
      setError(message)
      return message
    }
    // Accept by MIME OR by extension: iPhone .heic photos often arrive with a blank File.type, which
    // `type.startsWith('image/')` wrongly rejected even though the bucket allows HEIC (mirrors the Loom
    // picker's gate).
    if (!looksLikeImage(raw.type, raw.name)) {
      return fail('Choose an image file.')
    }
    // The direct browser path uploads into the event-media bucket, whose MIME allowlist Storage enforces
    // server-side — reject a type it would bounce with a clear message here instead of a raw
    // "Upload failed: 400". Skip when the type is blank (a HEIC with no reported type): the bucket still
    // gates it. A custom uploadFn targets its own bucket and does its own validation.
    if (!uploadFn && raw.type && !ALLOWED_MIME.has(raw.type)) {
      return fail(ALLOWED_MIME_MESSAGE)
    }
    if (raw.size > MAX_BYTES) {
      return fail(`Image is ${(raw.size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB.`)
    }

    setBusy(true)
    try {
      // Drops and inline crops must resolve the same library as the picker.
      // Explicit adapters (including path-backed covers) keep their server contract.
      if (useLoom && scopeKey !== undefined && !uploadFn) {
        const saved = await saveToLoom(raw)
        if ('error' in saved) return fail(imageUploadProblem(saved.error, true))
        emit(saved.url, saved.id)
        return
      }
      // Prep in the browser first: an iPhone HEIC is converted to JPEG (a raw HEIC stores fine but
      // renders as a broken image in every browser but Safari), then a big photo is downscaled so it
      // fits under the platform's ~4.3 MB serverless body limit. Above it, a server uploadFn is
      // REJECTED (a thrown action, not a returned error) — which used to leave the spinner turning
      // forever. A HEIC this browser cannot convert gets an inline message instead of a broken upload.
      const prepared = await prepareImageForUpload(raw)
      if (!active.current) return
      if ('error' in prepared) {
        return fail(prepared.error)
      }
      const file = prepared.file

      // Server-upload path (injected): a gated server action that returns the public URL (mode 'url') or
      // the storage path (mode 'path'). Bypasses the browser Storage client entirely, so it cannot fail
      // on a stale/absent browser session token (the Space customize rail and the create-event cover
      // both use this).
      if (uploadFn) {
        if (file.size > SERVER_MAX_BYTES) {
          return fail('That image is too large to upload (over 4 MB and could not be resized here). Save it as a smaller JPEG and try again.')
        }
        // WRAP the action: a rejection (framework body-limit, transient network) must show an inline
        // message, never escape and hang the "Uploading…" spinner (the `finally` clears it regardless).
        let res: Awaited<ReturnType<typeof uploadFn>>
        try {
          res = await uploadFn(file)
        } catch {
          return fail('That upload did not go through. Try again in a moment.')
        }
        // MODE-AWARE, never URL-assuming: mode 'url' stores a cache-busted public URL, mode 'path'
        // stores the storage path verbatim. The one shared decision lives in lib/library/upload-result
        // so it is unit-tested (this branch used to write `${res.url}?t=…` unconditionally, which in
        // path mode would have stored the literal string "undefined?t=…").
        const next = valueFromServerUpload(mode, res, Date.now())
        if ('error' in next) {
          return fail(imageUploadProblem(next.error, true))
        }
        if (mode === 'url' && 'id' in res && res.id) emit(next.value, res.id)
        else emit(next.value, null)
        return
      }

      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!active.current) return
      if (!user) {
        return fail('Sign in to upload a photo.')
      }

      const ext = (file.name.split('.').pop() ?? 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
      const path = `${user.id}/${folder}/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage
        .from(bucket)
        .upload(path, file, { contentType: file.type, upsert: false })
      if (upErr) {
        return fail(imageUploadProblem(upErr.message))
      }

      if (mode === 'path') {
        emit(path, null)
      } else {
        const {
          data: { publicUrl },
        } = supabase.storage.from(bucket).getPublicUrl(path)
        // Cache-bust so a replace shows immediately.
        emit(`${publicUrl}?t=${Date.now()}`, null)
      }
    } catch {
      return fail('That photo could not be saved. Please try again.')
    } finally {
      // ALWAYS clear the spinner, whatever happened above (including a thrown server action).
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className={capsLabel('inline-flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
        <ImageIcon className="h-3.5 w-3.5" /> {label}
      </span>

      <div
        data-image-drop-zone
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={
          dragOver ? 'rounded-card ring-2 ring-primary ring-offset-2 ring-offset-canvas' : undefined
        }
      >
      {previewSrc ? (
        <div className="relative overflow-hidden rounded-card border border-border">
          {/* Unoptimized: covers come from user-controlled hosts + Supabase Storage, not the
              configured next/image domains. */}
          <Image
            src={previewSrc}
            alt=""
            width={768}
            height={160}
            unoptimized
            className="h-32 w-full object-cover"
          />
          <div className="absolute right-2 top-2 flex gap-1.5">
            <button
              type="button"
              onClick={openSource}
              disabled={disabled || busy}
              className="rounded-control bg-canvas/90 px-2.5 py-1 text-meta font-medium text-text lift-1 backdrop-blur transition-colors hover:bg-canvas disabled:opacity-60"
            >
              {busy ? 'Uploading…' : 'Replace'}
            </button>
            {/* Edit and crop the current photo (LIVE-4870): the edit uploads through `pick`, this
                control's own upload path, so a path-mode and a url-mode field both store it right. */}
            <ImageEditButton
              src={previewSrc}
              aspect={aspect}
              fileName={folder}
              disabled={disabled || busy}
              className="border-0 bg-canvas/90 px-2.5 py-1 font-medium text-text lift-1 backdrop-blur hover:bg-canvas"
              onEdited={({ file }) => pick(file)}
            />
            <button
              type="button"
              onClick={() => emit(null)}
              disabled={disabled || busy}
              aria-label="Remove image"
              className="rounded-control bg-canvas/90 p-1 text-subtle lift-1 backdrop-blur transition-colors hover:text-danger disabled:opacity-60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={openSource}
          disabled={disabled || busy}
          className="flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-control border border-dashed border-border text-body-sm text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
          {busy
            ? 'Uploading…'
            : dragOver
              ? 'Drop your photo here'
              : useLoom
                ? 'Choose or upload a photo'
                : 'Upload a photo'}
        </button>
      )}
      </div>

      {useLoom && (
        <LoomPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelectAsset={(pick) => emit(pick.url, pick.assetId ?? null)}
          title={`Choose ${label.toLowerCase()}`}
          scopeKey={scopeKey}
          kinds={kinds}
          aspect={aspect}
        />
      )}

      {mode === 'url' && !noUrlPaste && (
        <Input
          type="url"
          surface="inset"
          aria-label={`${label} URL`}
          value={value ?? ''}
          onChange={(e) => emit(e.target.value.trim() || null, null)}
          disabled={disabled || busy}
          placeholder="or paste an image URL"
          className="text-meta"
        />
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void pick(f)
          e.target.value = ''
        }}
      />

      {hint && <p className="text-2xs text-muted">{hint}</p>}
      {/* The live region is PERSISTENT and the error renders inside it — the same shape
          `field.tsx` uses. Mounting the region and its content together is the version that
          does not announce: a screen reader has to be observing the region before the text
          lands in it. A failed upload was silent until 2026-08-10 for exactly that reason. */}
      <p aria-live="polite" className="text-2xs text-danger">
        {error || null}
      </p>
    </div>
  )
}
