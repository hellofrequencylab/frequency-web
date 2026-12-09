'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ProductCover } from '@/components/marketplace/product-cover'
import type { MarketGroup, ProductStatus } from '@/lib/commerce/types'
import {
  CATALOG_SORT_LABEL,
  CATALOG_TYPE_LABEL,
  catalogHref,
  type CatalogQuery,
  type CatalogSort,
  type CatalogTypeFilter,
} from '@/lib/commerce/catalog-view'
import { bulkSpaceCatalogAction, type CatalogBulkOp } from './shop-actions'

// THE CATALOG LIST (LIVE-3293). The client half of the Catalog tab: the search/type/sort toolbar (all in
// the URL, so the server renders the view), the row cards from the Shop Console design (each with its own
// Status select and In the Market switch), and the select-many bulk bar. Shopify's product index, Square's item library and Etsy's listings manager all
// share this shape: find and change many here, edit one on its own page. No em or en dashes.

export interface CatalogRow {
  id: string
  title: string
  image: string | null
  group: MarketGroup
  typeLabel: string
  priceLabel: string
  detail: string
  status: ProductStatus
  statusLabel: string
  marketPublished: boolean
  where: string
  isPublic: boolean
  gap: string | null
  /** The editor page, or null when the item is edited elsewhere (a Journey). */
  editHref: string | null
}

const BULK: { op: CatalogBulkOp; label: string }[] = [
  { op: 'publish', label: 'Publish' },
  { op: 'hide', label: 'Hide' },
  { op: 'market_on', label: 'Add to Market' },
  { op: 'market_off', label: 'Remove from Market' },
  { op: 'archive', label: 'Archive' },
]

function Thumb({ row, size }: { row: CatalogRow; size: 'sm' | 'md' }) {
  return (
    <span
      className={`relative block shrink-0 overflow-hidden rounded-control bg-surface-elevated ${size === 'md' ? 'h-16 w-16' : 'h-12 w-12'}`}
    >
      <ProductCover image={row.image} group={row.group} sizes="64px" />
    </span>
  )
}

export function CatalogToolbar({ base, query }: { base: string; query: CatalogQuery }) {
  const router = useRouter()
  const pathname = usePathname()
  const [q, setQ] = useState(query.q)
  const first = useRef(true)

  // Search as you type, debounced, replacing the URL so Back is not flooded with keystrokes.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => router.replace(catalogHref(base, query, { q: q.trim() }), { scroll: false }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <div data-catalog-toolbar className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Search items</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name or tag"
          className="pl-9"
          aria-label="Search items"
        />
      </label>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
        <Select
          aria-label="Type"
          tone={query.type !== 'all' ? 'active' : 'default'}
          value={query.type}
          onChange={(e) => router.replace(catalogHref(pathname ?? base, query, { type: e.target.value as CatalogTypeFilter }), { scroll: false })}
          options={(Object.keys(CATALOG_TYPE_LABEL) as CatalogTypeFilter[]).map((t) => ({ value: t, label: CATALOG_TYPE_LABEL[t] }))}
        />
        <Select
          aria-label="Sort"
          value={query.sort}
          onChange={(e) => router.replace(catalogHref(pathname ?? base, query, { sort: e.target.value as CatalogSort }), { scroll: false })}
          options={(Object.keys(CATALOG_SORT_LABEL) as CatalogSort[]).map((s) => ({ value: s, label: CATALOG_SORT_LABEL[s] }))}
        />
      </div>
    </div>
  )
}

