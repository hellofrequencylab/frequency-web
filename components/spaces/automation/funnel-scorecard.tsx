import type { FunnelScorecard as Card, ScorecardRow } from '@/lib/funnels/scorecard'

// THE WEEKLY FUNNEL SCORECARD (LIVE-3238). Two small read-only tables for staff on the root Space: the
// funnel's steps, then where new people came from, each counted for the last 7 days beside the 7 before.
// A Server Component with no actions: it only renders what loadFunnelScorecard read.

function change(row: ScorecardRow): string {
  const d = row.now - row.before
  if (d === 0) return 'Same'
  return d > 0 ? `Up ${d}` : `Down ${Math.abs(d)}`
}

function Table({ caption, first, rows }: { caption: string; first: string; rows: ScorecardRow[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border">
      <table className="w-full min-w-[28rem] text-left text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-elevated text-2xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">{first}</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Last 7 days</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">7 days before</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Change</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.key} className="bg-surface">
              <th scope="row" className="px-4 py-2.5 font-medium text-text">{r.label}</th>
              <td className="px-4 py-2.5 text-right tabular-nums text-text">{r.now}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-muted">{r.before}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-muted">{change(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function FunnelScorecard({ card }: { card: Card }) {
  return (
    <div className="space-y-4">
      <Table caption="Funnel steps, last 7 days against the 7 days before" first="Step" rows={card.steps} />
      <div className="space-y-2">
        <h3 className="text-body-sm font-semibold text-text">Where new people came from</h3>
        {card.channels.length === 0 ? (
          <p className="text-body-sm text-muted">Nobody started joining in the last 14 days.</p>
        ) : (
          <Table caption="New people by the channel that first brought them" first="Channel" rows={card.channels} />
        )}
      </div>
    </div>
  )
}
