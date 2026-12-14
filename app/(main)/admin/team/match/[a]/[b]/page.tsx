import { notFound } from 'next/navigation'
import { HeartHandshake } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { TeamProfileFace } from '@/components/team/team-profile-face'
import { DeepRead } from '@/components/team/deep-read'
import { deepPairReading } from '@/lib/team/team-depth'
import { loadTeamPair } from '@/lib/team/team'
import { readProfileAnswers } from '@/lib/team/profile'
import { matchScore, teamPairDetail, type TeamAstro, type TeamCard } from '@/lib/team/team-core'
import { dateChartReading, sanitizeAnswers, skyChartReading } from '@/lib/team/profile-core'

// ONE WORK MATCH, FULL PAGE (owner 2026-12-13: "I want to be able to click on a match card and have it expand
// into the entire page"). The pair card on /admin/team opens here: the same matcher as the card
// (personalityMatch), with every note kept and grouped by system, then both people's team profiles side by
// side so the match reads next to how each of them likes to work. Admin only, like the Team page. No Venus or
// Mars anywhere: the matcher never reads them.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Work match', robots: { index: false } }

const BAND_TONE = { 'natural fit': 'success', 'good balance': 'primary', 'growth pair': 'warning' } as const
const BAND_LINE = {
  'natural fit': 'You two pull the same way. Hand each other the work and expect it to move.',
  'good balance': 'Different strengths that cover each other. Name who leads what and you go further together.',
  'growth pair': 'You stretch each other. Worth it when you say out loud how each of you works best.',
} as const

async function answersFor(c: TeamCard) {
  return c.pending ? sanitizeAnswers(null) : (await readProfileAnswers(c.id)).answers
}

function chartFor(astro: TeamAstro | null) {
  if (!astro) return { badges: [], lines: [] }
  return skyChartReading(astro.sky, astro.birthDate) ?? dateChartReading(astro.chart, astro.birthDate)
}

