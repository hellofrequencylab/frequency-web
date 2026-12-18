import { Suspense } from 'react'
import { Activity, Users, Flame, TrendingUp } from 'lucide-react'
import { AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { DashArea, TileGrid, Tile } from '@/components/admin/dash'
import { DataTable, type ColumnDef } from '@/components/admin/data-table'
import { TableSkeleton } from '@/components/admin/table-skeleton'
import { FreshnessNote } from '@/components/admin/freshness-note'
import { RankList } from '@/components/admin/rank-list'
import { EmptyState } from '@/components/ui/empty-state'
import { acquisitionFunnel } from '@/lib/analytics/funnel-steps'
import { getEngagementDashboard, type FunnelStep, type EventTypeCount } from '@/lib/analytics/dashboard'
import { formatMedian } from '@/lib/create-space/funnel'
import { ProgressTrack } from '@/components/ui/progress-track'

// The "Engagement" tab of the consolidated Insights suite (ADR-263) — formerly /admin/engagement.
// The live engagement dashboard (ENGAGEMENT-MARKETING-ENGINE.md Phase B): WAM + activation, the
// activation funnel, the ledger, and the most-used pages + features. First-party aggregates only;
// the heavy aggregate sits behind one Suspense boundary so the shell never blocks.

const WINDOW_DAYS = 30
const pct = (n: number) => `${Math.round(n * 100)}%`

export function EngagementTab() {
  return (
    <Suspense fallback={<EngagementSkeleton />}>
      <EngagementContent />
    </Suspense>
  )
}

async function EngagementContent() {
  const d = await getEngagementDashboard(WINDOW_DAYS).catch(() => null)
  if (!d) return <AdminSection title="Activity unavailable"><p className="text-body-sm text-muted">The database reading could not be loaded. No activity counts are available.</p></AdminSection>

  const byTypeColumns: ColumnDef<EventTypeCount>[] = [
    { key: 'eventType', header: 'Event', render: (r) => <span className="font-mono text-meta text-text">{r.eventType}</span> },
    { key: 'events', header: 'Events', type: 'number', render: (r) => r.events.toLocaleString() },
    { key: 'actors', header: 'Members', type: 'number', render: (r) => r.actors.toLocaleString() },
  ]

  return (
    <>
      <AdminSection>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Weekly active" value={d.practice.wam} icon={Users} href="/admin/insights?tab=members" />
          <StatCard label="Verified · 7d" value={d.practice.verifiedThisWeek} icon={Flame} />
          <StatCard label="New · 30d" value={d.practice.newMembers} icon={TrendingUp} />
          <StatCard label="Activation" value={pct(d.practice.activationRate)} icon={TrendingUp} />
        </div>
      </AdminSection>

      <DashArea
        icon={Activity}
        label="Activity across steps"
        blurb="Independent activity totals for the last 30 days. These groups may contain different people and are not an ordered conversion funnel. Use Experience for linked funnels."
        footnote={<FreshnessNote at={new Date()} label="Computed" />}
      >
        <TileGrid>
          <Tile label="From arrival to coming back" span={3} caption="Our own count, no cookies and no pixels: visits that arrived from outside and answered the cookie question, then members who signed up, did a first useful thing and came back on a later day.">
            <FunnelView steps={acquisitionFunnel(d.byType)} />
          </Tile>
          <Tile label="New-member activation" span={3} caption="Induction → Vera → first circle → first practice.">
            <FunnelView steps={d.activationFunnel} />
          </Tile>
          <Tile label="Engagement activity" span={3} caption="Distinct members reaching each broad step across the app.">
            <FunnelView steps={d.funnel} />
          </Tile>
          <Tile label="Create a Space, signed out" span={3} caption={`Visits reaching each builder step (anonymous, one per tab), then members starting and finishing the launch from every door. Name to hand-over, median: ${formatMedian(d.createSpaceMedianMs)}.`}>
            <FunnelView steps={d.createSpaceFunnel} />
          </Tile>
        </TileGrid>
      </DashArea>

      <AdminSection title="Activity by type" description="Event volume and the distinct members behind it, this window.">
        <DataTable
          rows={d.byType}
          getRowId={(r) => r.eventType}
          columns={byTypeColumns}
          caption="Event volume by type."
          empty={<EmptyState variant="first-use" icon={Activity} title="No events yet in this window" description="Activity shows up here as members move through the app." />}
        />
      </AdminSection>

      <AdminSection title="Most-used surfaces" description="The pages and features carrying the most traffic this window.">
        <div className="grid gap-3.5 lg:grid-cols-2">
          <Tile label="Top pages">
            <RankList items={d.topPages} empty="No page views yet." />
          </Tile>
          <Tile label="Top features">
            <RankList items={d.topFeatures} empty="No feature events yet." />
          </Tile>
        </div>
      </AdminSection>
    </>
  )
}

function FunnelView({ steps }: { steps: FunnelStep[] }) {
  const top = Math.max(0, ...steps.map((s) => s.actors))
  if (steps.length === 0) {
    return <p className="text-body-sm text-muted">No funnel signal yet in this window.</p>
  }
  return (
    <div className="space-y-2.5">
      {steps.map((s) => {
        const width = top > 0 ? Math.round((s.actors / top) * 100) : 0
        return (
          <div key={s.eventType}>
            <div className="flex items-baseline justify-between gap-2 text-body-sm">
              <span className="truncate text-text">{s.step}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="font-semibold tabular-nums text-text">{s.actors.toLocaleString()}{s.eventType.startsWith('createspace.') ? ' visits' : ' members'}</span>
              </span>
            </div>
            <ProgressTrack value={width} label={`${s.step}, relative activity volume`} className="mt-1" />
          </div>
        )
      })}
    </div>
  )
}

function EngagementSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-card bg-surface-elevated/70" />
        ))}
      </div>
      <TableSkeleton rows={6} cols={3} />
    </>
  )
}
