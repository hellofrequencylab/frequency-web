import { HOME_TZ } from '@/lib/time/home-zone'
import { AlertOctagon, AlertTriangle, Info, Radar } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { ExperienceSpeed } from '../insights/experience-tab'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { NotRead } from '@/components/admin/insights/not-read'
import { Badge } from '@/components/ui/badge'
import { readSiteWatch, type SiteWatchFindingView } from '@/lib/site-watch/run'
import { Button } from '@/components/ui/button'
import { markGuidanceReviewedAction } from './actions'

export const metadata = { title: 'Site watch · Admin' }

// Site Watch (OPS-SW-1), shown as Insights > Site health (LIVE-4522): the daily read of GA4, Search Console, real-visitor speed, email delivery,
// payments, crons and a live self-check, as one list of what drifted. Read-only. The nightly job
// (app/api/cron/site-watch) writes the rows and applies the safe fixes; Vera reads the same rows.
export const dynamic = 'force-dynamic'

const GROUPS = [
  { severity: 'critical', title: 'Fix today', icon: AlertOctagon },
  { severity: 'warn', title: 'Worth a look', icon: AlertTriangle },
  { severity: 'info', title: 'FYI', icon: Info },
] as const

function when(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone: HOME_TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function FindingRow({ f }: { f: SiteWatchFindingView }) {
  return (
    <li className="border-b border-border py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-text">{f.title}</p>
        {f.status === 'fixed' && <Badge tone="success">Auto-fixed</Badge>}
        {f.seen_count > 1 && <Badge>Seen {f.seen_count} days</Badge>}
      </div>
      {f.detail && <p className="mt-1 text-body-sm text-muted">{f.detail}</p>}
      {f.fix?.action && <p className="mt-1 text-body-sm text-muted">{f.fix.ok ? 'Done: ' : 'Tried and failed: '}{f.fix.action}.</p>}
      <p className="mt-1 text-meta text-muted">First seen {when(f.first_seen_at)} · last seen {when(f.last_seen_at)}</p>
      {f.kind === 'guidance.review' && (
        <form action={markGuidanceReviewedAction} className="mt-2">
          <input type="hidden" name="id" value={f.fingerprint.slice('guidance:review:'.length)} />
          <Button type="submit" variant="secondary" size="sm">Mark reviewed</Button>
        </form>
      )}
    </li>
  )
}

export default async function SiteWatchPage() {
  await requireAdmin('admin')
  const watch = await readSiteWatch().catch(() => null)
  const { findings, lastRun } = watch ?? { findings: [], lastRun: null }
  const count = (s: string) => findings.filter((f) => f.severity === s).length
  const down = lastRun ? Object.entries(lastRun.sources ?? {}).filter(([, v]) => v !== 'ok').map(([k]) => k) : []

  return (
    <AdminTemplate
      eyebrow="Vera AI"
      title="Insights"
      description="Site health. Every morning Site Watch reads GA4, Search Console, real-visitor speed, email delivery, payments, crons and the live site, flags what drifted from normal and fixes what is safe to fix on its own."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/site-watch" />

      <div className="space-y-8">
        {!watch && <NotRead what="Site Watch" />}
        {watch && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Fix today" value={count('critical')} icon={AlertOctagon} />
          <StatCard label="Worth a look" value={count('warn')} icon={AlertTriangle} />
          <StatCard label="FYI" value={count('info')} icon={Info} />
          <StatCard label="Last check" value={lastRun ? when(lastRun.ran_at) : 'Not yet'} icon={Radar} detail={down.length ? `Could not read: ${down.join(', ')}` : lastRun ? 'Every source answered' : 'Runs at 4:30 AM Pacific'} />
        </div>}
        {!watch ? null : findings.length === 0 ? (
          <EmptyState variant="cleared" title="Nothing open" description={lastRun ? 'Traffic, search, speed, email, payments and crons all look normal.' : 'Site Watch has not run yet. The first check runs at 4:30 AM Pacific.'} />
        ) : (
          GROUPS.map((g) => {
            const rows = findings.filter((f) => f.severity === g.severity)
            if (!rows.length) return null
            return (
              <section key={g.severity} aria-labelledby={`sw-${g.severity}`}>
                <SectionHeader id={`sw-${g.severity}`} title={g.title} count={rows.length} />
                <ul>{rows.map((f) => <FindingRow key={f.fingerprint} f={f} />)}</ul>
              </section>
            )
          })
        )}
        {/* Page speed against budget, moved from the old Insights Experience tab (LIVE-4522). */}
        <ExperienceSpeed />
      </div>
    </AdminTemplate>
  )
}
