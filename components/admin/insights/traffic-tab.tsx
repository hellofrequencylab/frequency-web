import { Suspense } from 'react'
import Link from 'next/link'
import { DashArea, TileGrid, Tile, GraphTile } from '@/components/admin/dash'
import { createAdminClient } from '@/lib/supabase/admin'
import { scanSummaryFromRpc, type QrStatsRpcPayload } from '@/lib/qr/analytics'
import { readSearchConsole } from '@/lib/site-watch/google'
import { readGaPlaces, readGaTraffic } from '@/lib/metrics/ga'
import { ReferralsSection } from './referrals-section'
import { NotRead } from './not-read'

// INSIGHTS > TRAFFIC (LIVE-4521): where visits come from, in one place. It absorbed the old Google
// Analytics tab and /admin/referrals (both redirect here), and shows the QR and NFC scan totals with a door
// to the full scan detail, which stays in QR Studio beside the codes. GA4 is read keylessly through the Site
// Watch path (lib/metrics/ga.ts); datacenter towns are left out of the town list because they are crawlers.
// The caller (the Insights page) is staff-gated.

const n = (v: number) => v.toLocaleString()

function Loading({ label }: { label: string }) {
  return <p className="mt-5 text-body-sm text-muted">Loading {label}...</p>
}

function Rows({ rows, empty }: { rows: Array<{ key: string; name: React.ReactNode; value: string; sub?: string }>; empty: string }) {
  if (!rows.length) return <p className="text-body-sm text-muted">{empty}</p>
  return (
    <ul className="space-y-1.5 text-body-sm">
      {rows.map((r) => (
        <li key={r.key} className="flex justify-between gap-3">
          <span className="min-w-0 truncate text-text">{r.name}</span>
          <span className="shrink-0 tabular-nums text-muted">{r.value}{r.sub ? <span className="text-subtle"> {r.sub}</span> : null}</span>
        </li>
      ))}
    </ul>
  )
}

async function Visits() {
  const [ga, places] = await Promise.all([readGaTraffic(), readGaPlaces()])
  if (!ga && !places) return <p className="mt-5 text-body-sm text-muted">GA4 could not be read just now.</p>
  const notes = [...new Set([...(ga?.notes ?? []), ...(places?.notes ?? [])])]
  return (
    <>
      <TileGrid>
        <Tile label="Channels">
          <Rows
            empty={ga ? 'No visits in the last 30 days.' : 'Channels could not be read just now.'}
            rows={(ga?.channels ?? []).slice(0, 8).map((c) => ({ key: c.channel, name: c.channel, value: n(c.engaged), sub: `of ${n(c.sessions)}` }))}
          />
        </Tile>
        <Tile label="Landing pages">
          <Rows
            empty={places ? 'No landing pages in the last 30 days.' : 'Landing pages could not be read just now.'}
            rows={(places?.landingPages ?? []).slice(0, 10).map((p) => ({ key: p.name, name: <span className="break-all">{p.name}</span>, value: n(p.engaged), sub: `of ${n(p.sessions)}` }))}
          />
        </Tile>
        <Tile label="Towns">
          <Rows
            empty={places ? 'No towns in the last 30 days.' : 'Towns could not be read just now.'}
            rows={(places?.cities ?? []).slice(0, 10).map((c) => ({ key: c.name, name: c.name, value: n(c.engaged), sub: `of ${n(c.sessions)}` }))}
          />
          {places && places.datacenterSessions > 0 && (
            <p className="mt-3 text-meta text-subtle">{n(places.datacenterSessions)} visits from datacenter towns left out.</p>
          )}
        </Tile>
      </TileGrid>
      {notes.length > 0 && <p className="mt-3 text-meta text-subtle">{notes.join(' ')}</p>}
    </>
  )
}

async function Search() {
  let gsc: Awaited<ReturnType<typeof readSearchConsole>> | null = null
  try {
    gsc = await readSearchConsole()
  } catch {
    gsc = null
  }
  if (!gsc) return <p className="mt-5 text-body-sm text-muted">Search Console could not be read just now.</p>
  const days = [...gsc.days].sort((a, b) => a.date.localeCompare(b.date)).slice(-28)
  const clicks = days.reduce((s, d) => s + d.clicks, 0)
  const impressions = days.reduce((s, d) => s + d.impressions, 0)
  const sitemapErrors = gsc.sitemaps.reduce((s, m) => s + m.errors, 0)
  return (
    <TileGrid>
      <GraphTile label="Clicks from Google search" value={n(clicks)}>
        <p className="text-meta text-muted">Last 28 days Google reports (it runs about two days behind).</p>
      </GraphTile>
      <GraphTile label="Times shown in search" value={n(impressions)}>
        <p className="text-meta text-muted">Same 28 days.</p>
      </GraphTile>
      <Tile label="Sitemap">
        <p className="text-body-sm text-text">{sitemapErrors ? `${n(sitemapErrors)} sitemap errors` : 'No sitemap errors'}</p>
        <p className="text-meta text-muted">Site Watch resubmits the sitemap when Google has not read it lately.</p>
      </Tile>
    </TileGrid>
  )
}

async function Scans() {
  const db = createAdminClient()
  const [{ data: payload, error }, { data: codes }] = await Promise.all([
    db.rpc('qr_stats_summary', { p_days: 30 }),
    db.from('qr_codes').select('id, slug, title'),
  ])
  if (error) return <NotRead what="Scans and taps" />
  const { summary } = scanSummaryFromRpc(payload as QrStatsRpcPayload | null)
  const byId = new Map((codes ?? []).map((c) => [c.id, c]))
  const top = [...summary.perCode.values()].sort((a, b) => b.total - a.total).slice(0, 6)
  return (
    <TileGrid>
      <GraphTile label="Scans and taps, 30 days" value={n(summary.total)}>
        <p className="text-meta text-muted">{n(summary.byMedium.qr)} printed QR, {n(summary.byMedium.nfc)} NFC tag taps.</p>
      </GraphTile>
      <Tile label="Busiest codes" span={2}>
        <Rows
          empty="No scans in the last 30 days."
          rows={top.map((c) => {
            const code = byId.get(c.codeId)
            return { key: c.codeId, name: code?.title || code?.slug || 'Unnamed code', value: n(c.total) }
          })}
        />
        <p className="mt-3 text-meta">
          <Link href="/admin/qr/stats" className="font-medium text-primary-strong hover:underline">Every scan, place and code in QR Studio</Link>
        </p>
      </Tile>
    </TileGrid>
  )
}

export function TrafficTab() {
  return (
    <>
      <DashArea label="Visits, last 30 days" blurb="Engaged visits (10 seconds, two pages or a key action) out of all visits, from GA4, production site only.">
        <Suspense fallback={<Loading label="GA4" />}><Visits /></Suspense>
      </DashArea>
      <DashArea label="Google search" blurb="What people saw and clicked in Google search, from Search Console.">
        <Suspense fallback={<Loading label="Search Console" />}><Search /></Suspense>
      </DashArea>
      <DashArea label="QR codes and NFC tags" blurb="Printed codes and tapped tags that brought someone to the site.">
        <Suspense fallback={<Loading label="scans" />}><Scans /></Suspense>
      </DashArea>
      {/* The Referrals menu link lands here (/admin/insights?tab=traffic#referrals). */}
      <div id="referrals" className="scroll-mt-24">
        <Suspense fallback={<Loading label="referrals" />}><ReferralsSection /></Suspense>
      </div>
    </>
  )
}
