import { Suspense } from 'react'
import { Crosshair, Search, Trophy, Users } from 'lucide-react'
import { DashArea, TileGrid, Tile } from '@/components/admin/dash'
import { Button } from '@/components/ui/button'
import { NotRead } from '@/components/admin/insights/not-read'
import { SeoEditForm } from '@/components/admin/insights/seo-edit-form'
import { chipClasses } from '@/components/ui/chip'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { addSeoCompetitorAction, addSeoKeywordAction, removeSeoCompetitorAction, removeSeoKeywordAction } from '@/app/(main)/admin/insights/seo-actions'
import { briefError, log } from '@/lib/log'
import { competitorFor, MAX_ACTIVE_KEYWORDS, movement, movers, standings, unlistedAboveUs, type CheckRow } from '@/lib/seo-tracker/core'
import { readSearchQueries } from '@/lib/seo-tracker/gsc'
import { listCompetitors, loadKeywordHistory } from '@/lib/seo-tracker/store'

// THE INSIGHTS SEARCH TAB (LIVE-4540, owner 2026-12-18: "track mine in comparison to competition"). Two halves:
//   1. Our own Google searches from Search Console (queries, positions, who moved), last 28 days against the 28
//      before. The click and impression totals stay on the Traffic tab.
//   2. Our position against the competitor list for each watched keyword, from the weekly rank check
//      (lib/seo-tracker/run.ts), plus the sites that keep ranking above us that nobody has listed yet.
// The watch list and the competitor list are edited here. Each block streams in its own Suspense.

/** The path of a Search Console page URL, for display (a non-URL is shown as it came). */
function pagePath(page: string): string {
  try {
    const u = new URL(page)
    return `${u.pathname}${u.search}` || '/'
  } catch {
    return page
  }
}
const pos = (n: number | null | undefined) => (n === null || n === undefined ? 'Not in top 100' : `#${Math.round(n)}`)

function Change({ delta }: { delta: number | null }) {
  if (delta === null || Math.abs(delta) < 1) return null
  const up = delta > 0
  return <span className={up ? 'ml-2 text-meta text-success' : 'ml-2 text-meta text-danger'}>{up ? 'up' : 'down'} {Math.abs(Math.round(delta))}</span>
}

function Loading({ label }: { label: string }) {
  return <p className="mt-5 text-body-sm text-muted">Loading {label}...</p>
}

const th = 'px-2 py-1.5 text-left text-meta font-semibold text-muted'
const td = 'px-2 py-1.5 text-body-sm text-text'

