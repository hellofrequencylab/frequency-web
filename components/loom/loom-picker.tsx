'use client'

// The universal Loom image picker popup (one popup for every image upload). It opens on the caller's
// PERSONAL Loom ("My uploads" = everything they ever uploaded, in any context) and lets them switch to
// any Space they run (a per-space category of that Space's shared assets). Within a scope they can
// browse Images, Elements (AI-created), or filter by Tag; upload new images (click-multi OR drag and
// drop) into the current scope; and pick one, which returns its URL to the caller.
//
// Presentational shell over the gated server actions in lib/loom/picker-actions.ts — every read/write
// re-authorizes server-side, and uploads run service-role (so they never hit the browser-session RLS
// trap). Drop it in anywhere: it resolves the caller's scopes itself, so the host needs no config.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLoomPickerActions } from './picker-actions-context'
import { renditionUrl } from '@/lib/library/rendition-url'
import { Dialog } from '@/components/ui/dialog'
import {
  Upload, Loader2, ImageIcon, Pencil, Sparkles, Tag as TagIcon, Building2, User, Check, X, Search, Shapes, Lock, Radio,
} from 'lucide-react'
import { loomScopes, loomScope as loomScopeAction, loomImages, uploadLoomImage, type LoomScope, type LoomPickerConfig } from '@/lib/loom/picker-actions'
// The Icons view fetches from GET /api/site-icons rather than calling a server action. A server
// action is imported by this CLIENT module, so it would drag the ~6.9MB @iconify-json collections
// into every serverless function that can open this popup: 337 of them, 2.3GB (ADR-1002 follow-up,
// docs/DEPLOY-SAFETY.md rule 2). The cost is one round-trip the first time the tab opens, covered
// by the skeleton grid below.
import { fetchSiteIcons, type SiteIcon } from '@/lib/loom/site-icons-client'
import { looksLikeImage } from '@/lib/library/upload-kinds'
import { prepareImageForUpload, SERVER_MAX_BYTES } from '@/lib/library/image-shrink'
import { appendImageDescriptor, describeImage } from '@/lib/library/image-describe'
import type { LoomPickAsset } from '@/lib/library/store'
import { Input } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { capsLabel } from '@/components/ui/caps-label'
import { Button } from '@/components/ui/button'

// Fallback config until the resolved one loads (matches the registry defaults). The real config comes
// from the element_settings master (role-gated), resolved server-side by loomScopes().
const FALLBACK_CONFIG: LoomPickerConfig = {
  tabs: { images: true, icons: true, elements: true, tags: true, spaces: true, airwaves: true },
  defaultScope: 'mine',
}

// Airwaves in every Loom (LIVE-2683): the Recordings tab, loaded only when it opens so an image picker
// never pays for the upload client.
// React.lazy, not next/dynamic: node probes load this module outside Next (BLD-214E).
const LoomRecordingsView = lazy(() => import('./loom-recordings-view'))
// The one image editor (LIVE-4870): every image in the picker can be cropped, turned and adjusted before
// it is used. Loaded only when someone presses Edit on a tile.
const ImageEditor = lazy(() => import('@/components/image-edit/image-editor'))

type View = 'images' | 'icons' | 'elements' | 'tags' | 'recordings'

// The library_assets `kind`s each browse view pulls. Purpose-scoping intersects a caller's `kinds`
// with these, so a photo picker never surfaces icons/audio and a logo picker can offer both.
// The display guard also covers local upload previews and custom asset providers.
function gridOptions(view: View) {
  return { generatedOnly: view === 'elements', includeSiteIcons: view === 'icons' }
}

const KINDS_FOR_VIEW: Record<'images' | 'icons' | 'elements', string[]> = {
  images: ['image'],
  icons: ['icon'],
  elements: ['image', 'element'],
}

/** What an asset-aware pick hands the caller: the URL plus its library reference when one exists. */
export type LoomAssetPick = { url: string; assetId?: string; alt?: string | null }

