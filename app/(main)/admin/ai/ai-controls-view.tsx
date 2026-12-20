'use client'

import { History } from 'lucide-react'
import { FormSection } from '@/components/admin/form-section'
import { Banner, StatusChip } from '@/components/admin/status'
import { DataTable, type ColumnDef } from '@/components/admin/data-table'
import { GLOBAL_DAILY_CAP_USD } from '@/lib/ai/budget'
import { AiToggle } from './toggle'
import { ReindexHelpButton } from './reindex-help-button'
import { AutonomyControls } from './autonomy-controls'
import type { getAiControlsData } from './load-ai'
import type { AutonomyControlsData } from './load-autonomy'

// Presentational "AI controls" suite shared by the /admin/ai Settings page and the
// in-place Platform·AI module (ADR-149): master switch + help-index reindex + today's
// spend-vs-cap + the switch audit log. Composed from the admin kit (FormSection / Banner /
// StatusChip / DataTable). `onChanged` is passed by the embedded module so it can
// re-fetch after a toggle/reindex; the page omits it (the inner buttons fall back to a
// router refresh).

type Data = Awaited<ReturnType<typeof getAiControlsData>>
type FeatureRow = Data['rows'][number]

const fmtUsd = (n: number | null) => n === null ? 'Unavailable' : n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`
const fmtTokens = (n: number) => n.toLocaleString('en-US')
const fmtWhen =(s: string | null) =>
  s ? new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''

// Display only. The reservation transaction remains the authority on admitting paid work.
function spendLevel(used: number, cap: number): 0 | 70 | 90 | 100 {
  // Allow only machine rounding at the boundary when adding fractions of a cent.
  const percent = used / cap * 100 + Number.EPSILON * 100
  return percent >= 100 ? 100 : percent >= 90 ? 90 : percent >= 70 ? 70 : 0
}

function committed(row: FeatureRow): number {
  return row.spent + row.reserved + row.uncertain
}

function SpendWarnings({ rows }: { rows: FeatureRow[] }) {
  const total = rows.reduce((sum, row) => sum + committed(row), 0)
  const globalLevel = spendLevel(total, GLOBAL_DAILY_CAP_USD)
  const warnings = rows.filter(row => row.uncertain > 0 || spendLevel(committed(row), row.cap))
  if (!globalLevel && !warnings.length) return null
  const atCap = globalLevel === 100 || warnings.some(row => spendLevel(committed(row), row.cap) === 100)
  return (
    <Banner tone={atCap ? 'critical' : 'warning'} title={atCap ? 'AI daily cap reached' : 'Review AI usage'}>
      <ul className="list-disc pl-4">
        {globalLevel > 0 && (
          <li>All features reached {globalLevel}% of the daily cap. {fmtUsd(total)} of {fmtUsd(GLOBAL_DAILY_CAP_USD)} committed.</li>
        )}
        {warnings.map(row => {
          const level = spendLevel(committed(row), row.cap)
          return (
            <li key={row.feature}>
              <strong>{row.feature}</strong>{level > 0 && <> reached {level}% of its daily cap</>}.{' '}
              {fmtUsd(committed(row))} of {fmtUsd(row.cap)} committed.
              {row.uncertain > 0 && <> {fmtUsd(row.uncertain)} is uncertain. Check the pending requests before retrying.</>}
            </li>
          )
        })}
      </ul>
    </Banner>
  )
}

export function AiControlsView({
  data,
  autonomy,
  onChanged,
}: {
  data: Data
  autonomy?: AutonomyControlsData
  onChanged?: () => void
}) {
  const { enabled, envReady, rows, totalSpend, accountingAvailable, helpChunks, events } = data

  const usageColumns: ColumnDef<FeatureRow>[] = [
    { key: 'feature', header: 'Feature', render: (r) => <span className="text-text">{r.feature}</span> },
    {
      key: 'spent',
      header: 'Spent today',
      type: 'currency',
      render: (r) => (
        <span className={r.spent >= r.cap ? 'font-semibold text-danger' : 'text-muted'}>{fmtUsd(r.spent)}</span>
      ),
    },
    { key: 'reserved', header: 'Reserved', type: 'currency', render: (r) => fmtUsd(r.reserved) },
    { key: 'uncertain', header: 'Uncertain today', type: 'currency', render: (r) => (
      <span title={r.pendingIds.join(', ')}>{fmtUsd(r.uncertain)}{r.uncertain > 0 && <span className="sr-only"> References: {r.pendingIds.join(', ')}</span>}</span>
    ) },
    // PROG-E8 4b: the prompt-cache split, from rows that recorded it. "Not recorded" before the
    // migration is applied, or on a day with only older or embedding rows.
    { key: 'cache', header: 'Prompt cache today', render: (r) => {
      const t = r.tokens
      if (!t || t.splitRows === 0) return <span className="text-subtle">Not recorded</span>
      return (
        <span className="text-muted">
          {fmtTokens(t.cacheReadTokens)} read, {fmtTokens(t.cacheCreationTokens)} written of {fmtTokens(t.promptTokens)} prompt
          {t.unsplitRows > 0 && (
            <span className="block">Cache data for {fmtTokens(t.splitRows)} of {fmtTokens(t.splitRows + t.unsplitRows)} requests</span>
          )}
        </span>
      )
    } },
    { key: 'cap', header: 'Daily cap', type: 'currency', render: (r) => <span className="text-subtle">{fmtUsd(r.cap)}</span> },
    {
      key: 'state',
      header: 'State',
      align: 'right',
      render: (r) => {
        const level = spendLevel(committed(r), r.cap)
        if (level === 100) return <StatusChip tone="danger" size="sm">At cap</StatusChip>
        if (r.uncertain > 0) return <StatusChip tone="warning" size="sm">Review</StatusChip>
        if (level) return <StatusChip tone="warning" size="sm">{level}% reached</StatusChip>
        return <StatusChip tone="success" size="sm">OK</StatusChip>
      },
    },
  ]

  return (
    <div>
      {/* Master switch */}
      <FormSection
        title="AI features"
        description={
          <>
            The master switch for every AI surface. Backed by{' '}
            <code className="rounded bg-surface-elevated px-1">platform_flags.ai_enabled</code>. Every change is logged
            below.
          </>
        }
      >
        <div className="space-y-3">
          <AiToggle enabled={enabled} onToggled={onChanged} />
          {!envReady && (
            <Banner tone="warning" title="No ANTHROPIC_API_KEY in this environment">
              AI stays inactive even with the switch on. The live gate is the switch <strong>and</strong> the key.
            </Banner>
          )}
        </div>
      </FormSection>

      {/* Vera autonomous sending — the circuit breaker + graduation controls (default OFF). */}
      {autonomy && <AutonomyControls data={autonomy} />}

      {/* Ask Vera — help index (build/refresh the RAG corpus) */}
      <FormSection
        title="Ask Vera help index"
        description="The corpus Vera retrieves from. Build it once so Vera can answer; re-run after editing help articles (only changes re-embed)."
      >
        <ReindexHelpButton embeddedChunks={helpChunks} onReindexed={onChanged} />
      </FormSection>

      {/* Today's spend vs caps */}
      <FormSection
        title="Today's usage"
        description={
          <>
            {accountingAvailable && <>{fmtUsd(totalSpend)} spent today (UTC). </>}
            The daily cap across all features is {fmtUsd(GLOBAL_DAILY_CAP_USD)}. Committed amounts include spent, reserved and uncertain costs.
          </>
        }
      >
        {accountingAvailable ? <SpendWarnings rows={rows} /> : (
          <Banner tone="critical" title="Usage accounting is unavailable">Check the ledger before starting more paid work.</Banner>
        )}
        {rows.some((row) => row.pendingIds.length > 0) && <details className="mb-3 text-body-sm text-muted">
          <summary>Pending request references, including earlier days</summary>
          <ul className="mt-2 space-y-1">{rows.flatMap((row) => row.pendingIds.map((id) => <li key={id}>{row.feature}: <code>{id}</code></li>))}</ul>
        </details>}
        {accountingAvailable && <DataTable
          rows={rows}
          columns={usageColumns}
          getRowId={(r) => r.feature}
          caption="AI spend versus daily cap, per feature"
          density="compact"
        />}
      </FormSection>

      {/* Audit log */}
      <FormSection
        title="Switch history"
        description="Who flipped the AI master switch, and when. The audit trail for the kill switch."
      >
        {events.length === 0 ? (
          <p className="flex items-center gap-1.5 text-body-sm text-subtle">
            <History className="h-4 w-4" aria-hidden /> No changes recorded yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className="flex items-center gap-3 text-body-sm">
                <StatusChip tone={e.value ? 'success' : 'danger'} size="sm">
                  {e.value ? 'On' : 'Off'}
                </StatusChip>
                <span className="flex-1 truncate text-muted">
                  {e.who}
                  {e.source !== 'admin' && <span className="text-subtle"> · {e.source}</span>}
                </span>
                <span className="shrink-0 text-meta tabular-nums text-subtle">{fmtWhen(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </FormSection>
    </div>
  )
}
