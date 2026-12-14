import Link from 'next/link'
import { Suspense } from 'react'
import { TileGrid, Tile } from '@/components/admin/dash'
import { dashboardTabs, pickDashboard, visibleCards, type DashboardSet, type DashboardViewer } from '@/lib/dashboards/config'
import { CARD_PANELS, type CardContext } from './cards'

// THE ROLE DASHBOARD ON CONSOLE TODAY (LIVE-3730). Above the to-dos (owner card 2026-12-14): the viewer's own
// dashboard, with tabs to look at the others they may see (?board=<key>). Each card streams in on its own, so
// one slow read never holds the page, and a card that fails shows a quiet line instead of breaking Today.

function CardSkeleton({ label, span }: { label: string; span?: 1 | 2 | 3 }) {
  return (
    <Tile label={label} span={span ?? 1}>
      <div className="h-12 animate-pulse rounded-control bg-surface-elevated" aria-hidden />
    </Tile>
  )
}

async function SafeCard({ cardKey, ctx }: { cardKey: string; ctx: CardContext }) {
  const Panel = CARD_PANELS[cardKey]
  if (!Panel) return null
  try {
    return await Panel({ ctx })
  } catch {
    return null
  }
}

export function RoleDashboard({ set, viewer, boardKey, basePath, query = '' }: {
  set: DashboardSet
  viewer: DashboardViewer
  /** ?board= from the URL: a tab the viewer picked. Ignored when they may not see it. */
  boardKey?: string
  basePath: string
  /** Other query to keep on tab links (for example who=everyone), without a leading ? or &. */
  query?: string
}) {
  const tabs = dashboardTabs(set, viewer)
  const own = pickDashboard(set, viewer)
  const board = tabs.find((t) => t.key === boardKey) ?? own
  const cards = visibleCards(board, viewer)
  const ctx: CardContext = { viewerId: viewer.profileId, webRole: viewer.webRole, staffRole: viewer.staffRole }
  const href = (key: string) => {
    const params = [key === own.key ? '' : `board=${key}`, query].filter(Boolean).join('&')
    return params ? `${basePath}?${params}` : basePath
  }

  return (
    <section aria-labelledby="role-dashboard-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="role-dashboard-title" className="text-card-title font-bold text-text">{board.name}</h2>
          {board.description && <p className="mt-1 text-body-sm text-muted">{board.description}</p>}
        </div>
        {tabs.length > 1 && (
          <nav aria-label="Dashboards" className="flex flex-wrap gap-1.5">
            {tabs.map((t) => (
              <Link
                key={t.key}
                href={href(t.key)}
                aria-current={t.key === board.key ? 'page' : undefined}
                className={`rounded-pill border px-3 py-1 text-meta font-semibold ${t.key === board.key ? 'border-primary bg-primary-bg text-primary-strong' : 'border-border text-muted hover:text-text'}`}
              >
                {t.name}
                {t.key === own.key && <span className="sr-only"> (yours)</span>}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {cards.length ? (
        <TileGrid>
          {cards.map((c) => (
            <Suspense key={c.key} fallback={<CardSkeleton label={c.label} span={c.span} />}>
              <SafeCard cardKey={c.key} ctx={ctx} />
            </Suspense>
          ))}
        </TileGrid>
      ) : (
        <p className="mt-4 text-body-sm text-muted">This dashboard has no cards you can see yet.</p>
      )}
    </section>
  )
}
