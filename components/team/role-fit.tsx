import type { BirthSky } from '@/lib/astrology/sky-data'
import { roleFit } from '@/lib/team/team-rhythm'

// ROLE FIT (Birth Chart Resonance T2): the two Frequency seats a teammate's chart is wired for, each with what in
// the chart points there. A suggestion for a conversation, never a decision: no seat, pay or hiring code reads it.
export function RoleFit({ sky, name }: { sky: BirthSky | null; name: string | null }) {
  const fits = roleFit(sky)
  if (!fits || fits.length === 0) return null
  return (
    <section aria-label="Role fit" className="mb-10" data-team-role-fit>
      <h2 className="mb-1 font-display text-lead text-text">{name ? `Seats ${name} is wired for` : 'Seats you are wired for'}</h2>
      <p className="mb-4 text-body-sm text-muted">From the chart. A starting point for a conversation about where to help, not a decision.</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {fits.map((f) => (
          <li key={f.key} className="rounded-card border border-border bg-surface p-4">
            <h3 className="font-display text-body-lg text-text">{f.label}</h3>
            <p className="mt-1 text-body-sm text-text">Someone who {f.blurb}.</p>
            <p className="mt-3 text-meta text-muted">{f.why.join(' · ')}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
