import { Button } from '@/components/ui/button'
import { Field, Textarea } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { CHECKIN_TEXT_MAX, ENERGY_LEVELS, checkInPrompt, type TeamCheckIn } from '@/lib/team/team-rhythm'
import { saveTeamCheckInAction } from '@/app/(main)/team/checkin-actions'

// THE WEEKLY CHECK-IN on /team (Birth Chart Resonance T2, LIVE-4402). Two minutes once a week: energy, what felt
// heavy, what would help. The questions are tuned to how the person decides (their Human Design authority), and a
// second save in the same week replaces the first. Only Team admins read the answers.
export function WeeklyCheckIn({ sky, current, flash }: { sky: BirthSky | null; current: TeamCheckIn | null; flash: 'saved' | 'error' | null }) {
  const prompt = checkInPrompt(sky)
  return (
    <section id="check-in" aria-labelledby="check-in-h" className="mb-10 rounded-card border border-border bg-surface p-5" data-team-check-in>
      <h2 id="check-in-h" className="font-display text-lead text-text">This week&apos;s check-in</h2>
      <p className="mt-1 text-body-sm text-muted">
        {prompt.lead} Only Team admins read it.{prompt.from ? ` Tuned to your ${prompt.from}.` : ''}
      </p>
      {flash === 'saved' ? <p role="status" className="mt-3 rounded-card bg-success-bg p-2 text-body-sm text-text">Saved. Thanks for checking in.</p> : null}
      {flash === 'error' ? <p role="alert" className="mt-3 rounded-card bg-danger-bg p-2 text-body-sm text-text">That did not save. Pick your energy and try again.</p> : null}
      <form action={saveTeamCheckInAction} className="mt-4 space-y-4">
        <fieldset>
          <legend className="text-body-sm font-semibold text-text">How is your energy this week?</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {ENERGY_LEVELS.map((l) => (
              <Radio key={l.value} name="energy" value={String(l.value)} label={l.label} defaultChecked={current?.energy === l.value} required />
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={prompt.heavy}>
            <Textarea name="heavy" rows={3} maxLength={CHECKIN_TEXT_MAX} defaultValue={current?.heavy ?? ''} />
          </Field>
          <Field label={prompt.need}>
            <Textarea name="need" rows={3} maxLength={CHECKIN_TEXT_MAX} defaultValue={current?.need ?? ''} />
          </Field>
        </div>
        <Button type="submit">{current ? 'Update my check-in' : 'Check in'}</Button>
      </form>
    </section>
  )
}
