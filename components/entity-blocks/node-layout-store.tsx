'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import type { BuilderDevice } from '@/lib/builder/state'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { saveSpaceGridLayout } from '@/app/(main)/spaces/[slug]/settings/profile/actions'
import type { SpotlightCapReached } from '@/lib/spotlight/caps'
import { saveMemberGridLayout } from '@/app/(main)/settings/profile/spotlight-actions'

// THE NODE LAYOUT STORE (E0 task 12b, ADR-1835). The node-keyed twin of `profile-layout-context`: it holds
// a NodeLayout, selects a block by its node id (`selectedNid`) instead of its type, and saves the whole
// node document through an injected action. It exists as a SEPARATE store, not a mode of the live one,
// because the live store's undo stack, save pipeline and subject handoff are pinned by tests and serve
// every Space owner today; sharing those refs would put the live editor at risk for a surface that is
// switched off. The Space canvas and builders move onto this store behind `render_path_space_profile`
// (ADR-1833), and the type-keyed store is deleted when the flag is retired.
//
// One subject per provider: the caller remounts it (a `key`) for another Space. Edits go through `edit`,
// which folds over the FRESHEST layout (a ref), the lesson of the stale-closure drops in the live store:
// two edits in one tick must both land. Saves are debounced, serialized, and a failed draft is kept for
// the next edit rather than retried in a loop.

// This file is statically reachable from the app shell (EntityLayoutMount mounts it on every route), so it
// imports TYPES ONLY from the node modules: the shell-weight gate counts every phone that parses it.
const SAVE_DEBOUNCE_MS = 600
const HISTORY_MAX = 100
const COALESCE_MS = 500

function hasNode(layout: NodeLayout, nid: string): boolean {
  return (
    layout.rows.some((row) => row.cells.some((stack) => stack.some((n) => n.nid === nid))) ||
    layout.bench.some((n) => n.nid === nid)
  )
}

export type SaveNodeLayout = (layout: NodeLayout) => Promise<{ error?: string; capReached?: SpotlightCapReached } | void>

interface NodeLayoutStoreValue {
  /** Whether a node document has been seeded; the store is inert until then. */
  seeded: boolean
  layout: NodeLayout | null
  /** The node whose settings are focused. A node id, so two Text blocks are two selections. */
  selectedNid: string | null
  select: (nid: string | null) => void
  /** Within a multi-item block (Features / Card Grid), the one item focused on the canvas and in the rail.
   *  Cleared whenever the selected node changes, like the live store's. */
  selectedItemIndex: number | null
  selectItem: (index: number | null) => void
  /** The device the builder is previewing and editing for (PROG-E5D). Desktop unless the owner picks another
   *  in the builder's device switcher, which only shows while SPACE_PAGE_DEVICE_OVERRIDES is on. Never saved. */
  device: BuilderDevice
  setDevice: (device: BuilderDevice) => void
  /** Counts changes that replace words the page's in-place editors already hold (a Reset to desktop). Those
   *  editors seed once and are not controlled, so the device preview remounts when this moves. */
  previewEpoch: number
  refreshPreview: () => void
  /** Fold a change over the freshest layout, repaint now, save debounced. */
  edit: (change: (layout: NodeLayout) => NodeLayout) => void
  undo: () => void
  canUndo: boolean
  applyReviewed: (base: NodeLayout, next: NodeLayout) => boolean
  /** Seed from a persisted node document. The first seed wins. */
  seed: (layout: NodeLayout) => void
  saving: boolean
  /** An edit has landed but its save has not finished (covers the debounce window `saving` does not). */
  dirty: boolean
  error: string | null
  /** Set with `error` when a save was refused for the Spotlight block cap (SPL-11). */
  capReached: SpotlightCapReached | null
}

const NodeLayoutCtx = createContext<NodeLayoutStoreValue | null>(null)

/** `identity` is the store's SUBJECT (e.g. `space:acme`). The mount sits at a position that must never change
 *  type or key (see EntityLayoutMount), so a subject change resets this store IN PLACE, the same way the live
 *  store does: state during render, refs lazily in the first callback that touches them. The outgoing
 *  subject's unsaved edit still reaches the outgoing subject's own `save`: the unmount-flush effect below
 *  depends on `flush`, which depends on `save`, so React runs the previous cleanup (the outgoing closure)
 *  first. Callers that drive one subject leave `identity` undefined. */
