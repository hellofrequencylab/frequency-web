import { FocusTemplate } from '@/components/templates'
import { SectionHeader } from '@/components/ui/section-header'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { requireProfileId, getCachedViewerProfile } from '@/lib/auth'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import {
  ASK_STYLES,
  BEST_HOURS,
  CARD_PARTS,
  CHECKIN_PROMPTS,
  DECIDE_STYLES,
  ENERGY_LABELS,
  MAX_MOTIVES,
  MOTIVES,
  WORK_STAGES,
  askHint,
  cardParts,
  checkinStreak,
  weekStartOf,
} from '@/lib/team/player-core'
import { isOnTeam, readCard, readMyCheckins } from '@/lib/team/player'
import { saveCheckinAction, savePlayerCardAction } from './actions'

// /team: YOUR PLAYER CARD AND WEEKLY CHECK-IN (owner 2026-12-13, Player System phases 1 and 2; doc
// https://claude.ai/artifact/S1yD14QwVt7Pa5hFyLyRSi). Anyone with a live `team` tag writes their own card here
// (the whole Team reads it on /admin/team and beside every assign) and answers a three-minute PULSE check-in
// once a week. The card is the person's own words; astrology and Human Design are never read here.

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your Player Card' }

const STAGE_OPTIONS = [
  { value: '', label: 'Not rated' },
  { value: '1', label: '1 · Drains me' },
  { value: '2', label: '2' },
  { value: '3', label: '3 · Fine' },
  { value: '4', label: '4' },
  { value: '5', label: '5 · Lights me up' },
]
const shortDay = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function Group({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-labelledby={id} className="space-y-2">
      <p id={id} className="mu-label">{label}</p>
      {hint ? <p className="text-meta text-muted">{hint}</p> : null}
      {children}
    </div>
  )
}

