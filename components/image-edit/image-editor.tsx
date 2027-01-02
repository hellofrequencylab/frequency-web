'use client'

// The ONE image editor (LIVE-4870). Crop to a frame or freeform, turn by quarter turns, straighten by up
// to 45°, and lighten / add contrast / add colour. Every surface that edits a picture uses this: the Loom
// picker (so every Loom-backed image field), the email photo popup, the shared ImageUpload field and the
// Loom library drawer. Do not build a second cropper; pass `aspect` to lock a shape instead.
//
// It only EDITS. It decodes the picture, lets the person shape it, and hands back a full-resolution File.
// Where that file goes (a new Loom asset, a replaced asset, a bucket upload) is the caller's job, so the
// editor never owns a storage write.
//
// Native Canvas 2D, zero dependencies (HYG-109 measured a library at ~6.8 MB and declined it). The
// geometry lives in lib/library/crop-geometry.ts and is unit-tested there.

import { useEffect, useRef, useState } from 'react'
import { RotateCcw, RotateCw, Undo2 } from 'lucide-react'
import { RangeField } from '@/components/admin/range-field'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { workshopPhotoSource } from '@/lib/images/workshop-photo'
import { CROP_FRAMES } from '@/lib/library/renditions'
import {
  editNote,
  frameRatio,
  largestCentered,
  moveCrop,
  outputSize,
  resizeCrop,
  rotatedBounds,
  type Corner,
  type CropFrameKey,
  type CropRect,
} from '@/lib/library/crop-geometry'
import { adjustFilter, NO_ADJUST, type Adjust } from '@/lib/library/image-edit'

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se']
const CORNER_CLS: Record<Corner, string> = {
  nw: '-left-2 -top-2 cursor-nwse-resize',
  ne: '-right-2 -top-2 cursor-nesw-resize',
  sw: '-left-2 -bottom-2 cursor-nesw-resize',
  se: '-right-2 -bottom-2 cursor-nwse-resize',
}

type Geometry = { turns: number; straighten: number; frame: CropFrameKey; rect: CropRect }

/** What the editor hands back: the baked file plus a plain note of what was done ("Cropped, rotated 90°"). */
export type ImageEditResult = { file: File; note: string }

/** Whether this browser can bake colour adjustments into a canvas (Safari before 18 cannot). */
function canvasFilterSupported(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const ctx = document.createElement('canvas').getContext('2d')
    return !!ctx && typeof ctx.filter === 'string'
  } catch {
    return false
  }
}

