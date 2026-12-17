import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Cake, Clock, Mail, MapPin } from 'lucide-react'
import { FocusTemplate } from '@/components/templates'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { TeamProfileStrip } from '@/components/team/team-profile-face'
import { BirthWheel } from '@/components/team/birth-wheel'
import { Bodygraph } from '@/components/team/bodygraph'
import { bodygraphArt, wheelArt } from '@/lib/team/chart-art'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { requireProfileId } from '@/lib/auth'
import { isOnTeam, readProfileAnswers } from '@/lib/team/profile'
import { loadTeamDetails, loadTeamPerson } from '@/lib/team/team'
import { groupLabel, matchScore } from '@/lib/team/team-core'
import { skyChartReading } from '@/lib/team/profile-core'
import { birthdayLine, localTime, supportGuide } from '@/lib/team/support'
import { RoleFit } from '@/components/team/role-fit'

// A TEAMMATE, AS ANOTHER TEAMMATE SEES THEM (owner 2026-12-14: "teammates can also see each other, to
// support each other"). Anyone on the Team opens any teammate: photo, role, how to reach them, birthday
// (month and day only, never the year, time or place), both charts, how to support them, how the two of
// you work together, and their six answers. No work stats and no notes: those stay on /admin/team.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Teammate', robots: { index: false } }

const BAND_TONE = { 'natural fit': 'success', 'good balance': 'primary', 'growth pair': 'warning' } as const
const SUPPORT_TINT: Record<string, string> = { ask: 'bg-primary-bg', thanks: 'bg-success-bg', watch: 'bg-warning-bg' }

