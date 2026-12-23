import { Suspense } from 'react'
import { Users, CircleDot, CalendarDays, Sparkles, Compass } from 'lucide-react'
import { AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { StatusChip } from '@/components/admin/status'
import { DataTable, type ColumnDef } from '@/components/admin/data-table'
import { TableSkeleton } from '@/components/admin/table-skeleton'
import { FreshnessNote } from '@/components/admin/freshness-note'
import { EmptyState } from '@/components/ui/empty-state'
import { NotRead } from './not-read'
import { getMarketingIntel } from '@/lib/analytics/marketing-intel'
import type { InterestDemand, GeoRow, GrowthWeek, ContentRow, LeaderRow } from '@/lib/analytics/marketing-intel'
import { getAcquisitionRollup } from '@/lib/attribution/rollup'
import type { ChannelRollupRow } from '@/lib/attribution/rollup'
import { runAcquisitionBackfill } from '@/app/(main)/admin/insights/actions'
import { Button } from '@/components/ui/button'

// The "Marketing intel" tab of the consolidated Insights suite (ADR-263) — formerly /admin/intel.
// Vera Marketing Intelligence: real-time, first-party growth / demand / geo / content / leader signal
// from the deterministic mkt_* aggregates. Deterministic, no model call. The 4-week forecast and its
// strategy list came off (LIVE-4523): they projected from single-digit weekly counts. The tab now sits on
// Insights > Members. The one-click acquisition Backfill action is preserved (runAcquisitionBackfill). Heavy
// aggregates sit behind one Suspense boundary so the shell never blocks.


function fmtDate(iso: string | null): string {
  if (!iso) return 'never'
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function IntelTab() {
  return (
    <Suspense fallback={<IntelSkeleton />}>
      <IntelContent />
    </Suspense>
  )
}

async function IntelContent() {
  const read = await Promise.all([getMarketingIntel(90, 30), getAcquisitionRollup()]).catch(() => null)
  if (!read) return <NotRead what="Growth, interest and sources" />
  const [intel, acq] = read

  const totals = intel.growth.reduce(
    (a, w) => ({
      members: a.members + w.new_members,
      circles: a.circles + w.new_circles,
      events: a.events + w.new_events,
    }),
    { members: 0, circles: 0, events: 0 },
  )


  const acqColumns: ColumnDef<ChannelRollupRow>[] = [
    { key: 'label', header: 'Channel', render: (r) => <span className="font-medium text-text">{r.label}</span> },
    { key: 'members', header: 'Members', type: 'number', render: (r) => r.members.toLocaleString() },
    { key: 'last30', header: 'New · 30d', type: 'number', render: (r) => r.last30.toLocaleString() },
    { key: 'share', header: 'Share', type: 'number', render: (r) => `${Math.round(r.share * 100)}%` },
  ]
  const demandColumns: ColumnDef<InterestDemand>[] = [
    { key: 'pillar', header: 'Pillar', render: (d) => <span className="font-medium text-text">{d.pillar}</span> },
    { key: 'interest', header: 'Channel', render: (d) => d.interest },
    { key: 'tune_ins', header: 'Tune-ins', type: 'number', render: (d) => d.tune_ins.toLocaleString() },
    { key: 'circles', header: 'Circles', type: 'number', render: (d) => d.circles.toLocaleString() },
    { key: 'members', header: 'Members', type: 'number', render: (d) => d.members.toLocaleString() },
  ]
  const geoColumns: ColumnDef<GeoRow>[] = [
    { key: 'city', header: 'City', render: (g) => <span className="font-medium text-text">{g.city}</span> },
    { key: 'circles', header: 'Circles', type: 'number', render: (g) => g.circles.toLocaleString() },
    { key: 'members', header: 'Members', type: 'number', render: (g) => g.members.toLocaleString() },
  ]
  const growthColumns: ColumnDef<GrowthWeek>[] = [
    { key: 'week', header: 'Week', render: (w) => <span className="font-medium text-text">{fmtDate(w.week)}</span> },
    { key: 'new_members', header: 'Members', type: 'number', render: (w) => w.new_members.toLocaleString() },
    { key: 'new_circles', header: 'Circles', type: 'number', render: (w) => w.new_circles.toLocaleString() },
    { key: 'new_events', header: 'Events', type: 'number', render: (w) => w.new_events.toLocaleString() },
  ]
  const contentColumns: ColumnDef<ContentRow>[] = [
    { key: 'created_at', header: 'When', render: (c) => <span className="font-medium text-text">{fmtDate(c.created_at)}</span> },
    { key: 'author', header: 'Author', render: (c) => c.author ?? 'Member' },
    { key: 'engagement_score', header: 'Score', type: 'number', render: (c) => Math.round(c.engagement_score ?? 0).toLocaleString() },
    { key: 'reactions', header: 'Reactions', type: 'number', render: (c) => (c.reactions ?? 0).toLocaleString() },
    { key: 'comments', header: 'Comments', type: 'number', render: (c) => (c.comments ?? 0).toLocaleString() },
    { key: 'excerpt', header: 'Excerpt', render: (c) => <span className="text-muted">{c.excerpt ?? ''}</span> },
  ]
  const leaderColumns: ColumnDef<LeaderRow>[] = [
    { key: 'leader', header: 'Leader', render: (l) => <span className="font-medium text-text">{l.leader ?? 'Member'}</span> },
    { key: 'role', header: 'Role', render: (l) => <StatusChip size="sm">{l.role}</StatusChip> },
    { key: 'circles', header: 'Circles', type: 'number', render: (l) => l.circles.toLocaleString() },
    { key: 'members', header: 'Members', type: 'number', render: (l) => l.members.toLocaleString() },
    { key: 'last_post', header: 'Last post', render: (l) => fmtDate(l.last_post) },
    { key: 'last_event', header: 'Last event', render: (l) => fmtDate(l.last_event) },
    { key: 'season_zaps', header: 'Zaps', type: 'number', render: (l) => (l.season_zaps ?? 0).toLocaleString() },
    { key: 'lifetime_gems', header: 'Gems', type: 'number', render: (l) => (l.lifetime_gems ?? 0).toLocaleString() },
  ]

  return (
    <>
      <AdminSection>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={`New members · ${intel.windowDays}d`} value={totals.members} icon={Users} />
          <StatCard label="New circles" value={totals.circles} icon={CircleDot} />
          <StatCard label="New events" value={totals.events} icon={CalendarDays} />
          <StatCard label="Active leaders" value={intel.leaders.length} icon={Sparkles} />
        </div>
      </AdminSection>

      <AdminSection
        title="Acquisition sources"
        description={`How members first reached us (first-touch). ${acq.attributed} of ${acq.totalMembers} attributed (${Math.round(acq.coverage * 100)}% coverage).`}
        actions={
          <form action={runAcquisitionBackfill}>
            <Button
              type="submit"
              variant="secondary"
              size="xs"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden /> Backfill from referrals + beta
            </Button>
          </form>
        }
      >
        <DataTable
          rows={acq.rows}
          getRowId={(r) => r.label}
          columns={acqColumns}
          caption="Acquisition channels by first-touch attribution."
          empty={
            <EmptyState
              variant="first-use"
              icon={Compass}
              title="No attributed members yet"
              description="New signups are tagged automatically; Backfill infers a source for existing members from referrals and their beta answers."
            />
          }
        />
      </AdminSection>

      <AdminSection
        title="Channel demand vs supply"
        description="Where tune-ins and joins outrun the circles available. The gaps are what to seed next."
      >
        <DataTable
          rows={intel.demand}
          getRowId={(d) => d.interest_slug}
          columns={demandColumns}
          caption="Demand versus supply by channel."
          empty={<EmptyState variant="first-use" icon={CircleDot} title="No demand signal yet" description="Tune-ins and joins fill this in as members engage." />}
        />
      </AdminSection>

      <AdminSection title="Where it is concentrated" description="Circles and members reached, by city.">
        <DataTable
          rows={intel.geo}
          getRowId={(g) => g.city}
          columns={geoColumns}
          caption="Reach by city."
          empty={<EmptyState variant="first-use" icon={Compass} title="No geo signal yet" description="Reach by city appears as members and circles pick a place." />}
        />
      </AdminSection>

      <AdminSection title="Growth by week">
        <DataTable
          rows={intel.growth}
          getRowId={(w) => w.week}
          columns={growthColumns}
          caption="Weekly new members, circles, and events."
          empty={<EmptyState variant="first-use" icon={Users} title="No weekly history yet" description="Weekly growth fills in as the platform accrues activity." />}
        />
      </AdminSection>

      <AdminSection title="Top content" description={`Highest-engagement posts in the last ${intel.contentDays} days.`}>
        <DataTable
          rows={intel.content}
          getRowId={(c) => c.post_id}
          columns={contentColumns}
          caption="Top content by engagement."
          empty={<EmptyState variant="first-use" icon={Sparkles} title="No content signal yet" description="High-engagement posts appear here as the community posts." />}
        />
      </AdminSection>

      <AdminSection
        title="Leader activity"
        description="Per Host, Guide, and Mentor: circle health and momentum. This is the input to each leader's seed prompts."
        actions={<FreshnessNote at={new Date()} label="Computed" />}
      >
        <DataTable
          rows={intel.leaders}
          getRowId={(l) => l.profile_id}
          columns={leaderColumns}
          density="compact"
          caption="Leader circle health and momentum."
          empty={<EmptyState variant="first-use" icon={Sparkles} title="No leader activity yet" description="Leader health appears here as Hosts, Guides, and Mentors run circles." />}
        />
      </AdminSection>
    </>
  )
}

function IntelSkeleton() {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-card bg-surface-elevated/70" />
        ))}
      </div>
      <TableSkeleton rows={6} cols={4} />
    </>
  )
}
