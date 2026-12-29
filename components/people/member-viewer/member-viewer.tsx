'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Building2, LayoutGrid, List as ListIcon, Search, X } from 'lucide-react'
import { PersonCard } from '@/components/cards/person-card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Select } from '@/components/ui/select'
import { ROLE_LABEL } from '@/lib/community-roles'
import { getInitials, cn } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import {
  applyQuery,
  profileHrefFor,
  type MemberDetail,
  type MemberQuery,
  type MemberSummary,
  type SortSpec,
} from '@/lib/people/member-viewer'
import { MemberDetailCard } from './member-detail-card'
import { CrmMemberDetailPane } from './crm-member-detail'
import { EmailWriterPopupHost } from '@/components/frequency/email/writer-popup-host'
import { WelcomeBanner, WelcomeDialog, WelcomeGlowMark } from './welcome-glow'
import { startWelcomeInApp } from '@/lib/spaces/platform-email-actions'
import { isError } from '@/lib/action-result'
import type { CrmMemberDetail, ListView, MemberViewerProps, SortOption } from './types'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/field'
import { choiceTileClasses } from '@/components/ui/choice-tile'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Button } from '@/components/ui/button'

// THE MEMBER-VIEWER BLOCK: a reusable master-detail member browser (list left, viewer right).
// One presentation-neutral client island (ADR-017/018) reused/reconfigured by many surfaces, not a
// one-off page. All list logic (filter + facet + sort + paginate) lives in the PURE core
// (lib/people/member-viewer, unit-tested); this island is the thin interactive shell over it:
// the HERO toolbar (live search + a prominent sort selector) + facets + view toggle + selection +
// keyboard nav + the lazy, fail-safe right pane.
//
// Self-contained on screen: the two panes each scroll within their OWN column (the left list caps
// its height and scrolls; the right detail scrolls independently), so the block never overflows its
// host and depends on nothing beyond min-w-0. Responsive: desktop = two panes (left ~2/5, right
// ~3/5); mobile = list is primary, selecting opens the detail as an overlay with a Back control.
// Keyboard: up/down move the selection, Enter opens (mobile overlay / focuses the pane), a visible
// focus ring, motion-reduce honored. Semantic DAWN tokens only; copy plain, no em dashes.

type DetailState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; detail: MemberDetail }
  | { status: 'error' }

/** How long the lazy detail fetch may run before the pane gives up and shows the retryable error
 *  instead of an endless skeleton (guards a hung server read / stalled transport). */
const DETAIL_TIMEOUT_MS = 20_000

/** Pick the initial sort option key: the one whose spec deep-equals `sort`, else the first option. */
function initialSortKey(options: SortOption[], sort: SortSpec | undefined): string | null {
  if (options.length === 0) return null
  if (sort) {
    const match = options.find((o) => o.spec.key === sort.key && o.spec.direction === sort.direction)
    if (match) return match.key
  }
  return options[0].key
}

/** Below lg the list has no room for the detail pane, so a chosen person opens over it. */
const onPhone = () => window.matchMedia?.('(max-width: 1023px)').matches ?? true

