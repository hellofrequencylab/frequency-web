'use client'

import { formatDateShort } from '@/lib/format-date'
import type { VeraSuggest } from './designer/vera-panel'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronLeft, Copy, Loader2, Mail, PanelLeftClose, PanelLeftOpen, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmailEditorPane, SHARED_SAVED_LIBRARY } from './editor-pane'
import {
  createEmailDraft,
  deleteEmailDraft,
  duplicateEmailCampaign,
  listEmailCampaigns,
  loadEmailCampaign,
  saveEmailCampaign,
  sendTestEmail,
  type EmailCampaignCard,
  type LoadedEmailCampaign,
} from '@/app/(main)/admin/email-studio/actions'
import { isError, type ActionResult } from '@/lib/action-result'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import type { EntityLayout } from '@/lib/entity-blocks/layout'
import type { EmailColors } from '@/lib/email-studio/render'

// The read + write seams the workspace drives. Injectable so the SAME two-pane workspace serves the admin Email
// Studio (its default = the admin actions) AND a per-Space Marketing editor (space-scoped, brand-compiling
// actions bound to a spaceId on the client). We do not fork the engine — we point it at another data source.
export interface EmailWorkspaceActions {
  /** List the cards for the left rail. */
  list: () => Promise<EmailCampaignCard[]>
  /** Create a new draft; returns its id. */
  create: () => Promise<ActionResult<{ id: string }>>
  /** Delete a draft. */
  remove: (id: string) => Promise<ActionResult>
  /** Copy an email into a new draft. Omit to hide the Duplicate control (a Space bundle without it). */
  duplicate?: (id: string) => Promise<ActionResult<{ id: string }>>
  /** Load one email into the editor. */
  load: (id: string) => Promise<LoadedEmailCampaign | null>
  /** Persist layout / subject / preheader (injected into the editor pane's store + fields). */
  save: (
    id: string,
    patch: { layout?: BuilderLayout | EntityLayout | NodeLayout; subject?: string; preheader?: string },
  ) => Promise<{ error?: string }>
  /** Test-send to the operator (injected into the compose toolbar). */
  sendTest: (id: string, to?: string) => Promise<ActionResult<{ to: string }>>
  /** EMAIL-187 (D3): Vera's paragraph suggester. Omit for no Vera tab (the admin bundle has none). */
  vera?: VeraSuggest
}

/** The default action bundle: the admin Email Studio's server actions (unchanged behavior). */
const ADMIN_ACTIONS: EmailWorkspaceActions = {
  list: listEmailCampaigns,
  create: createEmailDraft,
  remove: deleteEmailDraft,
  duplicate: duplicateEmailCampaign,
  load: loadEmailCampaign,
  save: saveEmailCampaign,
  sendTest: sendTestEmail,
}

// EMAIL STUDIO WORKSPACE (Phase 2). The two-pane Campaign Workspace: a compact list of email cards on the
// LEFT, the selected email's block editor on the RIGHT. Selecting a card loads it into the reused arranger;
// "New email" spins up a draft from the basic email starter. Composes semantic DAWN tokens only (no hex),
// voice canon (no em dashes).
//
// SLOTS for later phases: templateGallery (Phase 3), sendPanel (Phase 4), analyticsPanel (Phase 6) render in
// the right pane's header / side and default to nothing, so those phases plug in WITHOUT editing this file.

const STATUS_TONE: Record<string, string> = {
  draft: 'text-muted',
  scheduled: 'text-primary-strong',
  sent: 'text-success',
}

function statusTone(status: string): string {
  return STATUS_TONE[status] ?? 'text-muted'
}

// EMAIL-183: the D3 header says where the email stands in words, not a status code.
const STATUS_WORDS: Record<string, string> = {
  draft: 'Draft. Saves as you go',
  scheduled: 'Scheduled',
  sent: 'Sent',
}

function statusWords(status: string): string {
  return STATUS_WORDS[status] ?? 'Draft'
}

// The width at which the email list sits open beside the editor by default. Below it the list folds away so the
// block rail and a full 600px email preview get the room; the "Emails" toggle opens it at any width.
const LIST_WIDE_QUERY = '(min-width: 1600px)'

