import { safeWebsite } from '@/lib/profiles/website'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Cake, CheckCircle2, FileText, Clock, FolderKanban, Globe, Handshake, ListTodo, Mail, MapPin, Phone, Sparkles, TriangleAlert } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { StatCard } from '@/components/ui/stat-card'
import { DeepRead, toSecondPerson } from '@/components/team/deep-read'
import { TeamProfileStrip } from '@/components/team/team-profile-face'
import { BirthWheel } from '@/components/team/birth-wheel'
import { Bodygraph } from '@/components/team/bodygraph'
import { bodygraphArt, wheelArt } from '@/lib/team/chart-art'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { loadTeamDetails, loadTeamPerson, readTeamBirth } from '@/lib/team/team'
import { BirthChartEditor } from '@/components/team/birth-chart-editor'
import { RoleFit } from '@/components/team/role-fit'
import { readPersonCheckIns } from '@/lib/team/checkins'
import { ENERGY_LEVELS } from '@/lib/team/team-rhythm'
import { readProfileAnswers } from '@/lib/team/profile'
import { deepReading } from '@/lib/team/team-depth'
import { PENDING_PREFIX, groupLabel, matchScore, teamPairHref } from '@/lib/team/team-core'
import { skyChartReading } from '@/lib/team/profile-core'
import { birthdayLine, daysToBirthday, localTime, supportGuide } from '@/lib/team/support'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { isJanitor } from '@/lib/core/roles'
import { noteRank, readTeamNotes } from '@/lib/team/notes'
import { addTeamNoteAction, deleteTeamNoteAction, uploadTeamFileAction } from '../../actions'

// ONE TEAMMATE (owner 2026-12-14: Team is "a team / HR dashboard that values Astrology and Human Design just as
// much as any business tool"; "each team member has all their business stat and personal info like contact,
// birthday, details"; "more suggestion on how to support a team member"; "Build it all out").
// Top to bottom: who they are and how to reach them, their work at a glance, their two charts, how to support
// them, how they work with each teammate, their work, and the deep read. Admin only, like the Team page.
// Birthday shows as a date; birth time and place show only inside the birth chart editor (admins, LIVE-4095).
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Team profile', robots: { index: false } }

const BAND_TONE = { 'natural fit': 'success', 'good balance': 'primary', 'growth pair': 'warning' } as const
const SUPPORT_TINT: Record<string, string> = { ask: 'bg-primary-bg', thanks: 'bg-success-bg', watch: 'bg-warning-bg' }

const monthYear = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)) : null)
const lastSeen = (iso: string | null, now: Date) => {
  if (!iso) return null
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000)
  return days <= 0 ? 'Active today' : days === 1 ? 'Active yesterday' : `Active ${days} days ago`
}

