'use client'

// SENT: what went out (owner 2026-12-03: "Where can I see the marketing emails that have gone out"). One list,
// newest first, of every campaign and every day of personal outreach. Each row says when, to whom in plain words,
// how many people it reached, and how many opened and clicked, counted per person from the one delivery truth
// (lib/email-studio/campaign-delivery.ts) so it matches the Control panel. A row folds open to the email itself
// and to each person with where their copy landed. Times read in Pacific. No em dashes (voice canon).

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Mail, MessageSquare, Search } from 'lucide-react'
import { StatusChip, type StatusTone } from '@/components/admin/status'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { chipClasses } from '@/components/ui/chip'
import { cn } from '@/lib/utils'
import { formatDateMedium, formatDateShort, formatTimeShort } from '@/lib/format-date'
import { DELIVERY_STATE_LABEL, type DeliveryState } from '@/lib/email-studio/campaign-delivery'
import type { SentItem } from '@/lib/messaging/sent-log'
import { campaignPeopleAction, type CampaignPerson } from '@/app/(main)/admin/crm/marketing/sent-actions'

const TZ = 'America/Los_Angeles'

const STATE_TONE: Record<DeliveryState, StatusTone> = {
  held: 'warning',
  sent: 'neutral',
  delivered: 'info',
  opened: 'success',
  clicked: 'success',
  bounced: 'danger',
  complained: 'danger',
  failed: 'danger',
}

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '0%')

/** The row's three numbers, as words that read the same in the grid and on a phone. */
function rowNumbers(item: SentItem): { sent: string; sentHint: string | null; opened: string; clicked: string } {
  if (item.kind === 'outreach') {
    const replied = item.recipients.filter((r) => r.replied).length
    const clicked = item.recipients.filter((r) => r.clicked).length
    return {
      sent: item.recipients.length.toLocaleString(),
      sentHint: replied > 0 ? `${replied} replied` : null,
      opened: 'n/a',
      clicked: clicked.toLocaleString(),
    }
  }
  const t = item.tally
  if (!t) return { sent: '0', sentHint: null, opened: '0%', clicked: '0%' }
  return {
    sent: t.sent.toLocaleString(),
    sentHint: t.held > 0 ? `${t.held.toLocaleString()} not sent` : null,
    opened: pct(t.opened, t.sent),
    clicked: pct(t.clicked, t.sent),
  }
}

