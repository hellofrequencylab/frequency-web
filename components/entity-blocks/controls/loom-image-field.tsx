'use client'

import { useState, type ComponentProps } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { LoomPicker } from '@/components/loom/loom-picker'
import { ImageEditButton } from '@/components/image-edit/image-edit-dialog'
import { useLoomEditUpload } from '@/components/image-edit/use-loom-edit-upload'
import { useActiveImageSession } from '@/components/image-edit/use-active-image-session'
import { assetRefUrl, assetValueFromPick, type AssetValue } from '@/lib/library/asset-ref'
import { safeImageSrc } from '@/lib/safe-image-src'
import { capsLabel } from '@/components/ui/caps-label'

// The `<img src>` guard is NOT written here. Every src in the product whose value did not come from
// a source literal goes through the one allowlist in lib/safe-image-src.ts: an anchored regexp
// test, then the same string back, never a parser-normalised rewrite (HYG-142). A second copy in
// this file would be a second thing to get right, and CodeQL flagged this control precisely
// because its private copy returned a relative path verbatim.
//
// Relative paths keep working, deliberately. The preview renders behind `safeValue ? …`, so a value
// this guard refuses shows the "Choose a photo" empty state, and a legitimate photo refused here
// reads to an operator as "my photo vanished".

// THE ONE IMAGE CONTROL for a block's photo field (owner directive: the Loom is the only image picker an
// operator ever sees). It replaces the old "paste a URL, or open a file dialog" pair on every image-bearing
// block field (Zigzag photo, Callout image, Photo hero background, a Features / Cards item photo): the
// operator clicks and the Loom opens, where they browse their library or upload into it.
//
// Compact by design — the block inspector rail is ~300px wide, so this is a small preview tile plus text
// controls, not a full dropzone. Controlled: the parent owns the value and the save.
//
// A pick stores the REFERENCE, not just its URL (ADR-1253): the Loom hands back `{ url, assetId }` for a
// real library row, and the value stored is `{ assetId, url }` so a later edit of that asset re-points every
// document referencing it. sanitizeBlockContent keeps the ref whole (ADR-1245) and every renderer reads it
// through safeImageUrl, so a legacy URL string and a ref render identically.
//
// `scopeKey` locks the Loom to the library being edited (a Space, by id or slug — so a pick FILES INTO that
// Space's own library and a teammate can reuse it). It is UX plumbing only: loomScope / loomImages /
// uploadLoomImage each re-resolve the scope and re-gate it server-side (canEditProfile), so a client that
// names a Space it cannot manage gets an empty, unwritable picker.
//
// Semantic DAWN tokens only, no hex. Voice canon on every visible word (plain, no em dashes).
export function LoomImageField(props: ComponentProps<typeof LoomImageSession>) {
  return <LoomImageSession key={props.scopeKey} {...props} />
}

function LoomImageSession({
  label,
  value,
  scopeKey,
  onChange,
}: {
  label: string
  /** The current image value: a URL string, an AssetRef ({ assetId, url }, ADR-1245), or '' when empty. A
   *  stored ref previews through its cached url, so it never reads to an operator as a missing photo. */
  value: AssetValue
  /** The Loom library to open in: a Space id or slug. Omit for a surface with no Space (the full picker). */
  scopeKey?: string
  /** The chosen image VALUE, or undefined when cleared (the panel deletes an empty key). A pick that
   *  carries a library row stores the AssetRef ({ assetId, url }, ADR-1253); a pick with no row (a house
   *  site icon) stores the bare URL, which every reader still accepts. */
  onChange: (value: AssetValue | undefined) => void
}) {
  const [open, setOpen] = useState(false)
  const active = useActiveImageSession()
  const saveEdit = useLoomEditUpload(scopeKey)
  const lower = label.toLowerCase()
  const safeValue = safeImageSrc(assetRefUrl(value)) ?? ''

  return (
    <div className="space-y-1">
      <span className={capsLabel('block text-2xs font-semibold text-muted')}>{label}</span>

      {safeValue ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`Change ${lower}`}
            className="h-12 w-12 shrink-0 overflow-hidden rounded-control border border-border transition-colors hover:border-primary"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- operator asset URL, not a build asset */}
            <img src={safeValue} alt="" className="h-full w-full object-cover" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-w-0 flex-1 text-left text-2xs font-semibold text-primary-strong hover:underline"
          >
            Change photo
          </button>
          {/* Edit and crop (LIVE-4870): a new Loom copy, stored as a reference like any pick. */}
          <ImageEditButton
            src={safeValue}
            fileName={lower}
            className="shrink-0 px-1.5 py-0.5 text-2xs"
            onEdited={async ({ file }) => {
              if (!active.current) return
              const res = await saveEdit(file)
              if (!active.current) return
              if ('error' in res) return res.error
              onChange(assetValueFromPick({ url: res.url, assetId: res.id, alt: null }))
            }}
          />
          <button
            type="button"
            onClick={() => onChange(undefined)}
            aria-label={`Remove ${lower}`}
            className="shrink-0 rounded p-1 text-subtle transition-colors hover:bg-danger-bg hover:text-danger"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-border px-2 py-2.5 text-2xs font-semibold text-muted transition-colors hover:border-primary hover:text-text"
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden /> Choose a photo
        </button>
      )}

      <LoomPicker
        open={open}
        onClose={() => setOpen(false)}
        onSelectAsset={(pick) => onChange(assetValueFromPick(pick))}
        title={`Choose ${lower}`}
        scopeKey={scopeKey}
        kinds={['image']}
      />
    </div>
  )
}