export function MemberViewer({
  members,
  loadDetail,
  detailMode = 'full',
  detailVariant = 'card',
  defaultView = 'list',
  pageSize,
  initialSelectedId,
  search,
  sortOptions,
  sort,
  selectedId: controlledSelectedId,
  onSelectedChange,
  onQueryChange,
  emptyState,
  messageScope,
  messaging,
}: MemberViewerProps) {
  const options = useMemo(() => sortOptions ?? [], [sortOptions])

  // The batch size: how many rows show up front and grow by each time the infinite-scroll sentinel
  // comes into view (default 12). Positive `pageSize` overrides it (the cockpit passes 24).
  const batch = pageSize && pageSize > 0 ? Math.floor(pageSize) : 12

  const [view, setView] = useState<ListView>(defaultView)
  const [text, setText] = useState('')
  const [facetSel, setFacetSel] = useState<Record<string, string>>({})
  const [page, setPage] = useState(1)
  const [overlayOpen, setOverlayOpen] = useState(false) // mobile detail overlay
  // The personal welcome (LIVE-2340): the member whose welcome pop-up is open, and the ones welcomed in this
  // session (their glow clears at once; the server record clears it on the next load).
  const [welcomeFor, setWelcomeFor] = useState<MemberSummary | null>(null)
  const [welcomedNow, setWelcomedNow] = useState<ReadonlySet<string>>(() => new Set())
  const markWelcomedNow = useCallback(
    (id: string) => setWelcomedNow((prev) => (prev.has(id) ? prev : new Set(prev).add(id))),
    [],
  )
  const closeWelcome = useCallback(() => setWelcomeFor(null), [])
  // LIVE-4959: with the Email app on, the welcome opens in the app's writer (the same pre-filled draft, one member).
  // When the app is off for this viewer, or the start fails, the old pop-up opens as before.
  const welcomeRouter = useRouter()
  const openWelcome = useCallback(
    (m: MemberSummary) => {
      void startWelcomeInApp(m.id)
        .then((res) => {
          if (!isError(res) && res.data.href) welcomeRouter.push(res.data.href)
          else setWelcomeFor(m)
        })
        .catch(() => setWelcomeFor(m))
    },
    [welcomeRouter],
  )
  const glows = (m: MemberSummary) => !!m.welcomePending && !welcomedNow.has(m.id)
  // The selected hero sort option (the visible control). Seeded from `sort` (if it matches an
  // option) or the first option. The block's effective sort is this option's spec, else the bare
  // `sort` prop (a host with no visible control still sorts).
  const [sortKey, setSortKey] = useState<string | null>(() => initialSortKey(options, sort))

  // Selection: controlled when the host passes selectedId, else internal (seeded from a deep link).
  const isControlled = controlledSelectedId !== undefined
  const [internalSelected, setInternalSelected] = useState<string | null>(initialSelectedId ?? null)
  const selectedId = isControlled ? controlledSelectedId : internalSelected

  const activeSort: SortSpec | undefined =
    options.find((o) => o.key === sortKey)?.spec ?? sort

  const query: MemberQuery = useMemo(
    () => ({ text, facets: facetSel, sort: activeSort }),
    [text, facetSel, activeSort],
  )

  // Filter / sort changes reset paging at the SOURCE (the handlers below call these), so there is no
  // render-time mutation and no reset effect to cascade.
  const setSearchText = useCallback((next: string) => {
    setText(next)
    setPage(1)
  }, [])
  const setFacet = useCallback((key: string, value: string) => {
    setFacetSel((prev) => ({ ...prev, [key]: value }))
    setPage(1)
  }, [])
  const chooseSort = useCallback((key: string) => {
    setSortKey(key)
    setPage(1)
  }, [])

  // Filter + sort via the pure core (we take its full `filtered` set and do our own batch/cap so the
  // list can grow past the core's 10..20 page clamp via infinite scroll).
  const { filtered } = useMemo(() => applyQuery(members, query, 1, 20), [members, query])
  const visible = useMemo(() => filtered.slice(0, page * batch), [filtered, page, batch])
  const total = filtered.length
  const hasMore = total > visible.length

  // Server-driven hosts get every query change (debounced text is fine raw here; the host throttles).
  useEffect(() => {
    onQueryChange?.(query)
  }, [query, onQueryChange])

  const select = useCallback(
    (id: string | null) => {
      if (!isControlled) setInternalSelected(id)
      onSelectedChange?.(id)
    },
    [isControlled, onSelectedChange],
  )

  // The DERIVED selection: the host's / internal pick, else the first visible row (desktop
  // preselect) — computed, never written, so there is no preselect effect to cascade.
  const effectiveSelectedId =
    (selectedId != null && visible.some((m) => m.id === selectedId) ? selectedId : null) ??
    visible[0]?.id ??
    null

  // ── Lazy, fail-safe right pane ──────────────────────────────────────────────
  const selectedMember = useMemo(
    () => members.find((m) => m.id === effectiveSelectedId) ?? null,
    [members, effectiveSelectedId],
  )

  // The embedded-detail / no-loader cases are DERIVED (no fetch, no state). Only a real lazy fetch
  // drives `fetchState`; the rendered pane prefers an embedded detail, then the fetch, then identity.
  const [fetchState, setFetchState] = useState<DetailState>({ status: 'idle' })

  // PIN the loader in a ref so the fetch effect depends ONLY on the selected member id, never on the
  // loader's identity. `loadDetail` is usually a Server Action passed down through an async Server
  // Component; a route refresh (e.g. one the detail pane's own composer triggers when it creates a
  // draft) hands the client a FRESH action reference every render. If the effect keyed on that, it
  // would re-fetch on every refresh, flip the pane back to its skeleton, unmount + remount the detail
  // (and the composer), whose mount fires another draft-create action, which refreshes again: an
  // endless load loop. Keying on the id alone breaks that cycle. (bug: CRM email box glitch loop)
  const loadDetailRef = useRef(loadDetail)
  useEffect(() => {
    loadDetailRef.current = loadDetail
  }, [loadDetail])

  const needsFetch = !!selectedMember && !selectedMember.detail && !!loadDetail
  const fetchKey = needsFetch ? selectedMember!.id : null

  useEffect(() => {
    const loader = loadDetailRef.current
    if (!fetchKey || !loader) return
    let cancelled = false
    // Enter the loading state as the fetch (an external system) starts — the legitimate
    // subscribe-to-external pattern, not a derived-state cascade.
    setFetchState({ status: 'loading' })
    // A hard timeout so a server read that never settles (a hung query, a transport stall) can NEVER
    // leave the pane spinning on the skeleton forever: after DETAIL_TIMEOUT_MS we surface the
    // retryable error state (re-selecting the member re-runs the fetch). The .catch already covers a
    // thrown/rejected action; this covers a PENDING one.
    const timer = setTimeout(() => {
      if (!cancelled) setFetchState({ status: 'error' })
    }, DETAIL_TIMEOUT_MS)
    loader(fetchKey)
      .then((detail) => {
        if (!cancelled) setFetchState({ status: 'ready', detail })
      })
      .catch(() => {
        if (!cancelled) setFetchState({ status: 'error' })
      })
      .finally(() => clearTimeout(timer))
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // Intentionally keyed on fetchKey ALONE (the selected member id). loadDetail is read from a ref so a
    // new action reference on a route refresh cannot re-run this effect and remount the pane (see above).
  }, [fetchKey])

  // ── Snap the detail into full view when the operator picks a DIFFERENT member ──
  // The whole page scrolls (the pane has no inner scroll), so aligning the pane's top to the viewport
  // brings the selected member's full profile into view at once. Skip the first mount so a deep-linked
  // selection never yanks the page on load.
  const detailPaneRef = useRef<HTMLDivElement>(null)
  const selectionMountedRef = useRef(false)
  useEffect(() => {
    if (!selectionMountedRef.current) {
      selectionMountedRef.current = true
      return
    }
    detailPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [effectiveSelectedId])

  // ── Infinite scroll: a sentinel at the foot of the list grows the batch as it comes into view. ──
  const listRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = sentinelRef.current
    if (!node || !hasMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setPage((p) => p + 1)
      },
      // Observe within the list's own scroll column; a little rootMargin so it prefetches just before.
      { root: listRef.current ?? null, rootMargin: '200px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [hasMore, visible.length])

  // ── Keyboard navigation on the list ─────────────────────────────────────────
  const onListKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (visible.length === 0) return
      const idx = visible.findIndex((m) => m.id === effectiveSelectedId)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        const next = visible[Math.min(idx + 1, visible.length - 1)] ?? visible[0]
        select(next.id)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        const prev = visible[Math.max(idx - 1, 0)] ?? visible[0]
        select(prev.id)
      } else if (e.key === 'Enter' && effectiveSelectedId) {
        e.preventDefault()
        setOverlayOpen(onPhone()) // below lg only; on desktop the pane already shows
      }
    },
    [visible, effectiveSelectedId, select],
  )

  function chooseRow(id: string) {
    select(id)
    setOverlayOpen(onPhone())
  }

  const empty =
    emptyState ?? (
      <EmptyState
        variant="no-results"
        title="No members match"
        description="Try a different search or clear the filters to see everyone."
      />
    )

  const facets = search?.facets ?? []

  // The right-pane body for a loaded detail: the CRM master-detail pane, or the generic card.
  const detailBody = (detail: MemberDetail) =>
    detailVariant === 'crm' ? (
      // Key by profileId so selecting a different member REMOUNTS the pane — resetting its compose
      // popup + remembered draft cleanly, no reset effect needed.
      <CrmMemberDetailPane
        key={(detail as CrmMemberDetail).profileId}
        detail={detail as CrmMemberDetail}
        messageScope={messageScope}
        messaging={messaging}
      />
    ) : (
      <MemberDetailCard detail={detail} mode={detailMode} />
    )

  // ── The detail pane (shared by desktop pane + mobile overlay) ────────────────
  const detailInner = (() => {
    if (!selectedMember) {
      return (
        <div className="flex h-full items-center justify-center p-8 text-center text-body-sm text-subtle">
          Pick a member to see their details.
        </div>
      )
    }
    // Embedded detail wins (no fetch).
    if (selectedMember.detail) {
      return detailBody(selectedMember.detail)
    }
    // A real lazy fetch is in flight / done / failed.
    if (needsFetch) {
      if (fetchState.status === 'loading') return <DetailSkeleton />
      if (fetchState.status === 'error') {
        return (
          <EmptyState
            variant="error"
            title="Could not load this member"
            description="The details did not load. Pick the member again to retry."
          />
        )
      }
      if (fetchState.status === 'ready') {
        return detailBody(fetchState.detail)
      }
      return <DetailSkeleton />
    }
    // No detail source: show the minimal identity we already have.
    return detailBody({
      displayName: selectedMember.displayName,
      handle: selectedMember.handle,
      avatarUrl: selectedMember.avatarUrl,
    })
  })()
  // The personal welcome (LIVE-2340): a member who still glows gets a real Send a welcome button atop their pane,
  // the keyboard and screen reader path to the same pop-up the row's glow opens.
  const detailPane =
    selectedMember && glows(selectedMember) ? (
      <div className="flex flex-col gap-4">
        <WelcomeBanner member={selectedMember} onOpen={openWelcome} />
        {detailInner}
      </div>
    ) : (
      detailInner
    )

  // EMAIL-244: Message Member on the CRM pane opens the Email writer in a popup over the roster.
  return (
    <EmailWriterPopupHost>
      <div className="flex flex-col gap-4">
        {/* HERO toolbar: live search + the sort selector are the headline of the block. Search spans the
            row; the sort segmented control sits right beside it. Facets + the view toggle follow on a
            quieter second line so the two primary affordances read first. */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {search && (
              <div className="relative min-w-0 flex-1 basis-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                <Input
                  value={text}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={search.placeholder ?? 'Search members'}
                  aria-label={search.placeholder ?? 'Search members'}
                  className="py-2.5 pl-10 pr-9"
                />
                {text && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-subtle transition-colors hover:bg-surface-elevated hover:text-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {options.length > 0 && (
              <SegmentedControl
                label="Sort members"
                value={sortKey}
                onChange={chooseSort}
                className="min-w-0"
                segments={options.map((o) => ({ value: o.key, label: o.label }))}
              />
            )}
          </div>

          {/* Quieter second line: facets refine the set; the view toggle flips list / card. */}
          <div className="flex flex-wrap items-center gap-2">
              {facets.map((f) => (
                <label key={f.key} className="sr-only" htmlFor={`facet-${f.key}`}>
                  {f.label}
                </label>
              ))}
              {facets.map((f) => (
                // `tone` rather than a className tint: `cn` is a plain join, so a `border-primary`
                // passed in would land BESIDE the primitive's own `border-border` and Tailwind's
                // emit order — not this call site — would pick the winner.
                <Select
                  key={f.key}
                  id={`facet-${f.key}`}
                  value={facetSel[f.key] ?? ''}
                  onChange={(e) => setFacet(f.key, e.target.value)}
                  tone={facetSel[f.key] ? 'active' : 'default'}
                  emptyLabel={f.label}
                  options={f.options}
                  wrapperClassName="inline-block w-max max-w-full"
                  className="text-meta font-medium"
                />
              ))}

              <div className="ml-auto inline-flex rounded-lg border border-border bg-surface p-0.5">
                <ViewToggleButton active={view === 'list'} onClick={() => setView('list')} label="List view">
                  <ListIcon className="h-4 w-4" aria-hidden />
                </ViewToggleButton>
                <ViewToggleButton active={view === 'card'} onClick={() => setView('card')} label="Card view">
                  <LayoutGrid className="h-4 w-4" aria-hidden />
                </ViewToggleButton>
              </div>
          </div>
        </div>

        {/* Two-pane (desktop) / list-primary (mobile). Each column scrolls within ITSELF (self-contained,
            no host overflow): the left list caps its height and scrolls; the right pane scrolls too. */}
        <div className="flex min-w-0 items-start gap-5">
          {/* LEFT: the list, a skinny column that scrolls within itself. Kept narrow (w-64) so the detail
              pane + its composer get the most room on desktop. */}
          <div
            className={cn(
              'min-w-0 flex-1 lg:w-64 lg:flex-none',
              // The CRM roster's rich rows carry role tags + a signals line: a touch wider on big screens.
              detailVariant === 'crm' && 'xl:w-80',
            )}
          >
            {visible.length === 0 ? (
              empty
            ) : (
              <>
                <div
                  ref={listRef}
                  role="listbox"
                  aria-label="Members"
                  tabIndex={0}
                  onKeyDown={onListKeyDown}
                  className="max-h-[calc(100vh-2rem)] overflow-y-auto overflow-x-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  {view === 'card' ? (
                    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
                      {visible.map((m) => (
                        <div
                          key={m.id}
                          role="option"
                          aria-selected={m.id === effectiveSelectedId}
                          // Card view repurposes the click for SELECTION (open the detail pane), so
                          // intercept PersonCard's internal navigation; Open Profile lives in the pane.
                          onClickCapture={(e) => {
                            // The welcome pill is its own control: let its click through untouched.
                            if ((e.target as Element).closest('[data-welcome-glow]')) return
                            e.preventDefault()
                            chooseRow(m.id)
                          }}
                          className={cn(
                            'relative cursor-pointer rounded-card transition-shadow',
                            m.id === effectiveSelectedId && 'ring-2 ring-primary/50',
                          )}
                        >
                          <PersonCard
                            handle={m.handle}
                            displayName={m.displayName}
                            avatarUrl={m.avatarUrl}
                            online={m.online}
                            context={m.headline ? m.headline : `@${m.handle}`}
                          />
                          {glows(m) && (
                            <WelcomeGlowMark member={m} onOpen={openWelcome} className="absolute right-3 top-3" />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <ul role="presentation" className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
                      {visible.map((m) => (
                        <ListRow
                          key={m.id}
                          member={m}
                          selected={m.id === effectiveSelectedId}
                          onSelect={() => chooseRow(m.id)}
                          rich={detailVariant === 'crm'}
                          onWelcome={glows(m) ? openWelcome : undefined}
                        />
                      ))}
                    </ul>
                  )}

                  {/* Infinite-scroll sentinel: sits inside the scroll column so the observer roots to it.
                      A no-JS / motion-reduce fallback button is kept for keyboard + non-observer paths. */}
                  {hasMore && (
                    <div ref={sentinelRef} className="mt-3 flex justify-center">
                      <Button
                        type="button"
                        onClick={() => setPage((p) => p + 1)}
                        variant="secondary" size="sm"
                      >
                        Load more members
                      </Button>
                    </div>
                  )}
                </div>

                <p className="mt-2 text-center text-2xs text-muted">
                  Showing {visible.length} of {total}
                </p>
              </>
            )}
          </div>

          {/* RIGHT: the wide detail pane (desktop only; mobile uses the overlay). Opens FULLY — no inner
              scroll or sticky cap, so the member's stats stretch to their natural height and the page
              (not this panel) scrolls. The email editor opens in a popup, so this pane never has to hold it. */}
          <div ref={detailPaneRef} className="hidden min-w-0 flex-1 scroll-mt-4 lg:block">
            <div className="rounded-card border border-border bg-surface p-5 lift-1">
              {detailPane}
            </div>
          </div>
        </div>

        {/* MOBILE overlay */}
        {overlayOpen && selectedMember && (
          <Dialog open onClose={() => setOverlayOpen(false)} ariaLabel="Member details" align="sheet" className="max-w-2xl">
          <div className="flex h-full flex-col bg-canvas sm:max-h-[90vh] sm:rounded-card">
            <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-3">
              <button
                type="button"
                onClick={() => setOverlayOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-body-sm font-semibold text-muted transition-colors hover:bg-surface-elevated hover:text-text"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{detailPane}</div>
          </div>
          </Dialog>
        )}
        {welcomeFor && <WelcomeDialog member={welcomeFor} onClose={closeWelcome} onWelcomed={markWelcomedNow} />}
      </div>
    </EmailWriterPopupHost>
  )
}

function ViewToggleButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className={choiceTileClasses(Boolean(active), 'rounded-md p-1.5')}
    >
      {children}
    </button>
  )
}

// ── R2 members-only roster: role / business tags + a richer at-a-glance meta line ──────────────────
// The CRM roster (detailVariant==='crm') opts each ListRow into a taller layout that surfaces the
// member's standing + a few classifier signals; every browse surface keeps the compact original row.
// All fields are optional on MemberSummary, so a row degrades gracefully when a signal is absent.

/** Semantic tone (never a hex) per community trust rung. Only the ladder rungs earn a tone; the
 *  operational web rungs (admin / janitor) and unknown values get none, so their chip is skipped. */
const ROLE_TONE: Record<string, 'neutral' | 'primary'> = {
  member: 'neutral',
  crew: 'primary',
  host: 'primary',
  guide: 'primary',
  mentor: 'primary',
  moderator: 'neutral',
}

/** Map a semantic tone to its DAWN token chip classes (mirrors the CRM detail pane's role chips). */
function tagToneClass(tone: 'neutral' | 'primary'): string {
  return tone === 'primary'
    ? 'border-primary/30 bg-primary-bg text-primary-strong'
    : 'border-border bg-surface-elevated text-muted'
}

/** The membership / role + Business chips for a roster row. Renders nothing when there is no standing
 *  to show. Labels come from the canonical ROLE_LABEL; "Business" mirrors the CRM relationship
 *  registry's derived business kind (tone primary). */
function MemberTags({ member }: { member: MemberSummary }) {
  const roleKey = member.communityRole ?? ''
  const roleTone = ROLE_TONE[roleKey]
  const roleLabel = roleTone ? ROLE_LABEL[roleKey as keyof typeof ROLE_LABEL] : undefined
  if (!roleLabel && !member.isBusiness) return null
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-1">
      {roleLabel && (
        <span
          className={cn(
            'inline-flex items-center rounded-pill border px-1.5 py-0.5 text-3xs font-semibold leading-none',
            tagToneClass(roleTone!),
          )}
        >
          {roleLabel}
        </span>
      )}
      {member.isBusiness && (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 rounded-pill border px-1.5 py-0.5 text-3xs font-semibold leading-none',
            tagToneClass('primary'),
          )}
        >
          <Building2 className="h-2.5 w-2.5" aria-hidden />
          Business
        </span>
      )}
    </span>
  )
}

/** The at-a-glance meta line: an active-this-week dot, the health value, and Spaces owned when any.
 *  Each piece is optional, so the line shows only what the summary carries (and nothing at all when
 *  it carries none of them). */
function MemberMeta({ member }: { member: MemberSummary }) {
  const health = member.stats?.find((s) => s.label === 'Health')?.value
  const spaces = member.spacesOwned ?? 0
  const items: React.ReactNode[] = []
  if (member.activeThisWeek) {
    items.push(
      <span key="active" className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-success">
        <span className="h-1.5 w-1.5 rounded-pill bg-success" aria-hidden />
        Active this week
      </span>,
    )
  }
  if (health) items.push(<span key="health">Health {health}</span>)
  if (spaces > 0) {
    items.push(
      <span key="spaces" className="inline-flex items-center gap-1">
        <Building2 className="h-3 w-3" aria-hidden />
        {spaces === 1 ? '1 Space' : `${spaces} Spaces`}
      </span>,
    )
  }
  if (items.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-2xs text-muted">
      {items}
    </div>
  )
}

function ListRow({
  member,
  selected,
  onSelect,
  rich = false,
  onWelcome,
}: {
  member: MemberSummary
  selected: boolean
  onSelect: () => void
  /** The CRM members-only roster: render the taller row with role tags + a signals meta line. */
  rich?: boolean
  /** The personal welcome (LIVE-2340): set when this member still glows; opens the welcome pop-up. */
  onWelcome?: (member: MemberSummary) => void
}) {
  const router = useRouter()
  // CRM rows (LIVE-3443): the name and photo open the member's profile. Like the Say hi mark, they sit inside the
  // row's option, so they are marks a pointer press follows without selecting the row; keyboard users reach the
  // same profile through the linked name atop the member's pane.
  const openProfile = rich
    ? (e: React.MouseEvent) => {
        e.stopPropagation()
        e.preventDefault()
        router.push(profileHrefFor(member))
      }
    : undefined
  return (
    <li role="presentation">
      <button
        type="button"
        role="option"
        aria-selected={selected}
        onClick={onSelect}
        className={cn(
          'flex w-full gap-3 px-4 text-left transition-colors hover:bg-surface-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50',
          rich ? 'items-start py-3' : 'items-center py-2',
          selected && 'bg-primary-bg/40',
        )}
      >
        <div
          className={cn('relative shrink-0', rich && 'cursor-pointer transition-opacity hover:opacity-90')}
          onClick={openProfile}
          title={rich ? `Open ${member.displayName}'s profile` : undefined}
        >
          {member.avatarUrl ? (
            <Image
              src={avatarSrc(member.avatarUrl)}
              alt={member.displayName}
              width={rich ? 36 : 32}
              height={rich ? 36 : 32}
              style={avatarFocusStyle(member.avatarUrl)}
              className={cn('rounded-pill object-cover', rich ? 'h-9 w-9' : 'h-8 w-8')}
            />
          ) : (
            <div
              className={cn(
                'flex items-center justify-center rounded-pill bg-primary-bg text-meta font-semibold text-primary-strong select-none',
                rich ? 'h-9 w-9' : 'h-8 w-8',
              )}
            >
              {getInitials(member.displayName)}
            </div>
          )}
          {member.online && (
            <span
              aria-label="Online now"
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-pill bg-success ring-2 ring-surface"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {rich ? (
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-body-sm font-bold text-text">
                <span onClick={openProfile} title={`Open ${member.displayName}'s profile`} className="cursor-pointer hover:underline">
                  {member.displayName}
                </span>
              </p>
              <MemberTags member={member} />
            </div>
          ) : (
            <p className="truncate text-body-sm font-bold text-text">{member.displayName}</p>
          )}
          <p className="truncate text-meta text-subtle">{member.headline ?? `@${member.handle}`}</p>
          {rich && <MemberMeta member={member} />}
          {/* Rich (CRM) rows give Say hi its own line under the signals, so the name, the standing line
              and "Active this week" keep the full column width instead of squeezing beside the pill. */}
          {rich && onWelcome && <WelcomeGlowMark member={member} onOpen={onWelcome} className="mt-2" />}
        </div>
        {!rich && onWelcome && <WelcomeGlowMark member={member} onOpen={onWelcome} className="self-center" />}
      </button>
    </li>
  )
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Skeleton className="h-16 w-16 rounded-pill" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    </div>
  )
}