export default async function TeamPlayerPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const profileId = await requireProfileId()
  const onTeam = await isOnTeam(profileId)
  if (!onTeam) {
    return (
      <FocusTemplate title="Player Card" description="This page is for people on the Frequency Team.">
        <p className="text-body text-muted">
          If you help run Frequency as staff, a volunteer or a collaborator, ask Daniel to add you to the Team. Then you can write your
          Player Card here and check in each week.
        </p>
      </FocusTemplate>
    )
  }

  const sp = await searchParams
  const [{ card, updatedAt }, checkins, me] = await Promise.all([readCard(profileId), readMyCheckins(profileId), getCachedViewerProfile()])
  const thisWeek = weekStartOf(dayKeyIn(null, new Date()))
  const current = checkins.find((c) => c.weekStart === thisWeek) ?? null
  const streak = checkinStreak(checkins.map((c) => c.weekStart), thisWeek)
  const parts = cardParts(card)
  const hint = askHint(me?.display_name ?? 'You', card)

  return (
    <FocusTemplate
      eyebrow="Team"
      title="Your Player Card"
      description="How to work with you, in your own words. Your whole team sees it, and it shows beside every ask that comes your way."
      width="wide"
    >
      {sp.saved === 'card' && <p role="status" className="mb-4 rounded-card bg-success-bg p-3 text-body-sm text-text">Your card is saved.</p>}
      {sp.saved === 'checkin' && <p role="status" className="mb-4 rounded-card bg-success-bg p-3 text-body-sm text-text">Thanks. Your check-in is in for this week.</p>}
      {sp.error && <p role="alert" className="mb-4 rounded-card bg-danger-bg p-3 text-body-sm text-text">That did not save. Try again in a moment.</p>}

      <section className="mb-10" aria-labelledby="checkin-title">
        <SectionHeader title={current ? 'This week’s check-in (you can change it)' : 'This week’s check-in'} />
        <p id="checkin-title" className="mb-3 text-body-sm text-muted">
          Three minutes, five beats. Week of {shortDay(thisWeek)}.{streak > 1 ? ` ${streak} weeks in a row.` : ''} Only you and the Team leads see your answers.
        </p>
        <form action={saveCheckinAction} className="space-y-4 rounded-card border border-border bg-surface p-4">
          <Group id="energy-label" label="Presence: how is your energy?">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {ENERGY_LABELS.map((label, i) => (
                <Radio key={label} name="energy" value={String(i + 1)} label={`${i + 1} · ${label}`} defaultChecked={current?.energy === i + 1} required />
              ))}
            </div>
          </Group>
          {CHECKIN_PROMPTS.map((p) => (
            <Field key={p.key} label={`${p.beat}: ${p.label}`}>
              <Textarea name={p.key} rows={2} maxLength={280} defaultValue={current?.answers[p.key] ?? ''} />
            </Field>
          ))}
          <Button type="submit">{current ? 'Update check-in' : 'Send check-in'}</Button>
        </form>
        {checkins.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-meta text-muted" aria-label="Your recent weeks">
            {checkins.map((c) => (
              <li key={c.weekStart} className="rounded-full border border-border px-2 py-1">{shortDay(c.weekStart)} · energy {c.energy}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="card-title">
        <SectionHeader title="Your card" />
        <p id="card-title" className="mb-3 text-body-sm text-muted">
          {parts === 0 ? 'Not started yet. About ten minutes.' : `${parts} of ${CARD_PARTS} parts written${updatedAt ? `, last saved ${shortDay(updatedAt.slice(0, 10))}` : ''}.`}{' '}
          Your teammates see the hint: {hint ? <span className="text-text">&ldquo;{hint}&rdquo;</span> : 'nothing yet, until you say how you like to be asked.'}
        </p>
        <form action={savePlayerCardAction} className="space-y-6 rounded-card border border-border bg-surface p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Give me" hint="What helps you do your best work"><Textarea name="give" rows={2} maxLength={280} defaultValue={card.give} /></Field>
            <Field label="Don’t give me" hint="What drains or derails you"><Textarea name="avoid" rows={2} maxLength={280} defaultValue={card.avoid} /></Field>
          </div>
          <Field label="How I like feedback"><Input name="feedback" maxLength={280} defaultValue={card.feedback} placeholder="Straight away, in private, with an example" /></Field>

          <div className="grid gap-6 md:grid-cols-2">
            <Group id="ask-label" label="How I like to be asked">
              {ASK_STYLES.map((a) => <Radio key={a.key} name="ask" value={a.key} label={a.label} defaultChecked={card.ask === a.key} />)}
            </Group>
            <Group id="decide-label" label="How I decide">
              {DECIDE_STYLES.map((d) => <Radio key={d.key} name="decide" value={d.key} label={d.label} defaultChecked={card.decide === d.key} />)}
            </Group>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <Group id="hours-label" label="When I’m at my best">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {BEST_HOURS.map((h) => <Checkbox key={h.key} name="hours" value={h.key} label={h.label} defaultChecked={card.hours.includes(h.key)} />)}
              </div>
            </Group>
            <Field label="Hours I can give a week" hint="Your own number. The workload strip uses it instead of 40.">
              <Input name="capacityHours" type="number" inputMode="numeric" min={0} max={80} defaultValue={card.capacityHours ?? ''} />
            </Field>
          </div>

          <Group id="motives-label" label="Why I’m here" hint={`Pick up to ${MAX_MOTIVES}.`}>
            <div className="grid gap-2 sm:grid-cols-2">
              {MOTIVES.map((m) => <Checkbox key={m.key} name="motives" value={m.key} label={m.label} defaultChecked={card.motives.includes(m.key)} />)}
            </div>
          </Group>

          <Group id="stages-label" label="Energy for each stage of the work" hint="Work moves through five stages. Rate how each one feels to you.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {WORK_STAGES.map((s) => (
                <Field key={s.key} label={s.label} hint={s.blurb}>
                  <Select name={`stage_${s.key}`} defaultValue={card.stages[s.key] ? String(card.stages[s.key]) : ''} options={STAGE_OPTIONS} />
                </Field>
              ))}
            </div>
          </Group>

          <Field label="My growth edge this season" hint="One sentence. We come back to it at the next solstice or equinox.">
            <Input name="growthEdge" maxLength={280} defaultValue={card.growthEdge} />
          </Field>

          <p className="text-meta text-muted">
            Your astrology reading and how you match with each teammate show on the Team page once you add your birth date and opt in
            under Settings, Connections. Human Design is on the way.
          </p>
          <Button type="submit">Save my card</Button>
        </form>
      </section>
    </FocusTemplate>
  )
}
