import { Sparkles } from 'lucide-react'
import type { BirthSky } from '@/lib/astrology/sky-data'
import { monthSkyNote, solarReturnNote } from '@/lib/astrology/seasons'

// YOUR SEASON (Birth Chart Resonance M3; LIVE-4405): the solar return around the birthday and the house of the
// chart the Sun is lighting this month. Only ever drawn for the person themselves (/team, /profile/chart).
export function SeasonNotes({ sky, birthDate, today }: { sky: BirthSky | null; birthDate: string | null; today: string }) {
  const solar = solarReturnNote(birthDate, today)
  const month = monthSkyNote(sky, today)
  if (!solar && !month) return null
  return (
    <section aria-label="Your season" className="mb-10 rounded-card border border-border bg-surface p-5" data-season-notes>
      <h2 className="flex items-center gap-2 font-display text-lead text-text">
        <Sparkles className="size-4 text-primary-strong" aria-hidden />
        Your season
      </h2>
      <ul className="mt-2 space-y-2 text-body-sm text-text">
        {solar ? <li className="font-semibold">{solar}</li> : null}
        {month ? <li>{month.text}</li> : null}
      </ul>
    </section>
  )
}
