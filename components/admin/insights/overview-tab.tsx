import { Suspense } from 'react'
import Link from 'next/link'
import { Activity, AlertTriangle, Compass, Filter, Gauge } from 'lucide-react'
import { DashArea, TileGrid, Tile, GraphTile } from '@/components/admin/dash'
import { WeekBars } from '@/components/admin/spark-charts'
import { ProgressTrack } from '@/components/ui/progress-track'
import { loadActivityFeed } from '@/lib/admin/activity-feed'
import { readSiteWatch } from '@/lib/site-watch/run'
import { NotRead } from './not-read'
import { changeLine } from '@/lib/metrics/core'
import type { MetricReading } from '@/lib/metrics/scoreboard'
import { loadScoreboard } from '@/lib/metrics/scoreboard'
import { readFunnel, readJoinSources, FUNNEL_DAYS } from '@/lib/metrics/funnel'
import { readGaTraffic } from '@/lib/metrics/ga'
import { dollars } from '@/lib/ops/money-core'

// THE INSIGHTS DASHBOARD (LIVE-4520, owner 2026-12-18: "a clean, focused dashboard and sub pages"). One
// screen that answers "how was this week": five scoreboard numbers, one funnel, where people came from, what
// needs attention, and the latest activity. Every number comes from lib/metrics, real people by default, and
// every block opens the page behind it. Each block streams in its own Suspense so a slow source (GA4) never
// holds the rest.

const fmt = (r: MetricReading, n: number) => (r.def.unit === 'cents' ? dollars(n) : n.toLocaleString())

function Loading({ label }: { label: string }) {
  return <p className="mt-5 text-body-sm text-muted">Loading {label}...</p>
}

async function Scoreboard() {
  const board = await loadScoreboard()
  const tiles = [board.metrics.visitors, board.metrics.new_members, board.metrics.rsvps, board.metrics.active_hosts, board.metrics.mrr]
  return (
    <TileGrid>
      {tiles.map((m) => {
        const c = m.comparison
        if (!m.available || !c) {
          return (
            <Tile key={m.def.key} label={m.def.label}>
              <p className="text-body-sm text-muted">{m.note ?? 'Not available right now.'}</p>
            </Tile>
          )
        }
        const caption = changeLine(c) ?? (c.target !== null ? `Target ${fmt(m, c.target)}` : undefined)
        const raw = m.rawCurrent !== null && m.rawCurrent !== c.current ? `${fmt(m, m.rawCurrent)} with nothing left out` : null
        return (
          <GraphTile key={m.def.key} label={m.def.label} value={<Link href={m.def.href} className="hover:underline">{fmt(m, c.current)}</Link>} caption={caption}>
            {m.series.length > 1 ? (
              <div className="h-14" title={m.series.map((p) => `${p.label}: ${fmt(m, p.value)}`).join(', ')}>
                <WeekBars values={m.series.map((p) => p.value)} />
              </div>
            ) : (
              <p className="text-meta text-muted">{m.def.sentence}</p>
            )}
            {raw && <p className="mt-2 text-meta text-subtle">{raw}</p>}
          </GraphTile>
        )
      })}
    </TileGrid>
  )
}

