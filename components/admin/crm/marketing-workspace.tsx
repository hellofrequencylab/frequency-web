'use client'

// MARKETING WORKSPACE: the client body of the CRM Marketing tab, built around the three questions the owner asks
// (2026-12-03: "This page is hella confusing" / "Where can I see the marketing emails that have gone out"):
//   Sent            what went out, newest first, with who got it and how it did (the default view)
//   Waiting on you  emails ready for your approval, or held by the email check
//   Drafts          what you are still writing, plus "improve a draft from a past email"
//   Funnels         the triggered series, when there are any
// One SegmentedControl switches them; the view rides in ?view= so a link lands on it. Composing stays the in-place
// draft-first popup ("New email", a row's "Open"), and "Draft with Vera" stays the always-visible door to the guided
// generator. Voice canon: no em dashes.

import { askConfirm } from '@/lib/ui/ask'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, Send, Sparkles, Trash2 } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { StatusChip } from '@/components/admin/status'
import { EmptyState } from '@/components/ui/empty-state'
import { FunnelCard } from '@/components/admin/messaging/messaging-console'
import { MarketingComposePopup } from '@/components/admin/crm/marketing-compose-popup'
import { emailWriteHref } from '@/lib/spaces/email-app-core'
import { MarketingSentList } from '@/components/admin/crm/marketing-sent-list'
import { deleteEmailDraft, analyzeCampaignLearningAction, applyCampaignLearningRevisionAction } from '@/app/(main)/admin/email-studio/actions'
import { CampaignLearningPanel } from '@/modules/email-design/client'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { messagingStatusMeta } from '@/lib/messaging/status'
import type { MessagingCampaignItem, MessagingFunnelItem } from '@/lib/messaging/console'
import type { SentItem } from '@/lib/messaging/control-panel'
import type { SegmentOption } from '@/modules/email-design/client'

import type { MarketingView } from '@/lib/messaging/marketing-view'

/** The campaigns still being worked on: written, scheduled or paused, never the sent ones. */
const UPCOMING = ['draft', 'scheduled', 'paused'] as const

const countLabel = (label: string, n: number) => (
  <span className="inline-flex items-center gap-1.5">
    {label}
    {n > 0 && <span className="tabular-nums text-muted">{n}</span>}
  </span>
)

