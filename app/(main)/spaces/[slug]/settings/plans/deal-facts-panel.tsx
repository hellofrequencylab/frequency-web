// A DEAL'S FACTS AT THE TOP OF ITS CARD (LIVE-3195, owner 2026-12-08: "Deals are still fucked with no info"):
// where it came from, the email, what they do, the stage, and the dates that matter, read on the server
// (lib/crm/pipeline.ts loadDealFacts). Plain markup, safe in the client drawer.

import type { DealFacts } from '@/lib/crm/deal-facts-core'
import { HOME_TZ } from '@/lib/time/home-zone'

function day(iso: string | null | undefined, timeZone = HOME_TZ): string | null {
  if (!iso) return null
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: iso.length === 10 ? 'UTC' : timeZone }).format(d)
}

export function DealFactsPanel({ facts }: { facts: DealFacts }) {
  const next = day(facts.nextAt)
  const rows: [string, string][] = [
    ['Source', facts.source],
    ['Email', facts.email ?? 'No email yet'],
    ['What they do', facts.about ?? 'Not known yet'],
    ['Priority', facts.priority ? (facts.replied ? 'Replied' : 'Added by hand') : 'Scraped, no reply yet'],
    ['Added', day(facts.addedAt) ?? ''],
    ['Last emailed', day(facts.lastEmailedAt) ?? 'Not yet'],
    ['Last reply', day(facts.lastReplyAt) ?? 'None yet'],
    ['Next', next ? `${facts.nextLabel ?? 'Next'} ${next}` : 'Nothing scheduled'],
  ]
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-control border border-border bg-surface-elevated p-3 text-body-sm" data-deal-facts>
      {rows.map(([k, v]) => (
        <div key={k} className={k === 'What they do' || k === 'Email' ? 'col-span-2' : undefined}>
          <dt className="text-meta text-muted">{k}</dt>
          <dd className="break-words font-semibold text-text">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