export default async function TeammatePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireProfileId()
  if (!(await isOnTeam(viewer))) notFound()
  const { id: raw } = await params
  const id = decodeURIComponent(raw)
  const now = new Date()
  const [person, details] = await Promise.all([loadTeamPerson(id, now), loadTeamDetails(id, now)])
  if (!person) notFound()
  const { card, astro, pairs } = person
  const first = card.name.split(' ')[0]

  const badges = astro ? skyChartReading(astro.sky, astro.birthDate)?.badges ?? [] : []
  const support = supportGuide(astro?.sky ?? null)
  const wheel = astro?.sky ? wheelArt(astro.sky) : null
  const hd = astro?.sky ? humanDesignFromSky(astro.sky) : null
  const body = hd ? bodygraphArt(hd) : null
  const answers = card.pending ? undefined : (await readProfileAnswers(card.id)).answers
  const withYou = viewer === card.id ? null : pairs.find((p) => p.a === viewer || p.b === viewer) ?? null

  const birthday = birthdayLine(astro?.birthDate ?? null, false)
  const theirTime = localTime(details.timeZone, now)
  const facts: { icon: typeof Mail; label: string; text: string; href?: string }[] = [
    ...(details.email && !card.pending ? [{ icon: Mail, label: 'Email', text: details.email, href: `mailto:${details.email}` }] : []),
    ...(details.city ? [{ icon: MapPin, label: 'Based in', text: details.city }] : []),
    ...(theirTime ? [{ icon: Clock, label: 'Their time', text: theirTime }] : []),
    ...(birthday ? [{ icon: Cake, label: 'Birthday', text: birthday }] : []),
  ]

  return (
    <FocusTemplate eyebrow="Team" title={card.name} description={[card.position, groupLabel(card.group)].filter(Boolean).join(' · ') || undefined} width="wide">
      <p className="mb-6 text-body-sm">
        <Link href="/team" className="font-semibold text-primary hover:underline">Back to your team</Link>
      </p>

      <section aria-label="Who they are" className="mb-8 grid gap-6 rounded-card border border-border bg-primary-bg p-6 lg:grid-cols-[auto_1fr_20rem]">
        <Avatar src={card.avatarUrl} name={card.name} size="xl" ring />
        <div className="min-w-0">
          {badges.length > 0 && (
            <ul className="flex flex-wrap gap-1" aria-label="Chart at a glance">
              {badges.map((b) => <li key={b}><Badge tone="primary" size="sm">{b}</Badge></li>)}
            </ul>
          )}
          {facts.length > 0 ? (
            <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {facts.map((f) => (
                <div key={f.label} className="flex min-w-0 items-center gap-2 text-body-sm">
                  <f.icon className="size-4 shrink-0 text-muted" aria-hidden />
                  <dt className="sr-only">{f.label}</dt>
                  <dd className="min-w-0 truncate text-text">
                    {f.href ? <a href={f.href} className="hover:underline">{f.text}</a> : f.text}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {card.handle ? (
            <p className="mt-4 text-body-sm font-semibold">
              <Link href={`/people/${card.handle}`} className="text-primary hover:underline">Member profile</Link>
            </p>
          ) : null}
        </div>
        <TeamProfileStrip name={card.name} answers={answers} />
      </section>

      {withYou ? (
        <section aria-label="You and them" className="mb-8 rounded-card border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lead text-text">You and {first}</h2>
              {withYou.band ? <span className="mt-1 inline-block"><Badge tone={BAND_TONE[withYou.band]} size="sm">{withYou.band}</Badge></span> : null}
            </div>
            <p className="shrink-0 text-right">
              <span className="block font-display text-lead text-primary-strong">{matchScore(withYou.score)}</span>
              <span className="block text-meta text-muted">of 100</span>
            </p>
          </div>
          <p className="mt-2 text-body-sm text-text">{withYou.reason}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {withYou.strengths.length > 0 ? (
              <ul className="space-y-1 text-body-sm text-text">
                {withYou.strengths.slice(0, 3).map((s) => <li key={s}><span className="font-semibold text-success">Clicks: </span>{s}</li>)}
              </ul>
            ) : null}
            {withYou.watch.length > 0 ? (
              <ul className="space-y-1 text-body-sm text-text">
                {withYou.watch.slice(0, 3).map((s) => <li key={s}><span className="font-semibold text-warning">Watch: </span>{s}</li>)}
              </ul>
            ) : null}
          </div>
        </section>
      ) : null}

      {support ? (
        <section aria-label="How to support them" className="mb-8">
          <h2 className="mb-1 font-display text-lead text-text">How to support {first}</h2>
          <p className="mb-4 text-body-sm text-muted">From their chart, in plain words. Each card says where it comes from.</p>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {support.map((s) => (
              <li key={s.key} className={`flex flex-col rounded-card border border-border p-4 ${SUPPORT_TINT[s.key] ?? 'bg-surface'}`}>
                <h3 className="font-display text-body-lg text-text">{s.title}</h3>
                <ul className="mt-2 space-y-1 text-body-sm text-text">
                  {s.lines.map((l) => <li key={l}>{l}</li>)}
                </ul>
                <p className="mt-auto pt-3 text-meta text-muted">{s.from.join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <RoleFit sky={astro?.sky ?? null} name={viewer === card.id ? null : first} />

      {wheel || body ? (
        <section aria-label="Charts" className="mb-8 grid gap-6 lg:grid-cols-2">
          {wheel ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="mb-3 font-display text-lead text-text">Birth chart</h2>
              <BirthWheel art={wheel} name={first} />
            </div>
          ) : null}
          {body && hd ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="font-display text-lead text-text">Human Design</h2>
              <p className="mb-3 text-body-sm text-muted">{[hd.type, `${hd.profile} profile`, /authority/i.test(hd.authority) ? hd.authority : `${hd.authority} authority`].join(' · ')}</p>
              <Bodygraph art={body} name={first} />
            </div>
          ) : null}
        </section>
      ) : (
        <p className="mb-8 text-body-sm text-muted">{first} has no chart on file yet.</p>
      )}
    </FocusTemplate>
  )
}
