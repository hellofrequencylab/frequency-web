// THE FALLBACK COVER (design parts JourneyCard and Cover, 2026-12-15 "Frequency Journeys"). A Journey
// with no photo draws its own shape: one linked circle for each week, the week the member is in
// filled with the orb. A one-week Journey draws its steps around a single orb, the done ones filled.
// "One circle is one step, or one week."
//
// Drawn in HTML, not SVG: the orb is the core --fq-pa-orb gradient, which an SVG fill cannot read.
// No colour of its own; the rules are the `.jy-cover .cv` block in members-journey.css.

const MAX_WEEKS = 12
const MAX_STEPS = 16

export function JourneyCover({
  weeks,
  at = 0,
  steps = 0,
  stepsDone = 0,
}: {
  /** Weeks (or months) in the Journey. */
  weeks: number
  /** 0-based week the member is in: that circle carries the orb. */
  at?: number
  /** For a one-week Journey: its steps, drawn around the orb. */
  steps?: number
  stepsDone?: number
}) {
  if (weeks > 1) {
    const n = Math.min(weeks, MAX_WEEKS)
    const on = Math.min(Math.max(at, 0), n - 1)
    return (
      <span className="jy-cover multi" aria-hidden="true">
        <span className={n <= 4 ? 'cv' : n <= 6 ? 'cv m' : 'cv s'}>
          {Array.from({ length: n }, (_, i) => (
            <i key={i} className={i === on ? 'f' : undefined} />
          ))}
        </span>
      </span>
    )
  }

  const n = Math.min(Math.max(steps, 0), MAX_STEPS)
  return (
    <span className="jy-cover" aria-hidden="true">
      <span className="cv one">
        <i className="f" />
        {Array.from({ length: n }, (_, i) => (
          <b key={i} className={i < stepsDone ? 'd' : undefined} style={{ transform: `rotate(${Math.round((i / n) * 360)}deg) translateY(-56px)` }} />
        ))}
      </span>
    </span>
  )
}