export function MarketingWorkspace({
  campaigns: initialCampaigns,
  funnels,
  segments,
  sent = [],
  audienceById = {},
  waiting = null,
  waitingCount = 0,
  initialView = 'sent',
  openCampaignId,
  emailAppSlug = null,
}: {
  campaigns: MessagingCampaignItem[]
  funnels: MessagingFunnelItem[]
  segments: SegmentOption[]
  /** Everything that went out (lib/messaging/sent-log.ts). */
  sent?: SentItem[]
  /** Each campaign's audience in plain words. */
  audienceById?: Record<string, string>
  /** The server-rendered "Waiting on you" panel (the approval queue and any held outreach). */
  waiting?: React.ReactNode
  waitingCount?: number
  initialView?: MarketingView
  /** When present (the `?open=<id>` param), open that campaign straight into the composer on mount. The
   *  guided generator routes here after Vera drafts a single campaign, so the operator lands on their draft. */
  openCampaignId?: string
  /** EMAIL-201: the root Space's address when the Email app writes Frequency's emails. Then New email, a draft or a
   *  sent email, and the Sent and Drafts views open the app; the old composer popup is never mounted. */
  emailAppSlug?: string | null
}) {
  const router = useRouter()
  const [view, setView] = useState<MarketingView>(initialView)
  const [composeOpen, setComposeOpen] = useState(false)
  // undefined = compose a NEW email; a string = open THAT existing campaign in the popup.
  const [composeCampaignId, setComposeCampaignId] = useState<string | undefined>(undefined)
  const [campaigns, setCampaigns] = useState(initialCampaigns)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [learningTarget, setLearningTarget] = useState('')
  const [, startTransition] = useTransition()

  // Adopt fresh server data whenever a refresh lands new props (React's "adjust state during render" pattern for
  // prop-derived state). Optimistic local deletes don't change `initialCampaigns`, so they are never clobbered.
  const [lastInitial, setLastInitial] = useState(initialCampaigns)
  if (initialCampaigns !== lastInitial) {
    setLastInitial(initialCampaigns)
    setCampaigns(initialCampaigns)
  }

  const drafts = campaigns.filter((c) => (UPCOMING as readonly string[]).includes(c.status))
  const sentCampaigns = campaigns.filter((c) => c.status === 'sent')
  const selectedLearningTarget = drafts.find((c) => c.id === learningTarget)

  function chooseView(next: MarketingView) {
    if (emailAppSlug && (next === 'sent' || next === 'drafts')) return router.push(`/spaces/${emailAppSlug}/email/emails`)
    setView(next)
    // Keep the view in the address so a refresh or a shared link lands on it, without a navigation.
    try {
      const url = new URL(window.location.href)
      if (next === 'sent') url.searchParams.delete('view')
      else url.searchParams.set('view', next)
      window.history.replaceState(window.history.state, '', url.toString())
    } catch {
      /* the view still switches */
    }
  }

  function openNew() {
    if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug))
    setComposeCampaignId(undefined)
    setComposeOpen(true)
  }

  function openExisting(id: string) {
    if (emailAppSlug) return router.push(emailWriteHref(emailAppSlug, { edit: id }))
    setComposeCampaignId(id)
    setComposeOpen(true)
  }

  // STABLE close identity: the popup's Dialog runs a focus-trap effect keyed on [open, onClose], so a fresh onClose
  // on every render would yank focus mid-compose. On close, re-pull the server data so a new draft or a just-sent
  // status shows at once.
  const closeCompose = useCallback(() => {
    setComposeOpen(false)
    router.refresh()
  }, [router])

  // Deep-link open (`?open=<id>`): open that campaign into the composer once.
  const openedDeepLink = useRef(false)
  useEffect(() => {
    if (openCampaignId && !openedDeepLink.current) {
      openedDeepLink.current = true
      setComposeCampaignId(openCampaignId)
      setComposeOpen(true)
    }
  }, [openCampaignId])

  async function handleDelete(id: string) {
    const target = campaigns.find((c) => c.id === id)
    const label = target?.name.trim() || 'this untitled draft'
    if (!(await askConfirm(`Delete ${label}? This cannot be undone.`))) return
    setError(null)
    setDeletingId(id)
    startTransition(async () => {
      const res = await deleteEmailDraft(id)
      setDeletingId(null)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setCampaigns((prev) => prev.filter((c) => c.id !== id))
    })
  }

  const segmentsList = [
    { value: 'sent' as const, label: countLabel('Sent', sent.length) },
    { value: 'waiting' as const, label: countLabel('Waiting on you', waitingCount) },
    { value: 'drafts' as const, label: countLabel('Drafts', drafts.length) },
    ...(funnels.length > 0 || view === 'funnels' ? [{ value: 'funnels' as const, label: countLabel('Funnels', funnels.length) }] : []),
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Marketing views" value={view} onChange={chooseView} segments={segmentsList} />
        <div className="flex flex-wrap items-center gap-2">
          {/* Guided generator front door, always reachable. */}
          <Link href="/admin/marketing/messaging/new" className={buttonClasses('secondary', 'md', 'shrink-0')}>
            <Sparkles className="h-4 w-4" aria-hidden /> Draft with Vera
          </Link>
          <Button type="button" onClick={openNew} className="shrink-0">
            <Send className="h-4 w-4" aria-hidden /> New email
          </Button>
        </div>
      </div>

      {error && (
        <p className="rounded-control bg-danger-bg px-3 py-2 text-body-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {view === 'sent' && <MarketingSentList items={sent} onOpenCampaign={openExisting} />}

      {view === 'waiting' && <div className="space-y-3">{waiting}</div>}

      {view === 'drafts' && (
        <div className="space-y-4">
          {drafts.length === 0 ? (
            <EmptyState
              variant="cleared"
              title="No drafts."
              description="Start one from New email. It saves as a draft until you send it."
              action={
                <button type="button" onClick={openNew} className={buttonClasses('primary', 'sm')}>
                  New email
                </button>
              }
            />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface" aria-label="Drafts">
              {drafts.map((c) => {
                const meta = messagingStatusMeta(c.status)
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                    <button type="button" onClick={() => openExisting(c.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-body-sm font-semibold text-text">{c.name.trim() || 'Untitled email'}</span>
                      <span className="block truncate text-meta text-muted">To {audienceById[c.id] ?? c.segment}</span>
                    </button>
                    <span className="flex items-center gap-3">
                      <StatusChip tone={meta.tone} size="sm">
                        {meta.label}
                      </StatusChip>
                      <button
                        type="button"
                        onClick={() => openExisting(c.id)}
                        className="inline-flex items-center gap-1 text-meta font-semibold text-primary-strong hover:underline"
                      >
                        Open <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      {c.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          disabled={deletingId === c.id}
                          aria-label={`Delete ${c.name.trim() || 'untitled'} draft`}
                          className="rounded p-1 text-subtle transition-colors hover:text-danger disabled:opacity-50 motion-reduce:transition-none"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {!composeOpen && sentCampaigns.length > 0 && drafts.length > 0 && (
            <section className="space-y-3 rounded-card border border-border bg-surface p-4" aria-label="Learn from a past email">
              <h2 className="text-body font-semibold text-text">Improve a draft from a past email</h2>
              <p className="text-body-sm text-muted">Pick a draft and Vera reviews it against how a past send did. Applying a revision returns it to draft for fresh approval.</p>
              <label className="block space-y-1 text-body-sm text-text">
                <span>Draft</span>
                <Select value={learningTarget} onChange={(event) => setLearningTarget(event.target.value)}>
                  <option value="">Choose a draft</option>
                  {drafts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || 'Untitled email'}
                    </option>
                  ))}
                </Select>
              </label>
              {selectedLearningTarget && (
                <CampaignLearningPanel
                  key={learningTarget}
                  targetCampaignId={learningTarget}
                  sourceCampaigns={sentCampaigns.map((c) => ({ id: c.id, subject: c.name }))}
                  analyzeAction={analyzeCampaignLearningAction}
                  applyRevisionAction={applyCampaignLearningRevisionAction}
                  onApplied={() => {
                    setLearningTarget('')
                    router.refresh()
                  }}
                />
              )}
            </section>
          )}
        </div>
      )}

      {view === 'funnels' &&
        (funnels.length === 0 ? (
          <EmptyState variant="first-use" title="No funnels yet." description="A funnel is a series of emails that fires from a trigger, like joining. Build one with Draft with Vera." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {funnels.map((f) => (
              <FunnelCard key={f.id} funnel={f} />
            ))}
          </div>
        ))}

      {!emailAppSlug && <MarketingComposePopup open={composeOpen} onClose={closeCompose} segments={segments} campaignId={composeCampaignId} />}
    </div>
  )
}