export default async function TeamMatchPage({ params }: { params: Promise<{ a: string; b: string }> }) {
  await requireAdmin('admin')
  const { a: rawA, b: rawB } = await params
  const pair = await loadTeamPair(decodeURIComponent(rawA), decodeURIComponent(rawB))
  if (!pair) notFound()
  const { a, b, astroA, astroB } = pair
  const detail = teamPairDetail(astroA, astroB)
  const deep = deepPairReading(
    { name: a.name, sky: astroA?.sky ?? null, birthDate: astroA?.birthDate ?? null },
    { name: b.name, sky: astroB?.sky ?? null, birthDate: astroB?.birthDate ?? null },
  )
  const [answersA, answersB] = await Promise.all([answersFor(a), answersFor(b)])
  const chartA = chartFor(astroA)
  const chartB = chartFor(astroB)
  const strengthCount = detail ? detail.systems.reduce((n, s) => n + s.strengths.length, 0) : 0
  const watchCount = detail ? detail.systems.reduce((n, s) => n + s.watch.length, 0) : 0

  return (
    <AdminTemplate
      eyebrow="Team · Work match"
      icon={HeartHandshake}
      title={`${a.name} and ${b.name}`}
      back={{ href: '/admin/team', label: 'Team' }}
      width="wide"
    >
      <section aria-label="The match" className="mb-8 overflow-hidden rounded-card border border-border bg-primary-bg">
        <div className="flex flex-wrap items-center gap-6 p-6">
          <div className="flex shrink-0 -space-x-4" aria-hidden>
            <Avatar src={a.avatarUrl} name={a.name} size="xl" ring />
            <Avatar src={b.avatarUrl} name={b.name} size="xl" ring />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lead text-text">
              {a.name} <span className="text-muted">and</span> {b.name}
            </p>
            <p className="text-body-sm text-muted">
              {[a.position, b.position].filter(Boolean).join(' · ') || 'Team'}
            </p>
            {detail ? (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge tone={BAND_TONE[detail.band]}>{detail.band}</Badge>
                  {detail.systems.map((s) => <Badge key={s.key} size="sm">{s.title}</Badge>)}
                </div>
                <p className="mt-3 max-w-prose text-body-lg text-text">{detail.headline}.</p>
                <p className="mt-1 max-w-prose text-body-sm text-muted">{BAND_LINE[detail.band]}</p>
              </>
            ) : (
              <p className="mt-3 max-w-prose text-body-sm text-muted">
                The full match needs a birth date, time and city for both of you. Until then the Team page shows a lighter read.
              </p>
            )}
          </div>
          {detail ? (
            <div className="shrink-0 text-center">
              <p className="font-display text-stat text-primary-strong">{matchScore(detail.score)}</p>
              <p className="text-meta text-muted">work match, of 100</p>
            </div>
          ) : null}
        </div>
        {detail ? (
          <dl className="grid grid-cols-3 gap-px border-t border-border bg-border text-center">
            <div className="bg-surface p-3">
              <dt className="text-meta text-muted">What clicks</dt>
              <dd className="font-semibold text-text">{strengthCount}</dd>
            </div>
            <div className="bg-surface p-3">
              <dt className="text-meta text-muted">To watch</dt>
              <dd className="font-semibold text-text">{watchCount}</dd>
            </div>
            <div className="bg-surface p-3">
              <dt className="text-meta text-muted">Systems read</dt>
              <dd className="font-semibold text-text">{detail.systems.length}</dd>
            </div>
          </dl>
        ) : null}
      </section>

      {detail ? (
        <section aria-label="By system" className="mb-10 grid gap-4 lg:grid-cols-3">
          {detail.systems.map((s) => (
            <article key={s.key} className="flex flex-col rounded-card border border-border bg-surface p-5">
              <h2 className="font-display text-body-lg text-text">{s.title}</h2>
              <p className="mt-1 text-meta text-muted">{s.blurb}</p>
              <p className="mt-4 text-meta font-semibold uppercase text-success">What clicks</p>
              {s.strengths.length ? (
                <ul className="mt-2 space-y-2">
                  {s.strengths.map((t) => (
                    <li key={t} className="rounded-card bg-success-bg px-3 py-2 text-body-sm text-text">{t}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-body-sm text-muted">Nothing strong either way here.</p>
              )}
              {s.watch.length > 0 && (
                <>
                  <p className="mt-4 text-meta font-semibold uppercase text-warning">Watch</p>
                  <ul className="mt-2 space-y-2">
                    {s.watch.map((t) => (
                      <li key={t} className="rounded-card bg-warning-bg px-3 py-2 text-body-sm text-text">{t}</li>
                    ))}
                  </ul>
                </>
              )}
            </article>
          ))}
        </section>
      ) : null}

      {deep && deep.length > 0 ? (
        <section aria-label="Working together" className="mb-10">
          <h2 className="mb-1 font-display text-lead text-text">Working together</h2>
          <p className="mb-4 text-body-sm text-muted">How you talk, decide and pace yourselves, what you switch on together, who amplifies whom, and the agreement that falls out of it.</p>
          <DeepRead sections={deep} />
        </section>
      ) : null}

      <section aria-label="Side by side" className="mb-10">
        <h2 className="mb-3 font-display text-lead text-text">Side by side</h2>
        <div className="grid gap-4 xl:grid-cols-2">
          {([[a, answersA, chartA], [b, answersB, chartB]] as const).map(([c, answers, chart]) => (
            <TeamProfileFace
              key={c.id}
              name={c.name}
              position={c.position}
              avatarUrl={c.avatarUrl}
              answers={answers}
              badges={chart.badges}
              chart={chart.lines}
              chartEmpty={c.pending ? 'No account yet.' : 'No birth details shared yet.'}
              compact
            />
          ))}
        </div>
      </section>
    </AdminTemplate>
  )
}