type LoomPickerProps = {
  open: boolean
  onClose: () => void
  /** Single-select: called with the chosen image's public URL; the picker closes itself after. */
  onSelect?: (url: string) => void
  /** Multi-select (with `multiple`): called with all chosen URLs when the user confirms. */
  onSelectMany?: (urls: string[]) => void
  /** Single-select WITH the reference (ADR-1130): the URL plus, for a real library row, its
   *  `assetId` — so the caller can store an AssetRef ({ assetId, url }) instead of a bare URL.
   *  Fires alongside `onSelect`; a house site icon (no catalog row) arrives without an id. */
  onSelectAsset?: (pick: LoomAssetPick) => void
  /** Multi-select twin of `onSelectAsset`; fires alongside `onSelectMany` on confirm. */
  onSelectManyAssets?: (picks: LoomAssetPick[]) => void
  /** Let the user pick several images at once (a confirm bar replaces click-to-close). For galleries. */
  multiple?: boolean
  title?: string
  /** Lock the picker to ONE Loom scope ('mine' or a Space id) — the context being edited. When set, the
   *  left-rail scope switcher is hidden and only this scope's images/tags load (still authorized +
   *  fail-safe server-side). Undefined = the full multi-scope picker (My uploads + every operated Space). */
  scopeKey?: string
  /** PURPOSE scoping — the asset families relevant to the surface that opened the picker. A profile
   *  photo passes ['image'] (no Icons view); a logo passes ['image','icon']; an Airwaves field
   *  ['audio','video']. Undefined = the full asset manager (every family the config allows). Each browse
   *  view is only offered when the purpose includes its family, so a popup shows only relevant assets. */
  kinds?: string[]
  /** Lock the editor's crop to this width / height ratio (a 16:9 cover, a square avatar). Unset = the
   *  person picks a shape. Only the Edit step reads it; picking an unedited image is never forced. */
  aspect?: number
}

export function LoomPicker(props: LoomPickerProps) {
  return <PickerSession key={props.scopeKey === undefined ? 'browse' : 'locked:' + props.scopeKey} {...props} />
}

function PickerSession(props: LoomPickerProps) {
  // Reopen the same search, never the previous basket, thumbnails or pending crop.
  const [query, setQuery] = useState('')
  return props.open ? <OpenLoomPicker {...props} query={query} setQuery={setQuery} /> : null
}