export function NodeLayoutProvider({ identity, save, children }: { identity?: string; save: SaveNodeLayout; children: ReactNode }) {
  const [layout, setLayout] = useState<NodeLayout | null>(null)
  const [selectedNid, setSelectedNid] = useState<string | null>(null)
  const [selectedItemIndex, setSelectedItemIndex] = useState<number | null>(null)
  const [device, setDevice] = useState<BuilderDevice>('desktop')
  const [previewEpoch, setPreviewEpoch] = useState(0)
  const refreshPreview = useCallback(() => setPreviewEpoch((n) => n + 1), [])
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [capReached, setCapReached] = useState<SpotlightCapReached | null>(null)
  const [canUndo, setCanUndo] = useState(false)

  const [identityWas, setIdentityWas] = useState(identity)
  if (identityWas !== identity) {
    setIdentityWas(identity)
    setLayout(null)
    setSelectedNid(null)
    setSelectedItemIndex(null)
    setDevice('desktop')
    setSaving(false)
    setDirty(false)
    setError(null)
    setCanUndo(false)
  }

  const latest = useRef<NodeLayout | null>(null)
  const pending = useRef<NodeLayout | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlight = useRef(false)
  const history = useRef<NodeLayout[]>([])
  const lastPushAt = useRef(0)

  const subject = useRef(identity)
  const syncSubject = useCallback(() => {
    if (subject.current === identity) return
    subject.current = identity
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    latest.current = null
    pending.current = null
    history.current = []
    lastPushAt.current = 0
  }, [identity])

  const flush = useCallback(async function flushAttempt(): Promise<void> {
    syncSubject()
    if (inFlight.current) return
    const next = pending.current
    if (!next) return
    pending.current = null
    inFlight.current = true
    setSaving(true)
    setError(null)
    setCapReached(null)
    let failed = false
    try {
      const res = await save(next)
      if (res?.error) {
        failed = true
        setError(res.error)
        setCapReached(res.capReached ?? null)
      }
    } catch (e) {
      failed = true
      setError(e instanceof Error ? e.message : 'Could not save your layout.')
    } finally {
      inFlight.current = false
      // A newer edit already holds a fuller snapshot; otherwise keep the failed one for the next edit.
      if (failed && pending.current === null) pending.current = next
      setSaving(false)
      setDirty(pending.current !== null)
      if (pending.current !== null && pending.current !== next) {
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => void flushAttempt(), SAVE_DEBOUNCE_MS)
      }
    }
  }, [save, syncSubject])

  const commit = useCallback(
    (next: NodeLayout) => {
      syncSubject()
      latest.current = next
      setLayout(next)
      // A selection that no longer exists (the node was removed) must not linger.
      setSelectedNid((cur) => (cur && !hasNode(next, cur) ? null : cur))
      pending.current = next
      setDirty(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
    },
    [flush, syncSubject],
  )

  const edit = useCallback(
    (change: (current: NodeLayout) => NodeLayout, separate = false) => {
      syncSubject()
      const current = latest.current
      if (!current) return
      const next = change(current)
      if (next === current) return
      const now = Date.now()
      if (separate || now - lastPushAt.current > COALESCE_MS) {
        history.current.push(current)
        if (history.current.length > HISTORY_MAX) history.current.shift()
        setCanUndo(true)
      }
      lastPushAt.current = separate ? Number.NEGATIVE_INFINITY : now
      commit(next)
    },
    [commit, syncSubject],
  )

  // A reviewed group cannot coalesce with typing on either side of the acceptance.
  const applyReviewed = useCallback((base: NodeLayout, next: NodeLayout) => {
    syncSubject()
    if (latest.current !== base) return false
    edit(() => next, true)
    return true
  }, [edit, syncSubject])

  const undo = useCallback(() => {
    syncSubject()
    const prev = history.current.pop()
    if (!prev) return
    lastPushAt.current = 0
    setCanUndo(history.current.length > 0)
    commit(prev)
  }, [commit, syncSubject])

  const seed = useCallback((initial: NodeLayout) => {
    syncSubject()
    if (latest.current) return
    latest.current = initial
    setLayout(initial)
  }, [syncSubject])

  const select = useCallback((nid: string | null) => {
    setSelectedNid(nid)
    setSelectedItemIndex(null)
  }, [])
  const selectItem = useCallback((index: number | null) => setSelectedItemIndex(index), [])

  // A mid-debounce edit is never lost on unmount or navigation.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
      void flush()
    }
  }, [flush])

  return (
    <NodeLayoutCtx.Provider
      value={{ seeded: layout !== null, layout, selectedNid, select, selectedItemIndex, selectItem, device, setDevice, previewEpoch, refreshPreview, edit, applyReviewed, undo, canUndo, seed, saving, dirty, error, capReached }}
    >
      {children}
    </NodeLayoutCtx.Provider>
  )
}

/** The node store, or null outside a provider (a consumer then renders its own server layout). */
export function useNodeLayout(): NodeLayoutStoreValue | null {
  return useContext(NodeLayoutCtx)
}

/** The mount `EntityLayoutMount` renders inside the live provider, at the same position on every route. It
 *  is a wrapper with its own name on purpose: the position never picks between provider types (LIVE-472),
 *  it always nests this one. The Space writer (ADR-1834) and the member writer (LIVE-1062) accept a node
 *  document only behind render_path_space_profile and refuse it otherwise. Inert until something seeds it. */
export function NodeLayoutMount({ spaceSlug, children }: { spaceSlug: string | null; children: ReactNode }) {
  const save = useCallback<SaveNodeLayout>(
    (layout) =>
      spaceSlug
        ? saveSpaceGridLayout(spaceSlug, layout as unknown as BuilderLayout)
        : saveMemberGridLayout(layout),
    [spaceSlug],
  )
  return (
    <NodeLayoutProvider identity={spaceSlug ? `space:${spaceSlug}` : 'member'} save={save}>
      {children}
    </NodeLayoutProvider>
  )
}
