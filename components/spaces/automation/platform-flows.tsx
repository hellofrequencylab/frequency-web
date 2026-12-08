import Link from 'next/link'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { relativeTime } from '@/lib/utils'
import type { FlowGroup, FlowStatus, PlatformFlow } from '@/lib/spaces/automation'

// FREQUENCY'S FLOWS (LIVE-3182). A read-only list of every email flow on the root Space, grouped by kind, one row
// per flow: name, who it is for, when it fires, status, last send, sends in the last 7 days, and where to edit it.
// A Server Component with no actions: it only renders what listPlatformFlows read. The parent shows it to staff
// on the root Space only.

const GROUPS: { group: FlowGroup; title: string }[] = [
  { group: 'campaign', title: 'Campaigns' },
  { group: 'drip', title: 'Drip sequences' },
  { group: 'lifecycle', title: 'Lifecycle emails' },
  { group: 'rule', title: 'Email rules' },
  { group: 'nurture', title: 'Subscriber nurture' },
]

const STATUS: Record<FlowStatus, { label: string; tone: BadgeTone }> = {
  on: { label: 'On', tone: 'success' },
  weak: { label: 'Weak', tone: 'warning' },
  off: { label: 'Off', tone: 'neutral' },
  broken: { label: 'Broken', tone: 'danger' },
}

export function PlatformFlows({ flows }: { flows: PlatformFlow[] }) {
  return (
    <div className="space-y-6">
      {GROUPS.map(({ group, title }) => {
        const rows = flows.filter((f) => f.group === group)
        return (
          <div key={group} className="space-y-2">
            <h3 className="text-body-sm font-semibold text-text">
              {title} <span className="font-normal text-muted">({rows.length})</span>
            </h3>
            {rows.length === 0 ? (
              <p className="text-body-sm text-muted">Nothing here yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-card border border-border">
                <table className="w-full min-w-[48rem] text-left text-body-sm">
                  <caption className="sr-only">{title}</caption>
                  <thead className="bg-surface-elevated text-2xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Flow</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">For</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Fires</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Last sent</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-semibold">Sent, 7 days</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                        <span className="sr-only">Edit</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((f) => (
                      <tr key={f.key} className="bg-surface align-top">
                        <th scope="row" className="px-4 py-2.5 font-medium text-text">
                          {f.name}
                        </th>
                        <td className="px-4 py-2.5 text-muted">{f.audience}</td>
                        <td className="px-4 py-2.5 text-muted">{f.fires}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex flex-col gap-0.5">
                            <Badge tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Badge>
                            {f.note && <span className="text-2xs text-muted">{f.note}</span>}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-subtle" title={f.lastSentAt ?? undefined}>
                          {f.lastSentAt ? relativeTime(f.lastSentAt) : 'Never'}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-text">
                          {f.sent7d === null ? <span className="text-muted">Not logged</span> : f.sent7d}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {f.editHref ? (
                            <Link href={f.editHref} className="font-medium text-primary hover:underline">
                              Edit<span className="sr-only"> {f.name}</span>
                            </Link>
                          ) : (
                            <span className="text-2xs text-muted">In code</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