function OpenLoomPicker({
  open,
  onClose,
  onSelect,
  onSelectMany,
  onSelectAsset,
  onSelectManyAssets,
  multiple = false,
  title = 'Choose an image',
  scopeKey,
  kinds,
  aspect,
  query,
  setQuery,
}: LoomPickerProps & { query: string; setQuery: (value: string) => void }) {
  const scopedActions = useLoomPickerActions()
  const scopeAction = scopedActions?.scope ?? loomScopeAction
  const scopesAction = scopedActions?.scopes ?? loomScopes
  const imagesAction = scopedActions?.images ?? loomImages
  const uploadAction = scopedActions?.upload ?? uploadLoomImage
  const [scopes, setScopes] = useState<LoomScope[]>([])
  const [config, setConfig] = useState<LoomPickerConfig>(FALLBACK_CONFIG)
  const [selectedScope, setScope] = useState('mine')
  const scope = scopeKey ?? selectedScope
  const [view, setView] = useState<View>('images')
  const [tag, setTag] = useState<string | null>(null)
  const [assets, setAssets] = useState<LoomPickAsset[]>([])
  const [siteIcons, setSiteIcons] = useState<SiteIcon[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [retry, setRetry] = useState(0)
  // The last look in the library failed. Said in place of the grid, so it never reads as an empty library (LIVE-4818).
  const [notLoaded, setNotLoaded] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [selected, setSelected] = useState<LoomAssetPick[]>([])
  const interacted = useRef(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  // The tile being edited (LIVE-4870). While set, the editor takes over the main pane.
  const [editing, setEditing] = useState<{ url: string; title: string } | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Clear the multi-select basket on every close path, so the next open starts empty (no
  // setState-in-effect: reset here, at the close, instead).
  const close = () => { active.current = false; setSelected([]); setEditing(null); setEditError(null); onClose() }

  // Resolve scope(s) + the role-gated config once per open. setState lands inside the async callback
  // (not synchronously in the effect body), so it honors the no-setState-in-effect rule.
  //   - scopeKey set  → lock to that ONE authorized scope (no left-rail switcher, no operated-space list).
  //   - scopeKey unset → the full multi-scope picker (My uploads + every operated Space).
  useEffect(() => {
    if (!open) return
    let live = true
    if (scopeKey) {
      scopeAction(scopeKey)
        .then((r) => {
          if (!live) return
          setScopes(r.scope ? [r.scope] : [])
          setConfig(r.config)
        })
        .catch(() => {})
    } else {
      scopesAction()
        .then((r) => {
          if (!live) return
          setScopes(r.scopes)
          setConfig(r.config)
          // Honor the configured default scope: open on the first Space when set to 'space'.
          if (r.config.defaultScope === 'space') {
            const firstSpace = r.scopes.find((s) => s.kind === 'space')
            if (firstSpace && !interacted.current) setScope(firstSpace.key)
          }
        })
        .catch(() => {})
    }
    return () => { live = false }
  }, [open, scopeKey, scopeAction, scopesAction])

  // Which browse views this popup offers = the role-gated config INTERSECTED with the caller's purpose
  // (`kinds`). No purpose = the full asset manager (every family the config allows).
  const wants = (fam: string) => !kinds || kinds.length === 0 || kinds.includes(fam)
  const showImages = config.tabs.images && wants('image')
  const showIcons = config.tabs.icons && wants('icon')
  const showElements = config.tabs.elements && (wants('image') || wants('element'))
  const showTags = config.tabs.tags && (showImages || showIcons)
  // Recordings show in every Loom (owner 2026-12-02: "Airwaves in everyone's loom"), so a recording can
  // be uploaded and its link copied from wherever the Loom opens. Picking one is offered only to a
  // surface that takes audio or video; an image field never receives a recording.
  const recordingsPickable = !!kinds && (kinds.includes('audio') || kinds.includes('video'))
  const showRecordings = config.tabs.airwaves
  const availableViews: View[] = [
    ...(showImages ? ['images' as const] : []),
    ...(showIcons ? ['icons' as const] : []),
    ...(showElements ? ['elements' as const] : []),
    ...(showTags ? ['tags' as const] : []),
    ...(showRecordings ? ['recordings' as const] : []),
  ]
  // The view actually shown: the user's selection when it is still offered, else the first available
  // one. Derived (not stored), so a narrowed purpose never needs a setState-in-effect to correct it.
  const activeView: View = availableViews.includes(view) ? view : (availableViews[0] ?? 'images')

  const grid = gridOptions(activeView)
  const visibleAssets = grid.generatedOnly ? assets.filter((asset) => asset.generated) : assets

  // The grid's tiles, normalized across sources. The Icons view appends the house SITE icons (SVG data
  // URLs) after any uploaded icons; every other view is just its assets. `contain` = pad + object-contain
  // (glyphs), else object-cover (photos). Value is what gets picked/stored (a URL or a data URL).
  // `assetId` rides only on real library rows (an AssetRef the caller can store, ADR-1130);
  // a house SITE icon is a data URL with no catalog row, so it stays reference-less.
  const tiles: { key: string; value: string; label: string; src: string; contain: boolean; generated: boolean; shared?: boolean; assetId?: string; alt?: string | null; locked?: boolean }[] = [
    // `value` is the MASTER and is what a pick stores (ADR-1130); `src` is a display-only
    // rendition, so a 3-across grid of tiles stops pulling multi-megabyte originals (PROG-D3).
    // A PROTECTED row arrives with a signed proof as its url (LIVE-580): it is shown, `locked`, and
    // never picked, so no page ever stores a protected asset or a URL that expires.
    ...visibleAssets.map((a) => ({ key: a.id, value: a.url, label: a.title, src: renditionUrl(a.url, 'grid'), contain: a.kind === 'icon', generated: a.generated, shared: a.ownedByViewer === false, assetId: a.id, alt: a.alt, locked: a.isProtected })),
    ...(grid.includeSiteIcons
      ? siteIcons.map((s) => ({ key: `site:${s.name}`, value: s.dataUrl, label: s.label, src: s.dataUrl, contain: true, generated: false }))
      : []),
  ]

  // One request per browse state. Only typing waits: moving between libraries, tabs or tags
  // consumes the current query immediately and cancels any search from the previous view.
  const request = useMemo(
    () => ({ open, scope, view: activeView, tag, query, retry, imagesAction }),
    [open, scope, activeView, tag, query, retry, imagesAction],
  )
  const previous = useRef<typeof request | null>(null)
  const [loaded, setLoaded] = useState<typeof request | null>(null)
  const loading = loaded !== request
  useEffect(() => {
    const prev = previous.current
    previous.current = request
    if (!request.open || request.view === 'recordings') return

    const typing = prev?.open && prev.scope === request.scope && prev.view === request.view
      && prev.tag === request.tag && prev.query !== request.query
    let live = true
    async function load() {
      const opts = request
      const { scope, view, tag, query, imagesAction } = opts
      const viewKinds = view === 'icons' ? KINDS_FOR_VIEW.icons
        : view === 'elements' ? KINDS_FOR_VIEW.elements
        : KINDS_FOR_VIEW.images
      // Icons include both uploaded icons and the house library.
      const [res, site] = await Promise.all([
        imagesAction(scope, {
          q: query || undefined,
          tag: tag || undefined,
          kinds: viewKinds,
          generatedOnly: opts.view === 'elements',
          shared: 'with',
        }),
        view === 'icons' ? fetchSiteIcons(query, 60) : Promise.resolve([] as SiteIcon[]),
      ]).catch(() => [null, []] as const)
      // Server actions may finish out of order. Neither stale tiles nor a stale error may
      // replace the active library, and a slow old request cannot hold its spinner open.
      if (!live) return
      setError(null)
      setNotLoaded(!res)
      setAssets(res?.assets ?? [])
      setTags(res?.tags ?? [])
      setSiteIcons([...site])
      setLoaded(request)
    }
    const timer = typing ? setTimeout(load, 300) : undefined
    if (!typing) void load()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [request])

  const doUpload = useCallback(
    async (files: File[]): Promise<{ url: string; id: string } | null> => {
      interacted.current = true
      // Accept by MIME OR by image extension: iPhone .heic photos often arrive with a blank File.type,
      // and dropping them here made the uploader silently do nothing. If some files are not images, say so.
      const images = files.filter((f) => looksLikeImage(f.type, f.name))
      if (images.length === 0) {
        if (files.length > 0) setError('Choose an image file (JPEG, PNG, GIF, WebP, HEIC, AVIF, or SVG).')
        return null
      }
      setError(null)
      setUploading(true)
      let firstUrl: string | null = null
      let first: { url: string; id: string } | null = null
      let threw = false
      let skipped = 0
      try {
        for (const raw of images) {
          // Prep in the browser first: an iPhone HEIC is converted to JPEG (a raw HEIC would store fine
          // but render as a broken tile in every browser but Safari — including this grid and the
          // crop/focus preview), then a big photo is downscaled so it fits under Vercel's ~4.5 MB
          // serverless body limit (over it, the platform REJECTS the request as a thrown server action,
          // which previously left the spinner turning forever). A HEIC this browser cannot convert gets
          // an inline message instead of a broken upload.
          const prepared = await prepareImageForUpload(raw)
          if ('error' in prepared) { setError(prepared.error); continue }
          const file = prepared.file
          if (file.size > SERVER_MAX_BYTES) { skipped++; continue }
          const fd = new FormData()
          fd.append('file', file)
          // The BROWSER half of ingest (PROG-D1): a blurhash placeholder, the dominant colours and the
          // true pre-downscale dimensions. Computed here because it needs decoded pixels, and this
          // browser has already decoded the file — doing it server-side would mean `sharp` in a seam
          // that fans out across the route table. Best-effort: `describeImage` returns null rather than
          // throwing, and `appendImageDescriptor` then adds nothing.
          appendImageDescriptor(fd, await describeImage(raw))
          // WRAP the server action: a rejection (framework body-limit, transient network error) must show
          // an inline message and let the loop continue — never escape and hang the "Uploading…" spinner.
          let res: Awaited<ReturnType<typeof uploadLoomImage>>
          try {
            res = await uploadAction(scope, fd)
          } catch {
            threw = true
            continue
          }
          if ('error' in res) { setError(res.error); continue }
          if (!firstUrl) {
            firstUrl = res.url
            first = { url: res.url, id: res.id }
          }
          setAssets((prev) => [
            { id: res.id, title: file.name, url: res.url, alt: null, kind: 'image', generated: false, tags: [], category: null, isProtected: false },
            ...prev.filter((a) => a.id !== res.id),
          ])
        }
      } finally {
        // ALWAYS clear the spinner, whatever happened above.
        setUploading(false)
      }
      if (skipped > 0) {
        setError(`${skipped} image${skipped === 1 ? ' is' : 's are'} too large to upload (over 4 MB and could not be resized here). Save it as a JPEG or a smaller version and try again.`)
      } else if (threw && !firstUrl) {
        setError('That upload did not go through. Try again in a moment.')
      }
      return first
    },
    [scope, uploadAction],
  )

  if (!open) return null

  const pick = (url: string, assetId?: string, alt?: string | null) => {
    if (multiple) {
      interacted.current = true
      const choice = assetId ? { url, assetId, alt: alt ?? null } : { url, alt: alt ?? null }
      setSelected((prev) => prev.some((p) => p.url === url) ? prev.filter((p) => p.url !== url) : [...prev, choice])
      return
    }
    onSelect?.(url)
    // The ASSET pick (ADR-1130): the same choice with its reference attached, so a caller
    // can store { assetId, url } instead of memorising the URL. A site icon has no row and
    // arrives reference-less; the caller's assetRefUrl read treats both alike.
    onSelectAsset?.(assetId ? { url, assetId, alt: alt ?? null } : { url, alt: alt ?? null })
    close()
  }
  // Save an edit as a NEW image in the current scope (the original stays untouched, so every page that
  // already uses it keeps it), then use the new one as if it had been clicked.
  const saveEdit = async (file: File) => {
    setEditError(null)
    setEditSaving(true)
    let made: { url: string; id: string } | null = null
    try {
      made = await doUpload([file])
    } finally {
      setEditSaving(false)
    }
    if (!active.current) return
    if (!made) {
      setEditError('That edit did not save. Try again in a moment.')
      return
    }
    const { url: madeUrl, id: madeId } = made
    setEditing(null)
    if (multiple) {
      setSelected((prev) => {
        const copy = { url: madeUrl, assetId: madeId, alt: null }
        const original = prev.findIndex((p) => p.url === editing?.url)
        if (original === -1) return prev.some((p) => p.url === madeUrl) ? prev : [...prev, copy]
        return prev.flatMap((p, i) => i === original ? [copy] : p.url === madeUrl ? [] : [p])
      })
      return
    }
    pick(madeUrl, madeId, null)
  }
  const confirmMany = () => {
    if (selected.length) {
      // A search can remove a chosen tile from the grid. Keep its reference with the pick.
      onSelectMany?.(selected.map((pick) => pick.url))
      onSelectManyAssets?.(selected)
    }
    close()
  }
  // Auto width + no-shrink on mobile (the rail is a horizontal scroll strip there); full-width vertical
  // buttons on sm+ (the rail is a left column).
  const rail = 'flex w-auto shrink-0 items-center gap-2 whitespace-nowrap rounded-control px-2.5 py-2 text-left text-body-sm transition-colors sm:w-full'
  const railOn = 'bg-primary-bg text-primary-strong font-semibold'
  const railOff = 'text-muted hover:bg-surface-elevated hover:text-text'

  return (
    <Dialog open={open} onClose={close} ariaLabel={title} align="sheet" className="sm:max-w-4xl">
      {/* Full screen on mobile (a boxed center card left the grid ~150px wide and cramped); a centered
          card at sm+. */}
      <div className="flex h-full max-h-none flex-col overflow-hidden bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:h-auto sm:max-h-[85vh] sm:rounded-card sm:border sm:border-border sm:pt-0 sm:pb-0 sm:shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-body font-bold text-text">{title}</h2>
          <button type="button" onClick={close} aria-label="Close" className="rounded-control p-1 text-subtle hover:bg-surface-elevated hover:text-text">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left rail on sm+, a horizontal scroll strip on mobile (a fixed 192px rail ate half a phone
              screen and squeezed the grid). */}
          <aside className="flex shrink-0 gap-3 overflow-x-auto border-b border-border p-3 sm:w-48 sm:flex-col sm:gap-0 sm:space-y-3 sm:overflow-x-visible sm:overflow-y-auto sm:border-b-0 sm:border-r">
            <div className="flex shrink-0 gap-1 sm:block sm:space-y-0.5">
              <p className={capsLabel('hidden px-2.5 pb-1 text-2xs font-semibold text-muted sm:block')}>Browse</p>
              {showImages && (
                <button type="button" onClick={() => { setView('images'); setTag(null) }} className={`${rail} ${activeView === 'images' && !tag ? railOn : railOff}`}>
                  <ImageIcon className="h-4 w-4 shrink-0" /> Images
                </button>
              )}
              {showIcons && (
                <button type="button" onClick={() => { setView('icons'); setTag(null) }} className={`${rail} ${activeView === 'icons' ? railOn : railOff}`}>
                  <Shapes className="h-4 w-4 shrink-0" /> Icons
                </button>
              )}
              {showElements && (
                <button type="button" onClick={() => { setView('elements'); setTag(null) }} className={`${rail} ${activeView === 'elements' ? railOn : railOff}`}>
                  <Sparkles className="h-4 w-4 shrink-0" /> Elements
                </button>
              )}
              {showTags && (
                <button type="button" onClick={() => setView('tags')} className={`${rail} ${activeView === 'tags' ? railOn : railOff}`}>
                  <TagIcon className="h-4 w-4 shrink-0" /> Tags
                </button>
              )}
              {showRecordings && (
                <button type="button" onClick={() => { setView('recordings'); setTag(null) }} className={`${rail} ${activeView === 'recordings' ? railOn : railOff}`}>
                  <Radio className="h-4 w-4 shrink-0" /> Recordings
                </button>
              )}
            </div>

            {/* Scope switcher — only in the multi-scope picker. When locked to a single scopeKey, the
                caller has already chosen the context, so no switcher renders. */}
            {!scopeKey && config.tabs.spaces && (
            <div className="flex shrink-0 gap-1 sm:block sm:space-y-0.5">
              <p className={capsLabel('hidden px-2.5 pb-1 text-2xs font-semibold text-muted sm:block')}>Library</p>
              {scopes.map((s) => {
                const on = s.key === scope
                const Icon = s.kind === 'mine' ? User : Building2
                return (
                  <button
                    key={s.key}
                    type="button"
                    disabled={uploading || !!editing}
                    onClick={() => { interacted.current = true; if (!on) setSelected([]); setScope(s.key); setTag(null); if (activeView === 'tags') setView('images') }}
                    className={`${rail} ${on ? railOn : railOff}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    {on && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                )
              })}
            </div>
            )}
          </aside>

          {editing ? (
            <div data-loom-edit className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
              <Suspense fallback={<div className="h-56 w-full animate-pulse rounded-card bg-surface-elevated" />}>
                <ImageEditor
                  key={`${editing.url}|${aspect ?? ''}`}
                  src={editing.url}
                  aspect={aspect}
                  fileName={editing.title}
                  applyLabel={multiple ? 'Save and select' : 'Save and use'}
                  footnote="Saves a new copy in this Loom. The original stays as it is, everywhere it is used."
                  busy={editSaving}
                  error={editError}
                  onCancel={() => { setEditing(null); setEditError(null) }}
                  onApply={({ file }) => saveEdit(file)}
                />
              </Suspense>
            </div>
          ) : activeView === 'recordings' ? (
            <Suspense fallback={<div className="flex flex-1 items-center justify-center p-6"><Loader2 className="h-4 w-4 animate-spin text-subtle" aria-hidden /></div>}>
              <LoomRecordingsView
                key={scope}
                scope={scope}
                pickable={recordingsPickable}
                onPick={(rec) => pick(rec.url, rec.assetId, null)}
              />
            </Suspense>
          ) : (
          /* Main: upload box + grid (or tag list). min-h-0 so the grid body's own overflow-y-auto scrolls
              inside the full-height mobile sheet instead of overflowing the clipped card. */
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Upload box (click-multi + drag & drop) */}
            <div className="border-b border-border p-3">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); void doUpload(Array.from(e.dataTransfer.files)) }}
                className={`flex items-center justify-center gap-2 rounded-card border border-dashed px-4 py-3 text-body-sm transition-colors ${dragging ? 'border-primary bg-primary-bg/40 text-primary-strong' : 'border-border text-muted'}`}
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                <span>
                  {uploading ? 'Uploading…' : 'Drag images here, or '}
                  {!uploading && (
                    <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-primary-strong underline-offset-2 hover:underline">
                      upload images
                    </button>
                  )}
                </span>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => { void doUpload(Array.from(e.target.files ?? [])); e.target.value = '' }}
                />
              </div>
              {/* Search within the scope */}
              <div className="mt-2 flex items-center gap-2 rounded-control border border-border px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 shrink-0 text-subtle" />
                <Input
                  variant="seamless"
                  aria-label="Search this library"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search this library"
                  className="min-w-0 flex-1 text-body-sm text-text"
                />
              </div>
              {error && <p className="mt-2 text-2xs text-danger">{error}</p>}
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {notLoaded && !loading && tiles.length === 0 ? (
                <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                  <p className="text-body-sm text-muted">This library did not load. Your images are still there.</p>
                  <Button variant="secondary" size="sm" onClick={() => setRetry((value) => value + 1)}>
                    Try again
                  </Button>
                </div>
              ) : activeView === 'tags' && !loading ? (
                <div>
                  {tags.length === 0 ? (
                    <p className="py-8 text-center text-body-sm text-subtle">No tags yet in this library.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => { setTag(t); setView('images') }}
                          className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface px-2.5 py-1 text-meta font-medium text-muted transition-colors hover:border-primary/50 hover:text-text"
                        >
                          <TagIcon className="h-3 w-3" /> {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {tag && (
                    <div className="mb-2 flex items-center gap-2 text-meta text-muted">
                      <span className="inline-flex items-center gap-1 rounded-pill bg-primary-bg px-2 py-0.5 font-medium text-primary-strong">
                        <TagIcon className="h-3 w-3" /> {tag}
                      </span>
                      <button type="button" onClick={() => setTag(null)} className="text-subtle hover:text-text">Clear</button>
                    </div>
                  )}
                  {activeView === 'elements' && (
                    <p className="mb-2 text-2xs text-muted">Elements are the images in this library that were made with AI.</p>
                  )}
                  {activeView === 'icons' && (
                    <p className="mb-2 text-2xs text-muted">Site icons plus any you upload. Search by name, or drop a new icon above.</p>
                  )}
                  {loading ? (
                    // The loading state is the SHAPE of the grid, not a spinner in the middle of an
                    // empty pane (docs/INTERACTION-STATES.md §1). It matters more here since the
                    // Icons tab moved behind GET /api/site-icons and now pays a round-trip on first
                    // open: a skeleton says "twelve tiles are coming", a spinner says only "wait".
                    // `aria-busy` goes on the REGION because a Skeleton is aria-hidden and cannot
                    // announce itself; the visually hidden line is what a screen reader actually gets.
                    <div aria-busy="true">
                      <p className="sr-only" role="status">
                        {activeView === 'icons' ? 'Finding icons' : 'Loading images'}
                      </p>
                      <ul className="grid grid-cols-3 gap-2 md:grid-cols-4">
                        {Array.from({ length: 12 }, (_, i) => (
                          <li key={i}>
                            <Skeleton className="aspect-square w-full rounded-control" />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : tiles.length === 0 ? (
                    <p className="py-10 text-center text-body-sm text-subtle">
                      {activeView === 'elements' ? 'No AI-created images here yet.'
                        : activeView === 'icons' ? 'No icons here yet. Upload one above, or search the site icons.'
                        : 'Nothing here yet. Upload an image to get started.'}
                    </p>
                  ) : (
                    <ul className="grid grid-cols-3 gap-2 md:grid-cols-4">
                      {tiles.map((t) => {
                        const on = multiple && selected.some((p) => p.url === t.value)
                        // Editable = a raster photo the viewer may use (not an icon, not a protected proof).
                        const editable = !t.locked && !t.contain && !t.value.startsWith('data:') && !/\.svg(\?|$)/i.test(t.value)
                        return (
                          <li key={t.key} className="relative">
                            <button
                              type="button"
                              onClick={() => { if (!t.locked) pick(t.value, t.assetId, t.alt) }}
                              disabled={t.locked}
                              title={t.locked ? `${t.label}. Protected, so it can't go on a page.` : t.label}
                              aria-pressed={multiple ? on : undefined}
                              className={`group relative block aspect-square w-full overflow-hidden rounded-lg border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed ${t.contain ? 'bg-surface' : 'bg-canvas'} ${on ? 'border-primary ring-2 ring-primary' : t.locked ? 'border-border' : 'border-border hover:border-primary'}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element -- Loom asset URL or an inline SVG data URL, not a configured next/image domain */}
                              <img src={t.src} alt={t.label} loading="lazy" className={`h-full w-full ${t.contain ? 'object-contain p-3' : 'object-cover'}`} />
                              {t.generated && (
                                <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded-pill bg-canvas/90 px-1.5 py-0.5 text-2xs font-semibold text-primary-strong lift-1">
                                  <Sparkles className="h-2.5 w-2.5" /> AI
                                </span>
                              )}
                              {t.shared && (
                                <span className="absolute bottom-1 left-1 rounded-pill bg-canvas/90 px-1.5 py-0.5 text-2xs font-semibold text-muted lift-1">
                                  Frequency
                                </span>
                              )}
                              {t.locked && (
                                <span data-loom-proof className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-pill bg-canvas/90 px-1.5 py-0.5 text-2xs font-semibold text-muted lift-1">
                                  <Lock className="h-2.5 w-2.5" aria-hidden /> Protected
                                </span>
                              )}
                              {on && (
                                <span className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-pill bg-primary text-on-primary lift-1">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </button>
                            {editable && (
                              <button
                                type="button"
                                data-loom-edit-tile
                                onClick={() => { interacted.current = true; setEditError(null); setEditing({ url: t.value, title: t.label }) }}
                                aria-label={`Edit and crop ${t.label}`}
                                title="Edit and crop"
                                className="absolute bottom-1 right-1 inline-flex min-h-7 items-center gap-1 rounded-pill bg-canvas/90 px-2 text-2xs font-semibold text-muted lift-1 transition-colors hover:text-text focus-visible:ring-2 focus-visible:ring-primary/50"
                              >
                                <Pencil className="h-3 w-3" aria-hidden />
                                Edit
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
          )}
        </div>

        {/* Multi-select confirm bar */}
        {multiple && (
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
            <span className="text-body-sm text-muted">{selected.length} selected</span>
            <Button
              type="button"
              onClick={confirmMany}
              disabled={selected.length === 0 || !!editing || uploading}
              size="md"
            >
              <Check className="h-3.5 w-3.5" /> Add {selected.length > 0 ? selected.length : ''}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