export function ImageEditor({
  src,
  mime,
  aspect,
  fileName = 'image',
  heading = 'Edit photo',
  applyLabel = 'Use this edit',
  footnote,
  busy = false,
  error: outerError,
  maxStageHeight = 360,
  onCancel,
  onApply,
  onSkip,
  skipLabel = 'Use as is',
  onLoadError,
}: {
  /** The picture to edit. Start from the full-resolution file, never a thumbnail. */
  src: string
  /** The source MIME when known. A JPEG stays a JPEG; anything else is written as PNG (keeps transparency). */
  mime?: string | null
  /** Lock the crop to this width / height ratio (a cover, an avatar). Unset = the person picks a frame. */
  aspect?: number
  /** Base name for the produced file. */
  fileName?: string
  heading?: string
  applyLabel?: string
  /** One line under the controls saying what applying does here. */
  footnote?: string
  /** The caller is saving the result (shows the button spinner, freezes the controls). */
  busy?: boolean
  /** A save error from the caller, shown above the buttons. */
  error?: string | null
  maxStageHeight?: number
  onCancel: () => void
  onApply: (result: ImageEditResult) => void | Promise<void>
  /** Offer a third button that uses the picture unedited (the edit-before-upload step). */
  onSkip?: () => void
  skipLabel?: string
  /** The picture could not be decoded here (an old browser, a format canvas cannot read). */
  onLoadError?: () => void
}) {
  const locked = typeof aspect === 'number' && aspect > 0
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [geo, setGeo] = useState<Geometry | null>(null)
  const [adjust, setAdjust] = useState<Adjust>(NO_ADJUST)
  const [stageWidth, setStageWidth] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [encoding, setEncoding] = useState(false)
  const [filterOk] = useState(canvasFilterSupported)

  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const ratioFor = (W: number, H: number, deg: number, frame: CropFrameKey) =>
    locked ? (aspect as number) : frameRatio(frame, W, H, deg)
  const fresh = (W: number, H: number, turns: number, straighten: number, frame: CropFrameKey): Geometry => {
    const d = turns * 90 + straighten
    return { turns, straighten, frame, rect: largestCentered(W, H, d, ratioFor(W, H, d, frame)) }
  }

  // Load as bytes, not as an <img>: a fetched blob decodes into a bitmap that can never taint the canvas,
  // whatever the browser cached for the same url without CORS. A blob: or data: url works the same way.
  useEffect(() => {
    let live = true
    let loaded: ImageBitmap | null = null
    fetch(workshopPhotoSource(src), { mode: 'cors' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => createImageBitmap(b))
      .then((bmp) => {
        if (!live) {
          bmp.close()
          return
        }
        loaded = bmp
        setBitmap(bmp)
        setGeo(fresh(bmp.width, bmp.height, 0, 0, 'free'))
      })
      .catch(() => {
        if (!live) return
        setLoadError(true)
        onLoadError?.()
      })
    return () => {
      live = false
      loaded?.close()
    }
    // One editor per picture: callers key it by `src`, so a new picture (or a new `aspect`) mounts fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  // The stage is as wide as its container gives it.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => setStageWidth(Math.floor(entries[0]?.contentRect.width ?? 0)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const W = bitmap?.width ?? 1
  const H = bitmap?.height ?? 1
  const deg = geo ? geo.turns * 90 + geo.straighten : 0
  const bounds = rotatedBounds(W, H, deg)
  const scale = stageWidth > 0 ? Math.min(stageWidth / bounds.w, maxStageHeight / bounds.h) : 0
  const dispW = Math.round(bounds.w * scale)
  const dispH = Math.round(bounds.h * scale)
  const cssFilter = adjustFilter(adjust)

  // Paint the turned picture into the preview canvas (device-pixel sharp). Colour adjustments preview as
  // a CSS filter on the canvas element, so dragging a slider never repaints the bitmap.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !bitmap || !scale) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(dispW * dpr))
    canvas.height = Math.max(1, Math.round(dispH * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.scale(dpr * scale, dpr * scale)
    ctx.translate(bounds.w / 2, bounds.h / 2)
    ctx.rotate((deg * Math.PI) / 180)
    ctx.drawImage(bitmap, -W / 2, -H / 2)
  }, [bitmap, deg, scale, dispW, dispH, bounds.w, bounds.h, W, H])

  // Drags run on window listeners so a fast release off a small handle still ends the drag.
  const endRef = useRef<(() => void) | null>(null)
  useEffect(() => () => endRef.current?.(), [])

  const working = busy || encoding

  function beginDrag(e: React.PointerEvent, corner: Corner | null) {
    if (!geo || !scale || working) return
    e.preventDefault()
    e.stopPropagation()
    const start = geo
    const startX = e.clientX
    const startY = e.clientY
    const frameRect = stageRef.current?.querySelector('[data-crop-frame]')?.getBoundingClientRect()
    const ratio = locked || start.frame !== 'free' ? ratioFor(W, H, deg, start.frame) : null
    const move = (ev: PointerEvent) => {
      let rect: CropRect
      if (corner && frameRect) {
        const px = (ev.clientX - frameRect.left) / scale - bounds.w / 2
        const py = (ev.clientY - frameRect.top) / scale - bounds.h / 2
        rect = resizeCrop(start.rect, corner, px, py, ratio, W, H, deg)
      } else {
        rect = moveCrop(start.rect, (ev.clientX - startX) / scale, (ev.clientY - startY) / scale, W, H, deg)
      }
      setGeo({ ...start, rect })
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      endRef.current = null
    }
    endRef.current?.()
    endRef.current = end
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  function nudge(e: React.KeyboardEvent) {
    if (!geo || working) return
    const step = (e.shiftKey ? 0.1 : 0.01) * Math.max(bounds.w, bounds.h)
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const v = d[e.key]
    if (!v) return
    e.preventDefault()
    setGeo({ ...geo, rect: moveCrop(geo.rect, v[0], v[1], W, H, deg) })
  }

  async function apply() {
    if (!bitmap || !geo) return
    setError(null)
    setEncoding(true)
    let blob: Blob | null = null
    const type = mime === 'image/jpeg' || mime === 'image/heic' || mime === 'image/heif' ? 'image/jpeg' : 'image/png'
    try {
      const { rect } = geo
      const out = outputSize(rect)
      const canvas = document.createElement('canvas')
      canvas.width = out.width
      canvas.height = out.height
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.imageSmoothingQuality = 'high'
        if (filterOk && cssFilter !== 'none') ctx.filter = cssFilter
        ctx.scale(out.scale, out.scale)
        ctx.translate(rect.w / 2 - rect.cx, rect.h / 2 - rect.cy)
        ctx.rotate((deg * Math.PI) / 180)
        ctx.drawImage(bitmap, -W / 2, -H / 2)
        blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
      }
    } catch {
      blob = null
    }
    setEncoding(false)
    if (!blob) {
      setError('This browser could not save the edit. Nothing was changed.')
      return
    }
    const base = (fileName || 'image').replace(/\.[a-z0-9]+$/i, '')
    const file = new File([blob], `${base}-edit.${type === 'image/jpeg' ? 'jpg' : 'png'}`, { type })
    const adjusted = filterOk && cssFilter !== 'none'
    const note = editNote(locked ? 'free' : geo.frame, geo.turns, geo.straighten) + (adjusted ? ', colour adjusted' : '')
    await onApply({ file, note })
  }

  const ready = !!bitmap && !!geo && scale > 0
  const r = geo?.rect
  const box = r
    ? {
        left: (bounds.w / 2 + r.cx - r.w / 2) * scale,
        top: (bounds.h / 2 + r.cy - r.h / 2) * scale,
        width: r.w * scale,
        height: r.h * scale,
      }
    : null

  const shownError = outerError ?? error

  return (
    <div data-image-editor className="space-y-3">
      <p className="text-body-sm font-semibold text-text">{heading}</p>

      <div ref={stageRef} className="flex min-h-40 w-full items-center justify-center">
        {loadError ? (
          <p className="px-2 text-center text-body-sm text-muted">
            This image could not be opened for editing. Upload it again, then edit the new copy.
          </p>
        ) : !ready ? (
          <div className="h-40 w-full animate-pulse rounded-card bg-surface-elevated" />
        ) : (
          <div
            data-crop-frame
            className="relative select-none overflow-hidden rounded-card"
            style={{ width: dispW, height: dispH, touchAction: 'none' }}
          >
            <canvas
              ref={canvasRef}
              aria-hidden
              className="absolute inset-0 h-full w-full"
              style={cssFilter !== 'none' ? { filter: cssFilter } : undefined}
            />
            {box && (
              <>
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bg-ink/50" style={{ height: box.top }} />
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-ink/50"
                  style={{ height: Math.max(0, dispH - box.top - box.height) }}
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute left-0 bg-ink/50"
                  style={{ top: box.top, height: box.height, width: box.left }}
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute right-0 bg-ink/50"
                  style={{ top: box.top, height: box.height, width: Math.max(0, dispW - box.left - box.width) }}
                />
                <div
                  role="group"
                  tabIndex={0}
                  aria-label="Crop area. Drag or use the arrow keys to move it, drag a corner to resize."
                  onPointerDown={(e) => beginDrag(e, null)}
                  onKeyDown={nudge}
                  className="absolute cursor-move border-2 border-on-ink ring-1 ring-ink/40"
                  style={box}
                >
                  {CORNERS.map((c) => (
                    <div
                      key={c}
                      aria-hidden
                      onPointerDown={(e) => beginDrag(e, c)}
                      className={cn(
                        'absolute h-4 w-4 rounded-pill border-2 border-on-ink bg-primary ring-1 ring-ink/30',
                        CORNER_CLS[c],
                      )}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {ready && geo && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            {!locked && (
              <label className="min-w-40 flex-1">
                <span className="mb-1 block eyebrow text-subtle">Shape</span>
                <Select
                  value={geo.frame}
                  disabled={working}
                  onChange={(e) => setGeo(fresh(W, H, geo.turns, geo.straighten, e.target.value as CropFrameKey))}
                >
                  {CROP_FRAMES.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <IconButton
              label="Rotate left"
              variant="bordered"
              disabled={working}
              onClick={() => setGeo(fresh(W, H, geo.turns - 1, geo.straighten, geo.frame))}
            >
              <RotateCcw className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Rotate right"
              variant="bordered"
              disabled={working}
              onClick={() => setGeo(fresh(W, H, geo.turns + 1, geo.straighten, geo.frame))}
            >
              <RotateCw className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Start over"
              variant="bordered"
              disabled={working}
              onClick={() => {
                setGeo(fresh(W, H, 0, 0, 'free'))
                setAdjust(NO_ADJUST)
              }}
            >
              <Undo2 className="h-4 w-4" />
            </IconButton>
          </div>

          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <RangeField
              label="Straighten"
              value={geo.straighten}
              min={-45}
              max={45}
              step={0.5}
              suffix="°"
              disabled={working}
              onChange={(next) => setGeo(fresh(W, H, geo.turns, next, geo.frame))}
            />
            {filterOk && (
              <>
                <RangeField
                  label="Brightness"
                  value={adjust.brightness}
                  min={50}
                  max={150}
                  step={1}
                  suffix="%"
                  disabled={working}
                  onChange={(next) => setAdjust({ ...adjust, brightness: next })}
                />
                <RangeField
                  label="Contrast"
                  value={adjust.contrast}
                  min={50}
                  max={150}
                  step={1}
                  suffix="%"
                  disabled={working}
                  onChange={(next) => setAdjust({ ...adjust, contrast: next })}
                />
                <RangeField
                  label="Colour"
                  value={adjust.saturation}
                  min={0}
                  max={200}
                  step={1}
                  suffix="%"
                  disabled={working}
                  onChange={(next) => setAdjust({ ...adjust, saturation: next })}
                />
              </>
            )}
          </div>
        </>
      )}

      {footnote && <p className="text-meta text-subtle">{footnote}</p>}
      {shownError && <p className="text-meta text-danger">{shownError}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={working}>
          Cancel
        </Button>
        {onSkip && (
          <Button type="button" variant="secondary" size="sm" onClick={onSkip} disabled={working}>
            {skipLabel}
          </Button>
        )}
        <Button type="button" size="sm" onClick={apply} disabled={!ready} loading={working}>
          {applyLabel}
        </Button>
      </div>
    </div>
  )
}

export default ImageEditor
