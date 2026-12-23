'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname } from 'next/navigation'
import { Check, X } from 'lucide-react'
import { getEventPeopleData, approveEventRsvp, declineEventRsvp, type EventPeopleData } from '@/app/(main)/events/admin-actions'
import { ProgressTrack } from '@/components/ui/progress-track'
import { Button } from '@/components/ui/button'
import { useEntityRailRead } from './entity-rail-data'

// In-place "People" module (ENTITY-MANAGEMENT-OVERHAUL §4, the 'people' spine cell). Renders in
// the page admin dock on /events/[slug]; the server returns null unless the caller holds
// event.editSettings, so the module shows nothing for anyone else. Summarises the RSVP roster
// (going / maybe / waitlist / +1s), the capacity fill, and the approval queue. The "open the guest
// dashboard" affordance moved to the rail's bottom BANK (ADR-515 Phase 4 — "Manage dashboard" is the
// canonical console button there), so this module keeps only the inline approve/counts work.

export function EventPeopleModule() {
  const pathname = usePathname()
  const slug = pathname.match(/^\/events\/([^/]+)/)?.[1] ?? null
  // The first read comes from the rail's one bundled request (ADR-1685); a reload calls the getter.
  const readPeople = useEntityRailRead('event', 'people', getEventPeopleData)

  const [data, setData] = useState<EventPeopleData | null>(null)
  const [loading, setLoading] = useState(true)
  const [answered, setAnswered] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!slug) return
    let active = true
    readPeople(slug)
      .then((d) => {
        if (active) {
          setData(d)
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [slug, readPeople])

  if (!slug) return null
  if (loading) {
    return <div className="h-48 animate-pulse rounded-card border border-border bg-surface-elevated/50" />
  }
  if (!data) return null

  const { analytics } = data
  const cap = analytics.capacity.capacity
  const fillPct = cap && cap > 0 ? Math.min(100, Math.round((analytics.going / cap) * 100)) : null

  // Tracked by RSVP row rather than profile: a guest request has no profile id, so a
  // profile-keyed optimistic set would collapse every guest into one `null` entry.
  function answer(rsvpId: string, action: typeof approveEventRsvp) {
    if (!data || pending) return
    startTransition(async () => {
      const res = await action(data!.eventId, slug!, rsvpId)
      if ('error' in res) {
        setError(res.error)
      } else {
        setError(null)
        setAnswered((prev) => new Set(prev).add(rsvpId))
      }
    })
  }

  const stillPending = data.pending.filter((p) => !answered.has(p.rsvpId))

  return (
    <div className="@container space-y-6">
      <section>
        {/* Counts — the roster at a glance, as a TIGHT tile row (matches the core-stats panel). */}
        <div className="grid grid-cols-2 gap-1.5 @xs:grid-cols-4">
          {[
            { label: 'Going', value: analytics.going },
            { label: 'Headcount', value: analytics.headcount },
            { label: 'Maybe', value: analytics.maybe },
            { label: 'Waitlist', value: analytics.waitlist },
          ].map((s) => (
            <div key={s.label} className="rounded-control border border-border bg-surface px-2.5 py-1.5">
              <div className="text-body-sm font-bold leading-tight text-text">{s.value}</div>
              <div className="text-2xs font-medium uppercase tracking-wide text-muted">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Capacity fill — only when the event caps attendance. */}
        <div className="mt-3 space-y-1.5">
          {cap && cap > 0 ? (
            <>
              <div className="flex items-center justify-between text-meta text-muted">
                <span>Capacity</span>
                <span className="font-medium text-text">
                  {analytics.going} / {cap}
                  {analytics.checkedIn > 0 && <span className="text-subtle"> · {analytics.checkedIn} checked in</span>}
                </span>
              </div>
              <ProgressTrack value={fillPct ?? 0} label="Seats filled" size="lg" animate />
            </>
          ) : (
            <p className="text-meta text-subtle">
              No capacity limit set{analytics.checkedIn > 0 ? ` · ${analytics.checkedIn} checked in` : ''}.
            </p>
          )}
        </div>

        {/* Approval queue — approve a guest without leaving the page. */}
        {stillPending.length > 0 && (
          <div className="mt-5 space-y-2">
            <p className="text-meta font-semibold text-text">Waiting for your approval ({stillPending.length})</p>
            <ul className="space-y-2">
              {stillPending.map((p) => (
                <li
                  key={p.rsvpId}
                  className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-2.5"
                >
                  <span className="min-w-0 truncate text-body-sm text-text">
                    {p.displayName}
                    {p.handle && <span className="text-subtle"> @{p.handle}</span>}
                  </span>
                  <span className="flex shrink-0 gap-2">
                    <Button type="button" size="sm" onClick={() => answer(p.rsvpId, approveEventRsvp)} disabled={pending}>
                      <Check className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      aria-label={`Decline ${p.displayName}`}
                      onClick={() => answer(p.rsvpId, declineEventRsvp)}
                      disabled={pending}
                    >
                      <X className="h-3.5 w-3.5" /> Decline
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p className="mt-3 text-meta font-medium text-danger">{error}</p>}
      </section>
    </div>
  )
}
