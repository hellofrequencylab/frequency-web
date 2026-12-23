import { FocusTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import { Checkbox } from '@/components/ui/checkbox'
import { AddBirthDetailsLink, TeamProfileFace } from '@/components/team/team-profile-face'
import { requireProfileId, getCachedViewerProfile } from '@/lib/auth'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { ASK_STYLES, BEST_HOURS, MAX_MOTIVES, MOTIVES, QUESTION_COUNT, WORK_STAGES, answeredCount, dateChartReading, skyChartReading } from '@/lib/team/profile-core'
import { isOnTeam, readProfileAnswers } from '@/lib/team/profile'
import { loadTeamBoard, readTeamBirth } from '@/lib/team/team'
import { BirthChartEditor } from '@/components/team/birth-chart-editor'
import { Avatar } from '@/components/ui/avatar'
import Link from 'next/link'
import { RoleFit } from '@/components/team/role-fit'
import { SeasonNotes } from '@/components/team/season-notes'
import { WeeklyCheckIn } from '@/components/team/weekly-check-in'
import { readMyCheckIn } from '@/lib/team/checkins'
import { saveTeamProfileAction } from './actions'

// /team: YOUR TEAM PROFILE (owner 2026-12-13). Anyone with a live `team` tag sees their profile as teammates
// see it, then answers six short questions. The chart half comes from the birth details they keep, private, in the
// "Your birth chart" editor on this page (LIVE-4095; same store as Settings, Connections); only the reading shows to
// teammates.

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your team profile', robots: { index: false } }

function Question({ n, id, title, hint, children }: { n: number; id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset aria-labelledby={id} className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-baseline gap-3">
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-meta font-semibold text-on-primary">
          {n}
        </span>
        <div className="min-w-0">
          <p id={id} className="font-semibold text-text">{title}</p>
          {hint ? <p className="text-meta text-muted">{hint}</p> : null}
        </div>
      </div>
      <div className="mt-3 pl-10">{children}</div>
    </fieldset>
  )
}

export default async function TeamProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; checkin?: string }> }) {
  const profileId = await requireProfileId()
  if (!(await isOnTeam(profileId))) {
    return (
      <FocusTemplate title="Team profile" description="This page is for people on the Frequency Team.">
        <p className="text-body text-muted">
          If you help run Frequency in Operations, on the Crew or as a collaborator, ask Daniel to add you to the Team. Then your team profile lives
          here.
        </p>
      </FocusTemplate>
    )
  }

  const sp = await searchParams
  const [{ answers, updatedAt }, me, prefs, { board }, birth, checkIn] = await Promise.all([
    readProfileAnswers(profileId),
    getCachedViewerProfile(),
    getMyMatchPrefs(profileId),
    loadTeamBoard(),
    readTeamBirth(profileId, profileId),
    readMyCheckIn(profileId),
  ])
  const teammates = board.cards.filter((c) => c.id !== profileId)
  const name = me?.display_name?.trim() || 'You'
  const birthDate = prefs.birthData?.date ?? null
  const reading = birth.optIn && prefs.astrologyOptIn
    ? (skyChartReading(prefs.birthSky, birthDate) ?? dateChartReading(prefs.natalChart, birthDate))
    : { badges: [], lines: [], hasHouses: false }
  const done = answeredCount(answers)

  return (
    <FocusTemplate
      eyebrow="Team"
      title="Your team profile"
      description="Tell teammates how you work with six quick answers. Chart sharing is optional."
      width="wide"
    >
      {sp.saved && <p role="status" className="mb-4 rounded-card bg-success-bg p-3 text-body-sm text-text">Saved. This is what your team sees.</p>}
      {sp.error && <p role="alert" className="mb-4 rounded-card bg-danger-bg p-3 text-body-sm text-text">That did not save. Try again in a moment.</p>}

      <section aria-label="Your profile as your team sees it" className="mb-10">
        <TeamProfileFace
          name={name}
          avatarUrl={me?.avatar_url ?? null}
          answers={answers}
          badges={reading.badges}
          chart={reading.lines}
          chartEmpty={<AddBirthDetailsLink />}
        />
        <p className="mt-2 text-meta text-muted">
          <Link href={'/team/people/' + encodeURIComponent(profileId)} className="mb-2 block font-semibold text-primary underline">
            Preview your profile as teammates see it
          </Link>
          {done} of {QUESTION_COUNT} answered
          {updatedAt ? `, last saved ${new Date(updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}.
          {reading.lines.length > 0 && !reading.hasHouses ? ' Add your birth time and city in Your birth chart below for Human Design, your houses and your Midheaven.' : ''}
        </p>
      </section>

      <WeeklyCheckIn sky={prefs.astrologyOptIn ? prefs.birthSky : null} current={checkIn} flash={sp.checkin === 'saved' ? 'saved' : sp.checkin === 'error' ? 'error' : null} />

      <div className="mb-10">
        <BirthChartEditor targetId={profileId} subject={null} initial={birth} />
      </div>

      {prefs.astrologyOptIn ? <SeasonNotes sky={prefs.birthSky} birthDate={birthDate} today={new Date().toISOString().slice(0, 10)} /> : null}

      {prefs.astrologyOptIn ? <RoleFit sky={prefs.birthSky} name={null} /> : null}

      {teammates.length > 0 && (
        <section aria-labelledby="teammates-h" className="mb-10">
          <h2 id="teammates-h" className="mb-1 font-display text-lead text-text">Your teammates</h2>
          <p className="mb-4 text-body-sm text-muted">Open anyone to see how to support them and how the two of you work together.</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teammates.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/team/people/${encodeURIComponent(c.id)}`}
                  className="flex items-center gap-3 rounded-card border border-border bg-surface p-3 transition-colors hover:border-border-strong hover:bg-surface-elevated"
                >
                  <Avatar src={c.avatarUrl} name={c.name} size="md" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-text">{c.name}</span>
                    {c.position ? <span className="block truncate text-meta text-muted">{c.position}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form action={saveTeamProfileAction} className="space-y-4">
        <Question n={1} id="q-stages" title="Which stages of the work light you up, and which one drains you?" hint="Work moves Spark, Shape, Rally, Build, Finish.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div role="group" aria-label="Lights me up" className="space-y-2">
              <p className="text-meta text-muted">Lights me up</p>
              {WORK_STAGES.map((s) => (
                <Checkbox key={s.key} name="lights" value={s.key} label={`${s.label} · ${s.blurb}`} defaultChecked={answers.lights.includes(s.key)} />
              ))}
            </div>
            <div role="radiogroup" aria-label="Drains me" className="space-y-2">
              <p className="text-meta text-muted">Drains me</p>
              {WORK_STAGES.map((s) => (
                <Radio key={s.key} name="drains" value={s.key} label={s.label} defaultChecked={answers.drains === s.key} />
              ))}
              <Radio name="drains" value="" label="None of them" defaultChecked={answers.drains == null} />
            </div>
          </div>
        </Question>

        <Question n={2} id="q-ask" title="How should a teammate ask you for something?">
          <div className="grid gap-2 sm:grid-cols-2">
            {ASK_STYLES.map((a) => (
              <Radio key={a.key} name="ask" value={a.key} label={a.label} defaultChecked={answers.ask === a.key} />
            ))}
          </div>
        </Question>

        <div className="grid gap-4 md:grid-cols-2">
          <Question n={3} id="q-hours" title="When are you at your best?">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {BEST_HOURS.map((h) => (
                <Checkbox key={h.key} name="hours" value={h.key} label={h.label} defaultChecked={answers.hours.includes(h.key)} />
              ))}
            </div>
          </Question>
          <Question n={4} id="q-time" title="How many hours a week can you give?" hint="Your own number, so nobody plans you past it.">
            <Field label="Hours a week">
              <Input name="weeklyHours" type="number" inputMode="numeric" min={0} max={80} defaultValue={answers.weeklyHours ?? ''} />
            </Field>
          </Question>
        </div>

        <Question n={5} id="q-why" title="Why are you here?" hint={`Pick up to ${MAX_MOTIVES}.`}>
          <div className="grid gap-2 sm:grid-cols-2">
            {MOTIVES.map((m) => (
              <Checkbox key={m.key} name="motives" value={m.key} label={m.label} defaultChecked={answers.motives.includes(m.key)} />
            ))}
          </div>
        </Question>

        <Question n={6} id="q-never" title="One thing a teammate should never do">
          <Field label="Never">
            <Input name="never" maxLength={200} defaultValue={answers.never} placeholder="Drop a big ask on me in a group chat" />
          </Field>
        </Question>

        <Button type="submit">Save my profile</Button>
      </form>
    </FocusTemplate>
  )
}
