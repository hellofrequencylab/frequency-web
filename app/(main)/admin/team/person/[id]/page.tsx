import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { DeepRead } from '@/components/team/deep-read'
import { TeamProfileStrip } from '@/components/team/team-profile-face'
import { BirthWheel } from '@/components/team/birth-wheel'
import { Bodygraph } from '@/components/team/bodygraph'
import { bodygraphArt, wheelArt } from '@/lib/team/chart-art'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { loadTeamPerson } from '@/lib/team/team'
import { readProfileAnswers } from '@/lib/team/profile'
import { deepReading } from '@/lib/team/team-depth'
import { groupLabel, matchScore, teamPairHref } from '@/lib/team/team-core'
import { skyChartReading } from '@/lib/team/profile-core'

// ONE TEAMMATE, DEEP (owner 2026-12-14: "dig deep into their working styles, strengths, weaknesses,
// communication style and compatibility with other charts"). Their deep read (lib/team/team-depth.ts) and how
// they match every other charted teammate, each match opening its full pair page. Admin only, like the Team
// page. Birth details never show here: only what the chart says about work.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Team profile', robots: { index: false } }

const BAND_TONE = { 'natural fit': 'success', 'good balance': 'primary', 'growth pair': 'warning' } as const

export default async function TeamPersonPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin('admin')
  const { id: raw } = await params
  const person = await loadTeamPerson(decodeURIComponent(raw))
  if (!person) notFound()
  const { card, astro, pairs } = person
  const deep = astro ? deepReading(astro.sky, astro.birthDate) : null
  const badges = astro ? skyChartReading(astro.sky, astro.birthDate)?.badges ?? [] : []
  const wheel = astro?.sky ? wheelArt(astro.sky) : null
  const hd = astro?.sky ? humanDesignFromSky(astro.sky) : null
  const body = hd ? bodygraphArt(hd) : null
  const answers = card.pending ? undefined : (await readProfileAnswers(card.id)).answers

  return (
    <AdminTemplate eyebrow="Team · Full profile" icon={Sparkles} title={card.name} back={{ href: '/admin/team', label: 'Team' }} width="wide">
      <section aria-label="At a glance" className="mb-8 flex flex-wrap items-center gap-5 rounded-card border border-border bg-primary-bg p-6">
        <Avatar src={card.avatarUrl} name={card.name} size="xl" ring />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lead text-text">{card.name}</p>
          <p className="text-body-sm text-muted">{[groupLabel(card.group), card.position].filter(Boolean).join(' · ')}</p>
          {badges.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Chart at a glance">
              {badges.map((b) => <li key={b}><Badge tone="primary" size="sm">{b}</Badge></li>)}
            </ul>
          )}
        </div>
        <div className="w-full md:w-80">
          <TeamProfileStrip name={card.name} answers={answers} />
        </div>
      </section>

      {wheel || body ? (
        <section aria-label="Charts" className="mb-10 grid gap-6 lg:grid-cols-2">
          {wheel ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="mb-3 font-display text-lead text-text">Birth chart</h2>
              <BirthWheel art={wheel} name={card.name.split(' ')[0]} />
            </div>
          ) : null}
          {body && hd ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="font-display text-lead text-text">Human Design</h2>
              <p className="mb-3 text-body-sm text-muted">{[hd.type, `${hd.profile} profile`, /authority/i.test(hd.authority) ? hd.authority : `${hd.authority} authority`].join(' · ')}</p>
              <Bodygraph art={body} name={card.name.split(' ')[0]} />
            </div>
          ) : null}
        </section>
      ) : null}

      {deep ? (
        <DeepRead sections={deep} className="mb-10" />
      ) : (
        <div className="mb-10">
          <EmptyState
            icon={Sparkles}
            title="No chart yet"
            description={card.pending ? 'They have no account yet. Their read shows once birth details are on file.' : 'The deep read needs their birth date, time and city, which they add under Settings, Connections.'}
          />
        </div>
      )}

      <section aria-label="Compatibility" className="mb-10">
        <h2 className="mb-1 font-display text-lead text-text">Compatibility with the team</h2>
        <p className="mb-4 text-body-sm text-muted">Every teammate with a chart, best match first. Open one for the full pair read.</p>
        {pairs.length === 0 ? (
          <p className="text-body-sm text-muted">No other charted teammates yet.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pairs.map((p) => {
              const other = p.a === card.id ? p.bName : p.aName
              return (
                <li key={`${p.a}:${p.b}`}>
                  <Link href={teamPairHref(p.a, p.b)} className="group flex h-full flex-col rounded-card border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-elevated">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 font-semibold text-text">{other}</span>
                      <span className="shrink-0 text-right">
                        <span className="block font-display text-lead text-primary-strong">{matchScore(p.score)}</span>
                        <span className="block text-meta text-muted">of 100</span>
                      </span>
                    </span>
                    {p.band ? <span className="mt-1"><Badge tone={BAND_TONE[p.band]} size="sm">{p.band}</Badge></span> : null}
                    <span className="mt-2 text-body-sm text-text">{p.reason}</span>
                    <span className="mt-auto pt-3 text-body-sm font-semibold text-primary group-hover:underline">See the full match</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </AdminTemplate>
  )
}