export function CatalogList({ slug, rows, readOnly }: { slug: string; rows: CatalogRow[]; readOnly: boolean }) {
  const router = useRouter()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [busyRow, setBusyRow] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // A selection only ever holds ids that are on screen (a filter change drops the rest).
  const visible = useMemo(() => new Set(rows.map((r) => r.id)), [rows])
  const picked = [...selected].filter((id) => visible.has(id))
  const allPicked = rows.length > 0 && picked.length === rows.length

  function toggle(id: string) {
    setConfirmDelete(false)
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setConfirmDelete(false)
    setSelected(allPicked ? new Set() : new Set(rows.map((r) => r.id)))
  }
  function run(op: CatalogBulkOp) {
    const ids = picked
    startTransition(async () => {
      const { done } = await bulkSpaceCatalogAction(slug, ids, op)
      setSelected(new Set())
      setConfirmDelete(false)
      setNote(`${done} ${done === 1 ? 'item' : 'items'} updated.`)
      router.refresh()
    })
  }
  /** One row's own control (its Status select or its Market switch): the same bulk writer, one id. */
  function runOne(id: string, op: CatalogBulkOp) {
    setBusyRow(id)
    startTransition(async () => {
      await bulkSpaceCatalogAction(slug, [id], op)
      setBusyRow(null)
      router.refresh()
    })
  }

  const canSelect = !readOnly

  return (
    <div className="relative">
      {canSelect && rows.length > 1 && (
        <div className="mb-2 flex items-center gap-3 px-1">
          <Checkbox
            label={<span className="text-meta text-muted">{allPicked ? 'Clear selection' : `Select all ${rows.length}`}</span>}
            checked={allPicked}
            onChange={toggleAll}
          />
        </div>
      )}

      {/* One row card per item (design_handoff_marketplace_redesign §7, Shop Console): thumb, title,
          a meta line, the where-it-shows line, then the item's own Status and In the Market controls. */}
      <ul className="space-y-3" aria-label="Items in this Shop">
        {rows.map((r) => {
          const rowBusy = pending && busyRow === r.id
          return (
            <li
              key={r.id}
              data-catalog-row={r.id}
              className={`flex flex-col gap-3 rounded-card border bg-surface p-3 lift-1 transition-colors sm:p-4 md:flex-row md:items-center md:gap-4 ${
                selected.has(r.id) ? 'border-primary/60 bg-primary-bg/10' : 'border-border'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                {canSelect && <Checkbox aria-label={`Select ${r.title}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} />}
                <span className={r.status === 'draft' || r.status === 'archived' ? 'opacity-50' : undefined}>
                  <Thumb row={r} size="md" />
                </span>
                <div className="min-w-0 flex-1">
                  {r.editHref ? (
                    <Link href={r.editHref} className="line-clamp-1 font-semibold text-text hover:underline">
                      {r.title}
                    </Link>
                  ) : (
                    <span className="line-clamp-1 font-semibold text-text">{r.title}</span>
                  )}
                  <p className="line-clamp-2 text-meta text-muted">
                    {[r.typeLabel, r.priceLabel, r.detail].filter(Boolean).join(' · ')}
                  </p>
                  <p data-where-it-shows className="mt-0.5 flex items-center gap-1.5 text-meta text-muted">
                    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${r.isPublic ? 'bg-primary' : 'bg-border-strong'}`} />
                    <span className="line-clamp-1">{r.where}</span>
                  </p>
                  {r.gap && !readOnly ? <p className="mt-0.5 line-clamp-1 text-meta text-warning">{r.gap}</p> : null}
                </div>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
                  <div className="w-32 shrink-0">
                  <Select
                    aria-label={`Status of ${r.title}`}
                    value={r.status === 'sold_out' ? 'active' : r.status}
                    disabled={rowBusy}
                    onChange={(e) => {
                      const v = e.target.value
                      runOne(r.id, v === 'draft' ? 'hide' : v === 'archived' ? 'archive' : 'publish')
                    }}
                    options={[
                      { value: 'active', label: 'Live' },
                      { value: 'draft', label: 'Hidden' },
                      { value: 'archived', label: 'Archived' },
                    ]}
                  />
                  </div>
                  <span className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill bg-surface-elevated px-3 text-body-sm text-text">
                    <span id={`mkt-${r.id}`}>In the Market</span>
                    <Switch
                      size="xs"
                      aria-labelledby={`mkt-${r.id}`}
                      checked={r.marketPublished}
                      pending={rowBusy}
                      onCheckedChange={(on) => runOne(r.id, on ? 'market_on' : 'market_off')}
                    />
                  </span>
                  {r.editHref ? (
                    <Link href={r.editHref} className={buttonClasses('secondary', 'sm')}>
                      Edit
                    </Link>
                  ) : (
                    <span className="text-meta text-subtle">Edit in its Journey</span>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {note && picked.length === 0 ? (
        <p role="status" className="mt-2 text-meta text-muted">
          {note}
        </p>
      ) : null}

      {/* The bulk bar: appears only once something is selected, pinned to the bottom of the view. */}
      {canSelect && picked.length > 0 && (
        <div
          data-catalog-bulk
          role="region"
          aria-label="Bulk actions"
          className="sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface p-2 pl-4 lift-2"
        >
          <span className="mr-auto text-body-sm font-semibold text-text">{picked.length} selected</span>
          {confirmDelete ? (
            <>
              <span className="text-body-sm text-danger">Delete {picked.length} for good?</span>
              <button type="button" disabled={pending} onClick={() => setConfirmDelete(false)} className={buttonClasses('ghost', 'sm')}>
                Cancel
              </button>
              <button type="button" disabled={pending} onClick={() => run('delete')} className={buttonClasses('danger', 'sm')}>
                Delete
              </button>
            </>
          ) : (
            <>
              {BULK.map((b) => (
                <button key={b.op} type="button" disabled={pending} onClick={() => run(b.op)} className={buttonClasses('secondary', 'sm')}>
                  {b.label}
                </button>
              ))}
              <button type="button" disabled={pending} onClick={() => setConfirmDelete(true)} className={buttonClasses('dangerOutline', 'sm')}>
                Delete
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