function subscribeWide(onChange: () => void): () => void {
  const mq = window.matchMedia(LIST_WIDE_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDateShort(d)
}

export function EmailStudioWorkspace({
  initialCampaigns,
  templateGallery,
  sendPanel,
  analyticsPanel,
  actions,
  arrangement = 'stacked',
  colors,
  initialId,
  backHref,
}: {
  initialCampaigns: EmailCampaignCard[]
  /** Open this email first (the Emails list's row link), instead of the newest. */
  initialId?: string
  /** EMAIL-174: in the redesigned designer, the header leads with a back link here and the list folds away. */
  backHref?: string
  /** Phase 3: a starter-template gallery. Receives an `onUse(id)` that adds + selects the new draft. */
  templateGallery?: (onUse: (campaignId: string) => void) => ReactNode
  /** Phase 4: the send / schedule / approval panel for the selected campaign (id + current status). */
  sendPanel?: (campaignId: string, status: string) => ReactNode
  /** Phase 6: the per-campaign analytics panel for the selected campaign. */
  analyticsPanel?: (campaignId: string) => ReactNode
  /** The read + write seams. Defaults to the admin Email Studio's actions; a per-Space editor injects its
   *  own space-scoped, brand-compiling bundle. */
  actions?: EmailWorkspaceActions
  /** The editor arrangement (passed to EmailEditorPane). The Marketing editor uses 'canvas'. */
  arrangement?: 'stacked' | 'trio' | 'canvas'
  /** Brand palette for the canvas + live preview (spaceEmailColors for a Space; DAWN default otherwise). */
  colors?: EmailColors
}) {
  const act = actions ?? ADMIN_ACTIONS
  const [cards, setCards] = useState<EmailCampaignCard[]>(initialCampaigns)
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? initialCampaigns[0]?.id ?? null)
  const [loaded, setLoaded] = useState<LoadedEmailCampaign | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const reqRef = useRef(0)

  // The email list: open by default on a wide screen, folded below it. `listChoice` is the operator's own
  // toggle (null until they touch it); `wide` is null on the server, where CSS alone decides (no flash).
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(LIST_WIDE_QUERY).matches, () => null)
  const [listChoice, setListChoice] = useState<boolean | null>(null)
  const listOpen: boolean | null = selectedId == null ? true : (listChoice ?? wide)
  const toggleList = () => setListChoice(!(listOpen ?? false))
  const pick = (id: string) => {
    setSelectedId(id)
    // On a narrow screen the list folds back once an email is picked, so the editor is what shows.
    if (!window.matchMedia(LIST_WIDE_QUERY).matches) setListChoice(false)
  }

  // Load the selected campaign into the editor whenever the selection changes. The state updates live inside
  // the async `run` (not the effect body), so a newer selection's request always wins via the req guard.
  useEffect(() => {
    const req = ++reqRef.current
    async function run() {
      if (!selectedId) {
        setLoaded(null)
        return
      }
      setLoading(true)
      try {
        const data = await act.load(selectedId)
        if (req === reqRef.current) setLoaded(data)
      } catch {
        if (req === reqRef.current) setLoaded(null)
      } finally {
        if (req === reqRef.current) setLoading(false)
      }
    }
    void run()
  }, [selectedId, act])

  const refreshList = useCallback(async () => {
    const next = await act.list()
    setCards(next)
    return next
  }, [act])

  // A draft created outside the list (e.g. from the template gallery): refresh the rail and open it.
  const handleExternalSelect = useCallback(
    async (id: string) => {
      await refreshList()
      setSelectedId(id)
    },
    [refreshList],
  )

  function onNew() {
    setError(null)
    startTransition(async () => {
      const res = await act.create()
      if (isError(res)) {
        setError(res.error)
        return
      }
      await refreshList()
      setSelectedId(res.data.id)
    })
  }

  function onDuplicate(id: string) {
    if (!act.duplicate) return
    const copy = act.duplicate
    setError(null)
    startTransition(async () => {
      const res = await copy(id)
      if (isError(res)) {
        setError(res.error)
        return
      }
      await refreshList()
      setSelectedId(res.data.id)
    })
  }

  function onDelete(id: string) {
    setError(null)
    startTransition(async () => {
      const res = await act.remove(id)
      if (isError(res)) {
        setError(res.error)
        return
      }
      const next = await refreshList()
      if (selectedId === id) setSelectedId(next[0]?.id ?? null)
    })
  }

  // Keep the left-rail card label in sync as the operator edits the subject.
  const onSubjectChange = useCallback((id: string, subject: string) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, subject } : c)))
  }, [])

  const selectedCard = cards.find((c) => c.id === selectedId)
  // EMAIL-174: the redesigned designer owns the whole width; its header's back link replaces the list.
  const designerOwnsPage = Boolean(backHref) && loaded?.designer === 'v3' && selectedId != null

  return (
    <div
      data-email-studio=""
      className={`grid gap-4 ${
        designerOwnsPage
          ? ''
          : listOpen === true
          ? 'lg:grid-cols-[260px_minmax(0,1fr)]'
          : listOpen === null
            ? 'min-[1600px]:grid-cols-[260px_minmax(0,1fr)]'
            : ''
      }`}
    >
      {/* LEFT: the email list. On a wide screen it keeps its own scroll beside the editor. */}
      <aside
        id="email-studio-list"
        aria-label="Emails"
        className={`space-y-3 lg:sticky lg:top-[var(--app-header-h)] lg:max-h-[calc(100dvh-var(--app-header-h)-1.5rem)] lg:self-start lg:overflow-y-auto lg:pr-1 ${
          designerOwnsPage ? 'hidden' : listOpen === true ? '' : listOpen === null ? 'hidden min-[1600px]:block' : 'hidden'
        }`}
      >
        <button
          type="button"
          onClick={onNew}
          disabled={pending}
          className="flex w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-border py-2.5 text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text disabled:opacity-50"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
          New email
        </button>

        {error && (
          <p className="rounded-lg bg-danger-bg px-3 py-2 text-meta font-medium text-danger" role="alert">
            {error}
          </p>
        )}

        {cards.length === 0 ? (
          <p className="rounded-card border border-dashed border-border px-3 py-8 text-center text-meta text-muted">
            No emails yet. Start one above.
          </p>
        ) : (
          <ol className="space-y-1.5">
            {cards.map((card) => {
              const active = card.id === selectedId
              return (
                <li key={card.id}>
                  <div
                    className={`group flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                      active ? 'border-primary bg-primary-bg/40' : 'border-border bg-surface hover:border-border-strong'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => pick(card.id)}
                      aria-current={active}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex items-start gap-1.5">
                        <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden />
                        <span className="line-clamp-2 min-w-0 flex-1 text-body-sm font-semibold text-text">
                          {card.subject.trim() || 'Untitled'}
                        </span>
                      </span>
                      <span className="mt-1 flex items-center gap-2 pl-5 text-3xs">
                        <span className={`font-semibold uppercase tracking-wide ${statusTone(card.status)}`}>
                          {card.status}
                        </span>
                        <span className="text-subtle">{formatWhen(card.updatedAt)}</span>
                      </span>
                    </button>
                    {act.duplicate && (
                      <button
                        type="button"
                        aria-label={`Duplicate ${card.subject.trim() || 'Untitled'}`}
                        onClick={() => onDuplicate(card.id)}
                        disabled={pending}
                        className="shrink-0 rounded p-1 text-subtle opacity-0 transition-opacity hover:text-text focus:opacity-100 group-hover:opacity-100 disabled:opacity-50"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                    {card.status === 'draft' && (
                      <button
                        type="button"
                        aria-label={`Delete ${card.subject.trim() || 'Untitled'}`}
                        onClick={() => onDelete(card.id)}
                        disabled={pending}
                        className="shrink-0 rounded p-1 text-subtle opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover:opacity-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </aside>

      {/* RIGHT: the selected email's editor + phase slots */}
      <section className="min-w-0">
        {selectedId == null ? (
          <div className="flex h-full min-h-[320px] items-center justify-center rounded-2xl border border-dashed border-border">
            <p className="text-body-sm text-muted">Select an email, or start a new one.</p>
          </div>
        ) : loading || !loaded ? (
          <div className="flex h-full min-h-[320px] items-center justify-center rounded-2xl border border-border">
            <Loader2 className="h-5 w-5 animate-spin text-subtle" aria-hidden />
          </div>
        ) : (
          <div className="space-y-4">
            {(sendPanel || analyticsPanel) && (
              <div className="flex flex-wrap items-start gap-3">
                {sendPanel?.(loaded.id, cards.find((c) => c.id === loaded.id)?.status ?? 'draft')}
                {analyticsPanel?.(loaded.id)}
              </div>
            )}
            {templateGallery?.(handleExternalSelect)}
            <EmailEditorPane
              key={loaded.id}
              campaign={loaded}
              onSubjectChange={onSubjectChange}
              arrangement={arrangement}
              colors={colors}
              saveCampaign={act.save}
              sendTest={act.sendTest}
              vera={act.vera}
              // The team's shared saved sections are staff-gated: only the admin bundle (no injected actions)
              // gets them. A Space workspace keeps its saved sections in the browser (LIVE-2523).
              savedLibrary={actions ? undefined : SHARED_SAVED_LIBRARY}
              studioBar={
                designerOwnsPage && backHref ? (
                  <>
                    <Link
                      href={backHref}
                      aria-label="Back to emails"
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-surface-elevated hover:text-text"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden />
                    </Link>
                    {/* EMAIL-183: D3's header names the email; it is the page's h1 once the page title steps aside. */}
                    <span className="min-w-0">
                      <h1 className="truncate text-body font-semibold text-text">
                        {selectedCard?.subject.trim() || 'Untitled'}
                      </h1>
                      <span className={`block text-body-sm ${statusTone(selectedCard?.status ?? 'draft')}`}>
                        {statusWords(selectedCard?.status ?? 'draft')}
                      </span>
                    </span>
                  </>
                ) : arrangement === 'canvas' ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={toggleList}
                      aria-expanded={listOpen ?? undefined}
                      aria-controls="email-studio-list"
                      className="shrink-0"
                    >
                      {listOpen ? (
                        <PanelLeftClose className="h-4 w-4" aria-hidden />
                      ) : (
                        <PanelLeftOpen className="h-4 w-4" aria-hidden />
                      )}
                      Emails
                    </Button>
                    <span className="min-w-0">
                      <span className="block truncate text-body-sm font-semibold text-text">
                        {selectedCard?.subject.trim() || 'Untitled'}
                      </span>
                      <span className={`eyebrow block ${statusTone(selectedCard?.status ?? 'draft')}`}>
                        {selectedCard?.status ?? 'draft'}
                      </span>
                    </span>
                  </>
                ) : undefined
              }
            />
          </div>
        )}
      </section>
    </div>
  )
}