export default async function TeamPersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ file?: string }> }) {
  const { profileId: viewer, webRole } = await requireAdmin('admin')
  const janitor = isJanitor(webRole)
  const { id: raw } = await params
  const { file: fileState } = await searchParams
  const id = decodeURIComponent(raw)
  const now = new Date()
  const [person, details, notes, birth, checkIns] = await Promise.all([
    loadTeamPerson(id, now),
    loadTeamDetails(id, now),
    readTeamNotes(id, viewer, noteRank(webRole)),
    readTeamBirth(id, viewer),
    id.startsWith(PENDING_PREFIX) ? Promise.resolve([]) : readPersonCheckIns(id),
  ])
  if (!person) notFound()
  const { card, astro, pairs } = person
  const self = viewer === card.id
  const first = card.name.split(' ')[0]
  const say = (t: string) => (self ? toSecondPerson(t) : t)

  const deep = astro ? deepReading(astro.sky, astro.birthDate) : null
  const badges = astro ? skyChartReading(astro.sky, astro.birthDate)?.badges ?? [] : []
  const support = supportGuide(astro?.sky ?? null)
  const wheel = astro?.sky ? wheelArt(astro.sky) : null
  const hd = astro?.sky ? humanDesignFromSky(astro.sky) : null
  const body = hd ? bodygraphArt(hd) : null
  const answers = card.pending ? undefined : (await readProfileAnswers(card.id)).answers

  // The page is admin only, so the viewer may see the birth year (teammates will see month and day).
  const birthday = birthdayLine(astro?.birthDate ?? null, true)
  const toBirthday = daysToBirthday(astro?.birthDate ?? null, dayKeyIn(null, now))
  const theirTime = localTime(details.timeZone, now)
  const facts: { icon: typeof Mail; label: string; text: string; href?: string }[] = [
    ...(details.email ? [{ icon: Mail, label: 'Email', text: details.email, href: `mailto:${details.email}` }] : []),
    ...(details.phone ? [{ icon: Phone, label: 'Phone', text: details.phone, href: `tel:${details.phone.replace(/[^\d+]/g, '')}` }] : []),
    ...(details.city ? [{ icon: MapPin, label: 'Based in', text: details.city }] : []),
    ...(theirTime ? [{ icon: Clock, label: 'Their time', text: theirTime }] : []),
    ...(birthday ? [{ icon: Cake, label: 'Birthday', text: toBirthday !== null && toBirthday <= 30 ? `${birthday} (${toBirthday === 0 ? 'today' : `in ${toBirthday} days`})` : birthday }] : []),
    ...(details.website ? [{ icon: Globe, label: 'Website', text: details.website.replace(/^https?:\/\//, ''), href: safeWebsite(details.website)?.href }] : []),
    ...(details.resume ? [{ icon: FileText, label: 'Resume', text: details.resume.name, href: details.resume.url }] : []),
  ]
  const since = [monthYear(details.joinedAt) && `Joined ${monthYear(details.joinedAt)}`, lastSeen(card.lastSeenAt, now), card.pending ? 'No account yet' : null].filter(Boolean).join(' · ')

  return (
    <AdminTemplate eyebrow="Team · Profile" icon={Sparkles} title={card.name} back={{ href: '/admin/team', label: 'Team' }} width="wide">
      <section aria-label="Who they are" className="mb-6 grid gap-6 rounded-card border border-border bg-primary-bg p-6 lg:grid-cols-[auto_1fr_20rem]">
        <Avatar src={card.avatarUrl} name={card.name} size="xl" ring />
        <div className="min-w-0">
          <p className="text-body-sm font-semibold text-primary-strong">{[card.position, groupLabel(card.group)].filter(Boolean).join(' · ')}</p>
          {since ? <p className="text-meta text-muted">{since}</p> : null}
          {badges.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1" aria-label="Chart at a glance">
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
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-body-sm font-semibold">
            <Link href={card.crmHref} className="text-primary hover:underline">Open in the CRM</Link>
            {card.handle ? <Link href={`/people/${card.handle}`} className="text-primary hover:underline">Member profile</Link> : null}
          </p>
        </div>
        <TeamProfileStrip name={card.name} answers={answers} />
      </section>

      <section aria-label="Work at a glance" className="mb-10 grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Open to-dos" value={card.todos.open} icon={ListTodo} size="sm" />
        <StatCard label="Overdue" value={card.todos.overdue} icon={TriangleAlert} size="sm" />
        <StatCard label="Done, last 30 days" value={details.doneLast30} icon={CheckCircle2} size="sm" />
        <StatCard label="Projects" value={card.projects.open} icon={FolderKanban} size="sm" detail={card.projects.overdue ? `${card.projects.overdue} overdue` : undefined} />
        <StatCard label="Deals" value={card.deals.open} icon={Handshake} size="sm" detail="Sales, kept out of work counts" />
      </section>

      {wheel || body ? (
        <section aria-label="Charts" className="mb-10 grid gap-6 lg:grid-cols-2">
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
      ) : null}

      {support ? (
        <section aria-label="How to support them" className="mb-10">
          <h2 className="mb-1 font-display text-lead text-text">{self ? 'How to support you' : `How to support ${first}`}</h2>
          <p className="mb-4 text-body-sm text-muted">From their chart, in plain words. Each card says where it comes from.</p>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {support.map((s) => (
              <li key={s.key} className={`flex flex-col rounded-card border border-border p-4 ${SUPPORT_TINT[s.key] ?? 'bg-surface'}`}>
                <h3 className="font-display text-body-lg text-text">{self ? toSecondPerson(s.title) : s.title}</h3>
                <ul className="mt-2 space-y-1 text-body-sm text-text">
                  {s.lines.map((l) => <li key={l}>{say(l)}</li>)}
                </ul>
                <p className="mt-auto pt-3 text-meta text-muted">{s.from.join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <RoleFit sky={astro?.sky ?? null} name={self ? null : first} />

      {checkIns.length > 0 ? (
        <section aria-label="Check-ins" className="mb-10" data-team-person-checkins>
          <h2 className="mb-1 font-display text-lead text-text">Weekly check-ins</h2>
          <p className="mb-4 text-body-sm text-muted">{self ? 'Your' : `${first}'s`} last few weeks, newest first. Only Team admins see these.</p>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface px-4">
            {checkIns.map((c) => (
              <li key={c.weekStart} className="py-3 text-body-sm">
                <p className="font-semibold text-text">
                  Week of {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${c.weekStart}T00:00:00Z`))}
                  <span className="font-normal text-muted"> · {ENERGY_LEVELS[c.energy - 1]?.label ?? ''}</span>
                </p>
                {c.heavy ? <p className="mt-1 text-text"><span className="text-muted">Heavy: </span>{c.heavy}</p> : null}
                {c.need ? <p className="mt-1 text-text"><span className="text-muted">Would help: </span>{c.need}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="With the team" className="mb-10">
        <h2 className="mb-1 font-display text-lead text-text">Compatibility with the team</h2>
        <p className="mb-4 text-body-sm text-muted">Every charted teammate, best match first: what clicks, what to watch. Open one for the full pair read.</p>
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
                    {p.strengths[0] ? <span className="mt-2 text-body-sm text-text"><span className="font-semibold text-success">Clicks: </span>{p.strengths[0]}</span> : null}
                    {p.watch[0] ? <span className="mt-1 text-body-sm text-text"><span className="font-semibold text-warning">Watch: </span>{p.watch[0]}</span> : null}
                    <span className="mt-auto pt-3 text-body-sm font-semibold text-primary group-hover:underline">See the full match</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-label="Files" className="mb-10">
        <h2 className="mb-1 font-display text-lead text-text">Files</h2>
        <p className="mb-4 text-body-sm text-muted">
          Kept private. Only admins see these, here.{card.pending ? ' The photo shows on the Team until they make an account, then becomes their profile photo if they have none.' : ''}
        </p>
        {fileState === 'saved' ? <p role="status" className="mb-3 rounded-card bg-success-bg p-3 text-body-sm text-text">Saved.</p> : null}
        {fileState && fileState !== 'saved' ? (
          <p role="alert" className="mb-3 rounded-card bg-danger-bg p-3 text-body-sm text-text">
            {fileState === 'bad' ? 'That file is the wrong kind or too large. A resume is a PDF up to 10 MB; a photo is a JPG, PNG or WebP up to 5 MB.' : fileState === 'empty' ? 'Pick a file first.' : 'That did not save. Try again in a moment.'}
          </p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          <form action={uploadTeamFileAction} className="space-y-2 rounded-card border border-border bg-surface p-4">
            <input type="hidden" name="id" value={card.id} />
            <input type="hidden" name="kind" value="resume" />
            <Field label={details.resume ? 'Replace the resume (PDF)' : 'Add a resume (PDF)'}>
              <Input type="file" name="file" accept="application/pdf" required />
            </Field>
            <Button type="submit" size="sm">Save resume</Button>
          </form>
          {card.pending ? (
            <form action={uploadTeamFileAction} className="space-y-2 rounded-card border border-border bg-surface p-4">
              <input type="hidden" name="id" value={card.id} />
              <input type="hidden" name="kind" value="photo" />
              <Field label={card.avatarUrl ? 'Replace the photo' : 'Add a photo'}>
                <Input type="file" name="file" accept="image/jpeg,image/png,image/webp" required />
              </Field>
              <Button type="submit" size="sm">Save photo</Button>
            </form>
          ) : null}
        </div>
      </section>

      <section aria-label="Work" className="mb-10 grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="mb-3 font-display text-lead text-text">Next to-dos</h2>
          {card.todos.next.length === 0 ? (
            <p className="text-body-sm text-muted">Nothing open.</p>
          ) : (
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {card.todos.next.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2 text-body-sm">
                  {t.href ? <Link href={t.href} className="block min-w-0 truncate text-text hover:underline" title={t.title}>{t.title}</Link> : <span className="min-w-0 truncate text-text">{t.title}</span>}
                  {t.dueDay ? <span className={`shrink-0 text-meta ${t.overdue ? 'text-danger' : 'text-muted'}`}>{t.dueDay}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2 className="mb-3 font-display text-lead text-text">Projects</h2>
          {card.projects.list.length === 0 ? (
            <p className="text-body-sm text-muted">No open projects.</p>
          ) : (
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {card.projects.list.map((pr) => (
                <li key={pr.id} className="flex items-center justify-between gap-3 px-4 py-2 text-body-sm">
                  {pr.href ? <Link href={pr.href} className="block min-w-0 truncate text-text hover:underline" title={pr.title}>{pr.title}</Link> : <span className="min-w-0 truncate text-text">{pr.title}</span>}
                  <span className={`shrink-0 text-meta ${pr.overdue ? 'text-danger' : 'text-muted'}`}>{[pr.owner ? 'Owner' : 'With', pr.dueDay].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-label="Notes" className="mb-10">
        <h2 className="mb-1 font-display text-lead text-text">Notes</h2>
        <p className="mb-4 text-body-sm text-muted">
          A note is seen by people in the writer&apos;s role and every role above it. {first} sees a note only if their role is that high.
        </p>
        <form action={addTeamNoteAction} className="mb-4 space-y-2 rounded-card border border-border bg-surface p-4">
          <input type="hidden" name="id" value={card.id} />
          <Field label={`Add a note about ${first}`}>
            <Textarea name="body" required maxLength={4000} rows={3} placeholder="What helped, what to try next, how they are doing" />
          </Field>
          <Button type="submit" size="sm">Save note</Button>
        </form>
        {notes.length === 0 ? (
          <p className="text-body-sm text-muted">No notes yet.</p>
        ) : (
          <ul className="space-y-3">
            {notes.map((n) => (
              <li key={n.id} className="rounded-card border border-border bg-surface p-4">
                <p className="whitespace-pre-line text-body-sm text-text">{n.body}</p>
                <div className="mt-2 flex items-center justify-between gap-3 text-meta text-muted">
                  <span>{n.authorName} · {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(n.createdAt))}</span>
                  {n.mine || janitor ? (
                    <form action={deleteTeamNoteAction}>
                      <input type="hidden" name="id" value={card.id} />
                      <input type="hidden" name="note" value={n.id} />
                      <Button type="submit" size="sm" variant="ghost" aria-label="Delete this note">Delete</Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mb-10">
        {birth.restricted ? (
          <p className="text-body-sm text-muted">This teammate keeps their chart private. Only they can enable Team sharing.</p>
        ) : <BirthChartEditor targetId={card.id} subject={self ? null : first} initial={birth} />}
      </div>

      {deep ? (
        <section aria-label="Deep read">
          <h2 className="mb-3 font-display text-lead text-text">The deep read</h2>
          <DeepRead sections={deep} self={self} className="mb-10" />
        </section>
      ) : (
        <div className="mb-10">
          <EmptyState
            icon={Sparkles}
            title="No chart yet"
            description={birth.restricted ? 'Chart sharing is off.' : self ? 'Add your birth date, time and city in Your birth chart above.' : `Add ${first}'s birth date, time and city in the birth chart box above, or they add their own on their team profile.`}
          />
        </div>
      )}
    </AdminTemplate>
  )
}