async function OurSearches() {
  const gsc = await readSearchQueries()
  if (!gsc) return <TileGrid><Tile span={3}><p className="text-body-sm text-muted">Search Console could not be read just now.</p></Tile></TileGrid>
  const top = [...gsc.queries].sort((a, b) => b.impressions - a.impressions).slice(0, 20)
  const m = movers(gsc.queries)
  const pages = [...gsc.pages].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 8)
  return (
    <TileGrid>
      <Tile label="Top searches that showed you" span={2} caption={`${gsc.range.startDate} to ${gsc.range.endDate}. Position is Google's average; change is against the 28 days before.`}>
        {top.length === 0 ? <p className="text-body-sm text-muted">No searches recorded yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className={th}>Search</th><th className={th}>Position</th><th className={`${th} text-right`}>Clicks</th><th className={`${th} text-right`}>Shown</th></tr></thead>
              <tbody>
                {top.map((q) => (
                  <tr key={q.query} className="border-t border-border">
                    <td className={td}>{q.query}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{pos(q.position)}<Change delta={q.prevPosition === null ? null : q.prevPosition - q.position} /></td>
                    <td className={`${td} text-right tabular-nums`}>{q.clicks}</td>
                    <td className={`${td} text-right tabular-nums`}>{q.impressions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tile>
      <Tile label="Who moved" span={1} caption="Searches shown 10 or more times, by change in average position.">
        {m.up.length === 0 && m.down.length === 0 ? <p className="text-body-sm text-muted">No real movement this month.</p> : (
          <ul className="space-y-1.5 text-body-sm">
            {m.up.map((q) => <li key={`u-${q.query}`} className="flex justify-between gap-3"><span className="truncate text-text">{q.query}</span><span className="whitespace-nowrap tabular-nums text-success">{pos(q.prevPosition)} to {pos(q.position)}</span></li>)}
            {m.down.map((q) => <li key={`d-${q.query}`} className="flex justify-between gap-3"><span className="truncate text-text">{q.query}</span><span className="whitespace-nowrap tabular-nums text-danger">{pos(q.prevPosition)} to {pos(q.position)}</span></li>)}
          </ul>
        )}
      </Tile>
      <Tile label="Pages Google sends people to" span={3}>
        {pages.length === 0 ? <p className="text-body-sm text-muted">No pages recorded yet.</p> : (
          <ul className="space-y-1.5 text-body-sm">
            {pages.map((p) => (
              <li key={p.query} className="flex justify-between gap-3">
                <span className="truncate text-text">{pagePath(p.query)}</span>
                <span className="whitespace-nowrap tabular-nums text-muted">{p.clicks} clicks, {p.impressions} shown, {pos(p.position)}</span>
              </li>
            ))}
          </ul>
        )}
      </Tile>
    </TileGrid>
  )
}

/** The stored lists, or null when they could not be read: an empty list is a fact, a failed read is not (LIVE-4668). */
const orNull = <T,>(read: Promise<T>): Promise<T | null> => read.catch((e) => {
  log.error('insights.seo_read_failed', { error: briefError(e) })
  return null
})

export async function Competition() {
  const [history, competitors] = await Promise.all([orNull(loadKeywordHistory()), orNull(listCompetitors())])
  if (!history || !competitors) return <NotRead what="The rank checks" />
  const checks = history.map((h) => h.latest).filter((c): c is CheckRow => c !== null)
  const pending = history.some((h) => h.pending)
  if (checks.length === 0) {
    return (
      <TileGrid>
        <Tile span={3}>
          <p className="text-body-sm text-text">{pending ? 'The first rank check is running. Results show here tomorrow.' : 'No rank check has run yet.'}</p>
          {!pending && <p className="mt-2 text-meta text-muted">The weekly check reads the Google top 100 for every watched keyword below. It starts once the rank data service is connected (docs/RUNBOOKS.md, SEO rank check).</p>}
        </Tile>
      </TileGrid>
    )
  }
  const { us, rivals } = standings(checks, competitors)
  const others = unlistedAboveUs(checks, competitors)
  const latestDay = checks.map((c) => c.checkedOn).sort().at(-1)
  return (
    <TileGrid>
      <Tile label="Scoreboard" span={2} caption={`${checks.length} keywords, checked ${latestDay}. "Above you" counts keywords where their best result beats yours.`}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>Site</th><th className={`${th} text-right`}>On page one</th><th className={`${th} text-right`}>In top 100</th><th className={`${th} text-right`}>Average spot</th><th className={`${th} text-right`}>Above you</th></tr></thead>
            <tbody>
              {[us, ...rivals].map((s, i) => (
                <tr key={s.domain} className="border-t border-border">
                  <td className={`${td} ${i === 0 ? 'font-semibold' : ''}`}>{s.label}<span className="ml-2 text-meta text-subtle">{s.domain}</span></td>
                  <td className={`${td} text-right tabular-nums`}>{s.top10}</td>
                  <td className={`${td} text-right tabular-nums`}>{s.ranked}</td>
                  <td className={`${td} text-right tabular-nums`}>{s.avgPosition === null ? '-' : s.avgPosition}</td>
                  <td className={`${td} text-right tabular-nums`}>{i === 0 ? '' : s.aboveUs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Tile>
      <Tile label="Also ranking above you" span={1} caption="Sites not on your list that beat you most often. Add the real competitors below.">
        {others.length === 0 ? <p className="text-body-sm text-muted">Nobody new.</p> : (
          <ul className="space-y-1.5 text-body-sm">
            {others.map((o) => <li key={o.domain} className="flex justify-between gap-3"><span className="truncate text-text">{o.domain}</span><span className="tabular-nums text-muted">{o.keywords}</span></li>)}
          </ul>
        )}
      </Tile>
    </TileGrid>
  )
}

export async function Keywords() {
  const [history, competitors, gsc] = await Promise.all([orNull(loadKeywordHistory()), orNull(listCompetitors()), readSearchQueries()])
  if (!history || !competitors) return <NotRead what="The watched keywords" />
  const gscPos = new Map((gsc?.queries ?? []).map((q) => [q.query, q.position]))
  const rows = [...history].sort((a, b) => (a.latest?.ourPosition ?? 999) - (b.latest?.ourPosition ?? 999) || a.keyword.localeCompare(b.keyword))
  return (
    <TileGrid>
      <Tile span={3} caption={`${history.length} of ${MAX_ACTIVE_KEYWORDS} watched. Local searches are read from San Diego, the rest from the whole country. Search Console is your 28-day average, where you were shown.`}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>Keyword</th><th className={th}>You (weekly check)</th><th className={th}>Search Console</th><th className={th}>Top competitor</th><th className={th}>Number one</th><th className={th}><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {rows.map((k) => {
                const top = k.latest?.results.find((r) => competitorFor(r.domain, competitors))
                const first = k.latest?.results[0]
                return (
                  <tr key={k.id} className="border-t border-border align-top">
                    <td className={td}>{k.keyword}<span className="ml-2 text-meta text-subtle">{k.intent}{k.source === 'search_console' ? ', from Search Console' : ''}</span></td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{k.latest ? <>{pos(k.latest.ourPosition)}<Change delta={movement(k.latest.ourPosition, k.previousPosition)} /></> : <span className="text-muted">{k.pending ? 'Checking' : 'Not checked yet'}</span>}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{gscPos.has(k.keyword) ? pos(gscPos.get(k.keyword)) : <span className="text-muted">-</span>}</td>
                    <td className={td}>{top ? `${competitorFor(top.domain, competitors)?.label} ${pos(top.position)}` : <span className="text-muted">-</span>}</td>
                    <td className={`${td} max-w-[14rem] truncate`}>{first ? <a href={first.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{first.domain}</a> : <span className="text-muted">-</span>}</td>
                    <td className={`${td} text-right`}>
                      <SeoEditForm action={removeSeoKeywordAction.bind(null, k.id)}><Button type="submit" variant="ghost" size="sm">Stop watching</Button></SeoEditForm>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-5"><SeoEditForm action={addSeoKeywordAction} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <label className="block text-meta font-semibold text-muted">Add keywords (one per line)
            <Textarea name="keywords" rows={2} required maxLength={3000} placeholder="sound bath carlsbad" className="mt-1" />
          </label>
          <label className="block text-meta font-semibold text-muted">Who searches it
            <Select name="intent" defaultValue="local" className="mt-1" options={[{ value: 'local', label: 'Local (San Diego)' }, { value: 'host', label: 'Hosts (whole US)' }, { value: 'brand', label: 'Brand (whole US)' }, { value: 'other', label: 'Other (whole US)' }]} />
          </label>
          <Button type="submit" variant="secondary">Watch</Button>
        </SeoEditForm></div>
      </Tile>
    </TileGrid>
  )
}

export async function Competitors() {
  const competitors = await orNull(listCompetitors())
  if (!competitors) return <NotRead what="The competitors" />
  return (
    <TileGrid>
      <Tile span={3} caption="A subdomain counts as its site, so events.meetup.com is Meetup.">
        <ul className="flex flex-wrap gap-2">
          {competitors.map((c) => (
            <li key={c.id} className={chipClasses(false, 'flex items-center gap-1')}>
              {c.label}<span className="text-meta text-subtle">{c.domain}</span>
              <SeoEditForm action={removeSeoCompetitorAction.bind(null, c.id)}><Button type="submit" variant="ghost" size="sm" aria-label={`Remove ${c.label}`}>Remove</Button></SeoEditForm>
            </li>
          ))}
        </ul>
        <div className="mt-4"><SeoEditForm action={addSeoCompetitorAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="block text-meta font-semibold text-muted">Website
            <Input name="domain" required maxLength={200} placeholder="example.com" className="mt-1" />
          </label>
          <label className="block text-meta font-semibold text-muted">Name
            <Input name="label" maxLength={80} placeholder="Example" className="mt-1" />
          </label>
          <Button type="submit" variant="secondary">Add competitor</Button>
        </SeoEditForm></div>
      </Tile>
    </TileGrid>
  )
}

export function SearchTab() {
  return (
    <div className="space-y-10">
      <DashArea icon={Search} label="Your Google searches" blurb="What people searched when Google showed your site, from Search Console. Totals are on the Traffic tab.">
        <Suspense fallback={<Loading label="Search Console" />}><OurSearches /></Suspense>
      </DashArea>
      <DashArea icon={Trophy} label="You against competitors" blurb="Google's top 100 for every watched keyword, read once a week.">
        <Suspense fallback={<Loading label="the rank check" />}><Competition /></Suspense>
      </DashArea>
      <DashArea icon={Crosshair} label="Watched keywords" blurb="Your best Search Console searches are added each week. Add your own below.">
        <Suspense fallback={<Loading label="keywords" />}><Keywords /></Suspense>
      </DashArea>
      <DashArea icon={Users} label="Competitors">
        <Suspense fallback={<Loading label="competitors" />}><Competitors /></Suspense>
      </DashArea>
    </div>
  )
}