export function MarketingSentList({ items, onOpenCampaign }: { items: SentItem[]; onOpenCampaign: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => (q ? items.filter((i) => `${i.title} ${i.audience}`.toLowerCase().includes(q)) : items),
    [items, q],
  )

  if (items.length === 0) {
    return <EmptyState variant="first-use" title="Nothing has gone out yet." description="Every email you send lands here, with who got it and how it did." />
  }

  return (
    <div className="space-y-3">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search sent emails" aria-label="Search sent emails" className="pl-9 pr-3" />
      </label>

      {shown.length === 0 ? (
        <EmptyState variant="no-results" title="No sent email matches." description="Try a different word from the subject or the audience." />
      ) : (
        <div className="overflow-hidden rounded-card border border-border bg-surface" role="list" aria-label="Sent emails">
          <div className="hidden grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,13rem)_5.5rem_4.5rem_4.5rem] gap-3 border-b border-border bg-surface-elevated px-4 py-2.5 text-2xs font-semibold uppercase tracking-wide text-muted md:grid" aria-hidden>
            <span>Sent</span>
            <span>Email</span>
            <span>To</span>
            <span className="text-right">People</span>
            <span className="text-right">Opened</span>
            <span className="text-right">Clicked</span>
          </div>
          <div className="divide-y divide-border">
            {shown.map((item) => {
              const n = rowNumbers(item)
              const open = openKey === item.key
              const Icon = item.kind === 'outreach' ? MessageSquare : Mail
              return (
                <Fragment key={item.key}>
                  <div role="listitem">
                    <button
                      type="button"
                      onClick={() => setOpenKey(open ? null : item.key)}
                      aria-expanded={open}
                      className={cn(
                        'grid w-full grid-cols-1 gap-1 px-4 py-3 text-left transition-colors hover:bg-surface-elevated/50 motion-reduce:transition-none md:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,13rem)_5.5rem_4.5rem_4.5rem] md:items-center md:gap-3',
                        open && 'bg-surface-elevated/50',
                      )}
                    >
                      <span className="text-meta text-muted tabular-nums">
                        {formatDateMedium(item.sentAt, TZ)}
                        <span className="md:hidden"> · {formatTimeShort(item.sentAt, TZ)}</span>
                      </span>
                      <span className="flex min-w-0 items-center gap-2">
                        <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 text-subtle transition-transform motion-reduce:transition-none', open && 'rotate-90')} aria-hidden />
                        <Icon className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                        <span className="min-w-0 truncate text-body-sm font-semibold text-text">{item.title}</span>
                        {item.kind === 'outreach' && (
                          <StatusChip tone="brand" size="sm">
                            Outreach
                          </StatusChip>
                        )}
                      </span>
                      <span className="truncate pl-[3.25rem] text-meta text-muted md:pl-0">{item.audience}</span>
                      <span className="pl-[3.25rem] text-meta text-muted md:hidden">
                        {n.sent} people · {n.opened} opened · {n.clicked} clicked
                        {n.sentHint ? ` · ${n.sentHint}` : ''}
                      </span>
                      <span className="hidden text-right text-body-sm tabular-nums text-text md:block">
                        {n.sent}
                        {n.sentHint && <span className="block text-2xs text-muted">{n.sentHint}</span>}
                      </span>
                      <span className="hidden text-right text-body-sm tabular-nums text-muted md:block" title={item.kind === 'outreach' ? 'Personal emails carry no open tracking' : undefined}>
                        {n.opened}
                      </span>
                      <span className="hidden text-right text-body-sm tabular-nums text-muted md:block">{n.clicked}</span>
                    </button>
                  </div>
                  {open && (
                    <div className="border-t border-border bg-surface px-4 py-4">
                      {item.kind === 'campaign' && item.campaignId ? (
                        <CampaignDetail item={item} onOpen={() => onOpenCampaign(item.campaignId!)} />
                      ) : (
                        <OutreachDetail item={item} />
                      )}
                    </div>
                  )}
                </Fragment>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function CampaignDetail({ item, onOpen }: { item: SentItem; onOpen: () => void }) {
  const t = item.tally
  const [people, setPeople] = useState<CampaignPerson[] | null>(null)
  const [filter, setFilter] = useState<DeliveryState | 'all'>('all')
  const id = item.campaignId as string
  useEffect(() => {
    let live = true
    campaignPeopleAction(id).then(
      (rows) => live && setPeople(rows),
      () => live && setPeople([]),
    )
    return () => {
      live = false
    }
  }, [id])

  const counts = useMemo(() => {
    const m = new Map<DeliveryState, number>()
    for (const p of people ?? []) m.set(p.state, (m.get(p.state) ?? 0) + 1)
    return m
  }, [people])
  const list = (people ?? []).filter((p) => filter === 'all' || p.state === filter)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-meta text-muted">
          Sent {formatDateMedium(item.sentAt, TZ)} at {formatTimeShort(item.sentAt, TZ)} to {item.audience}.
          {t && t.recipients > 0 && ` ${t.delivered.toLocaleString()} of ${t.recipients.toLocaleString()} delivered${t.problems > 0 ? `, ${t.problems} bounced or failed` : ''}.`}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={onOpen}>
          <Mail className="h-4 w-4" aria-hidden /> View the email
        </Button>
      </div>
      {people === null ? (
        <p className="text-meta text-muted">Loading who got it...</p>
      ) : people.length === 0 ? (
        <p className="text-meta text-muted">This send has no per-person record. The numbers above come from what it recorded at send time.</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter people by where their email landed">
            <button type="button" className={chipClasses(filter === 'all')} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              Everyone {people.length.toLocaleString()}
            </button>
            {(Object.keys(DELIVERY_STATE_LABEL) as DeliveryState[])
              .filter((s) => counts.get(s))
              .map((s) => (
                <button key={s} type="button" className={chipClasses(filter === s)} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                  {DELIVERY_STATE_LABEL[s]} {counts.get(s)!.toLocaleString()}
                </button>
              ))}
          </div>
          <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-card border border-border">
            {list.slice(0, 300).map((p) => (
              <li key={p.email} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate text-body-sm text-text">{p.email}</span>
                <StatusChip tone={STATE_TONE[p.state]} size="sm">
                  {DELIVERY_STATE_LABEL[p.state]}
                </StatusChip>
              </li>
            ))}
            {list.length > 300 && <li className="px-3 py-2 text-meta text-muted">And {(list.length - 300).toLocaleString()} more. Filter to narrow the list.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

function OutreachDetail({ item }: { item: SentItem }) {
  const people = [...item.recipients].sort((a, b) => a.sentAt.localeCompare(b.sentAt))
  return (
    <div className="space-y-3">
      <p className="text-meta text-muted">
        Personal emails from Daniel, sent one to one on {formatDateShort(item.sentAt, TZ)}. Each one is its own thread, so open one to read exactly what that person got and any reply.
      </p>
      <ul className="divide-y divide-border rounded-card border border-border">
        {people.map((p) => (
          <li key={`${p.conversationId}:${p.sentAt}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-body-sm font-medium text-text">{p.name || p.email}</span>
              <span className="block truncate text-2xs text-muted">
                {p.name ? `${p.email} · ` : ''}
                {formatTimeShort(p.sentAt, TZ)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {p.replied && (
                <StatusChip tone="success" size="sm">
                  Replied
                </StatusChip>
              )}
              {p.clicked && (
                <StatusChip tone="info" size="sm">
                  Clicked
                </StatusChip>
              )}
              <Link href={`/admin/crm/conversations?id=${encodeURIComponent(p.conversationId)}`} className="text-meta font-semibold text-primary-strong hover:underline">
                Read it
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
