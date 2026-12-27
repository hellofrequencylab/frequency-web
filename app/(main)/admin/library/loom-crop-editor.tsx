'use client'

// The Loom crop/rotate editor (HYG-109, ADR-1592). Opened from the asset drawer for a raster still,
// and LOADED LAZILY: loom-grid.tsx reaches this file only through next/dynamic, so its code is fetched
// when an operator presses "Crop and rotate" and never ships with the grid, let alone a member route.
//
// The editing itself is the ONE shared image editor (components/image-edit/image-editor.tsx, LIVE-4870);
// this file only owns the drawer's save path.
//
// ONE SAVE PATH. The redrawn bytes go through prepareImageForUpload (the browser seam every uploader
// uses) and then replaceLibraryAssetFile, which versions the current file with recordVersion BEFORE
// the swap and runs the new bytes through ingest. So a crop keeps the asset id and every reference,
// strips metadata like any upload, and rolls back from the Versions list like any replace. Do not
// give this editor a storage write of its own.

import { useState, useTransition } from 'react'
import { ImageEditor } from '@/components/image-edit/image-editor'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { replaceLibraryAssetFile } from './replace-actions'

export default function LoomCropEditor({
  assetId,
  url,
  mime,
  slug,
  onCancel,
  onSaved,
}: {
  assetId: string
  /** The master file url (never a rendition: the edit must start from full resolution). */
  url: string
  mime: string | null
  slug: string
  onCancel: () => void
  onSaved: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [saving, startSave] = useTransition()

  return (
    <div data-loom-crop-editor className="rounded-card border border-border bg-surface-elevated/50 p-3">
      <ImageEditor
        key={url}
        src={url}
        mime={mime}
        fileName={slug || 'image'}
        heading="Crop and rotate"
        applyLabel="Save edit"
        footnote="Saves over this asset and keeps every place it is used. The current file is kept as a version you can restore."
        maxStageHeight={320}
        busy={saving}
        error={error}
        onCancel={onCancel}
        onApply={({ file, note }) =>
          startSave(async () => {
            setError(null)
            const prepared = await prepareImageForUpload(file)
            if ('error' in prepared) {
              setError(prepared.error)
              return
            }
            const fd = new FormData()
            fd.append('file', prepared.file)
            fd.append('note', note)
            const res = await replaceLibraryAssetFile(assetId, fd)
            if ('error' in res) {
              setError(res.error)
              return
            }
            onSaved()
          })
        }
      />
    </div>
  )
}
