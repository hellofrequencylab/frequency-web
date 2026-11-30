import type { Health } from '@/lib/calendar/planner/board'
import type { PlanStage } from '@/lib/calendar/planner/types'
import { KINDS } from '@/lib/calendar/planner/kinds'

// THE PARTS A PLAN IS DRAWN WITH, shared by the places that list Plans (the Plans place's Board and
// List): its health pill and its stage pill. Server-safe; the click is the caller's.

/** The health of a Plan as a pill. The word is always printed, so colour is never the only signal. */
export function HealthPill({ health }: { health: Health }) {
  return (
    <span className="cal-pill" data-health={health.key} style={{ background: health.bg, color: health.fg }}>
      {health.label}
    </span>
  )
}

/** The stage a Plan is in as a pill, in the stage's own colours. `label` is the word a person reads. */
export function StagePill({ stage, label }: { stage: PlanStage; label: string }) {
  const look = KINDS[stage]
  return (
    <span className="cal-pill" style={{ background: look.bg, border: look.bd, color: look.fg }}>
      {label}
    </span>
  )
}

