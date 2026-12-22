'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import type { OutreachInboxView } from '@/lib/comms/outreach-gmail-core'
import { resumeOutreachInbox } from '@/lib/spaces/automation-actions'

// OUTREACH INBOXES (EMAIL-112). Every Gmail outreach inbox founder outreach sends from, one row each: the
// address and domain, the warm-up week and today's cap, sends today, bounces in the last 14 days, and whether
// it is active or paused (and why). A paused inbox has a Turn back on button for the owner; the action
// re-checks who may. Shown on the root Space to staff only. No hex, no em dashes.

const STATE: Record<OutreachInboxView['state'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  paused: { label: 'Paused', tone: 'danger' },
  not_started: { label: 'Not started', tone: 'neutral' },
}

function ResumeButton({ slug, inbox }: { slug: string; inbox: OutreachInboxView }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() => {
          setError(null)
          start(async () => {
            const res = await resumeOutreachInbox(slug, inbox.id)
            if (isError(res)) setError(res.error)
            else router.refresh()
          })
        }}
      >
        Turn back on<span className="sr-only"> {inbox.address}</span>
      </Button>
      {error && <span className="text-2xs text-danger">{error}</span>}
    </span>
  )
}

export function OutreachInboxes({ slug, inboxes, canResume }: { slug: string; inboxes: OutreachInboxView[]; canResume: boolean }) {
  if (inboxes.length === 0) return <p className="text-body-sm text-muted">No outreach inboxes yet.</p>
  return (
    <div className="overflow-x-auto rounded-card border border-border">
      <table className="w-full min-w-[48rem] text-left text-body-sm">
        <caption className="sr-only">Outreach inboxes</caption>
        <thead className="bg-surface-elevated text-2xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Inbox</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Warm-up</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Sent today</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Bounces, 14 days</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">State</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {inboxes.map((m) => (
            <tr key={m.id} className="bg-surface align-top">
              <th scope="row" className="px-4 py-2.5 font-medium text-text">
                <span className="block">{m.address}</span>
                <span className="block text-2xs font-normal text-muted">{m.domain}</span>
              </th>
              <td className="px-4 py-2.5 text-muted">
                {m.warmupWeek === 0 ? 'Not started' : `Week ${m.warmupWeek}, day ${m.warmupDay}`}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-text">
                {m.sentToday} of {m.capToday}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-text">
                {m.bounces14d === null ? (
                  <span className="text-muted">Not read</span>
                ) : (
                  <>
                    {m.bounces14d}
                    {m.sent14d !== null && <span className="text-2xs text-muted"> of {m.sent14d}</span>}
                  </>
                )}
              </td>
              <td className="px-4 py-2.5">
                <span className="inline-flex flex-col gap-0.5">
                  <Badge tone={STATE[m.state].tone}>{STATE[m.state].label}</Badge>
                  {m.why && <span className="text-2xs text-muted">{m.why}</span>}
                </span>
              </td>
              <td className="px-4 py-2.5 text-right">
                {m.state === 'paused' && m.warmupWeek > 0 && canResume ? <ResumeButton slug={slug} inbox={m} /> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