async function Funnel() {
  const f = await readFunnel()
  return (
    <TileGrid>
      <Tile span={3}>
        <ol className="space-y-3">
          {f.steps.map((s) => (
            <li key={s.key} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3">
              <span className="text-body-sm font-semibold text-text">{s.label}</span>
              <ProgressTrack value={s.width * 100} minVisible={s.count ? 1.5 : 0} label={`${s.label}: ${s.count ?? 'not available'}`} />
              <span className="text-right text-body-sm tabular-nums text-text">
                {s.count === null ? 'Not available' : s.count.toLocaleString()}
                {s.keptPercent !== null && <span className="ml-2 text-meta text-muted">{s.keptPercent}% of the step before</span>}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-meta text-subtle">Visited counts visits; the steps after it count people. A percentage shows only when the step before has 10 or more.</p>
      </Tile>
    </TileGrid>
  )
}

async function Sources() {
  const [ga, f] = await Promise.all([readGaTraffic(), readFunnel()])
  const joins = await readJoinSources(f.joinedIds)
  return (
    <TileGrid>
      <Tile label="Engaged visits by channel" span={1}>
        {ga ? (
          <ul className="space-y-1.5 text-body-sm">
            {ga.channels.slice(0, 6).map((c) => (
              <li key={c.channel} className="flex justify-between gap-3"><span className="text-text">{c.channel}</span><span className="tabular-nums text-muted">{c.engaged.toLocaleString()}</span></li>
            ))}
          </ul>
        ) : <p className="text-body-sm text-muted">GA4 could not be read just now.</p>}
      </Tile>
      <Tile label="Joins by first source" span={2}>
        {joins === null ? <p className="text-body-sm text-muted">Source tags could not be read just now.</p> : joins.rows.length === 0 && joins.untagged === 0 ? (
          <p className="text-body-sm text-muted">Nobody joined in the last {FUNNEL_DAYS} days.</p>
        ) : (
          <ul className="space-y-1.5 text-body-sm">
            {joins.rows.slice(0, 6).map((r) => (
              <li key={r.label} className="flex justify-between gap-3"><span className="text-text">{r.label}</span><span className="tabular-nums text-muted">{r.members.toLocaleString()}</span></li>
            ))}
            {joins.untagged > 0 && <li className="flex justify-between gap-3"><span className="text-muted">No source recorded</span><span className="tabular-nums text-muted">{joins.untagged.toLocaleString()}</span></li>}
          </ul>
        )}
      </Tile>
    </TileGrid>
  )
}

const SEVERITY_ORDER: Record<string, number> = { critical: 0, warn: 1, info: 2 }

async function Attention() {
  const watch = await readSiteWatch().catch(() => null)
  if (!watch) return <NotRead what="Site Watch" />
  const { findings, lastRun } = watch
  const open = findings.filter((x) => x.status === 'open' && x.severity !== 'info').sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3)).slice(0, 3)
  return (
    <TileGrid>
      <Tile span={3} caption={lastRun ? undefined : 'Site Watch has not run yet.'}>
        {open.length === 0 ? (lastRun &&
          <p className="text-body-sm text-text">Nothing needs attention. Site Watch found no open problems on its last run.</p>
        ) : (
          <ul className="space-y-2 text-body-sm">
            {open.map((x) => (
              <li key={x.fingerprint}>
                <span className="font-semibold text-text">{x.severity === 'critical' ? 'Fix today: ' : 'Worth a look: '}</span>
                <span className="text-text">{x.title}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/site-watch" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Site Watch</Link>
      </Tile>
    </TileGrid>
  )
}

async function Latest() {
  const { items } = await loadActivityFeed({ days: 1, filter: null, limit: 5 })
  return (
    <TileGrid>
      <Tile span={3}>
        {items.length > 0 ? (
          <ul className="space-y-1 text-body-sm text-text">
            {items.slice(0, 5).map((item) => (
              <li key={item.id} className="truncate">
                {item.actor && <span className="font-semibold">{item.actor.label} </span>}
                {item.verb}
                {item.subject && <span className="font-semibold"> {item.subject.label}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-body-sm text-muted">Nothing new in the last day.</p>}
        <Link href="/admin/activity?days=1" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Activity</Link>
      </Tile>
    </TileGrid>
  )
}

export function OverviewTab() {
  return (
    <div className="space-y-10">
      <DashArea icon={Gauge} label="This week" blurb="The last 7 whole days against the 7 before, Pacific time. Real people only: staff, tests, system accounts and unconfirmed sign-ups are left out." footnote="Each number is defined once in lib/metrics. Click a number to open the page behind it.">
        <Suspense fallback={<Loading label="the scoreboard" />}><Scoreboard /></Suspense>
      </DashArea>
      <DashArea icon={Filter} label={`The funnel, last ${FUNNEL_DAYS} days`} blurb="From a visit to paying, for the people who joined in the window.">
        <Suspense fallback={<Loading label="the funnel" />}><Funnel /></Suspense>
      </DashArea>
      <DashArea icon={Compass} label="Where people came from" blurb={`Engaged visits by GA4 channel, and the first source recorded for each person who joined, last ${FUNNEL_DAYS} days.`}>
        <Suspense fallback={<Loading label="sources" />}><Sources /></Suspense>
      </DashArea>
      <DashArea icon={AlertTriangle} label="Needs attention" blurb="The worst open Site Watch findings, at most three." href="/admin/site-watch" hrefLabel="Site Watch">
        <Suspense fallback={<Loading label="Site Watch" />}><Attention /></Suspense>
      </DashArea>
      <DashArea icon={Activity} label="Latest" blurb="The newest sales, content and people from the last day." href="/admin/activity" hrefLabel="All activity">
        <Suspense fallback={<Loading label="activity" />}><Latest /></Suspense>
      </DashArea>
    </div>
  )
}
