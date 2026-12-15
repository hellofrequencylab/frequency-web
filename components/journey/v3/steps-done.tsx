// THE WHOLE-JOURNEY COUNT (owner 2026-12-15: "Create clear progress indicators on everything").
// One plain line and one thin bar: "3 of 10 steps done". Library cards and the Course head both
// draw it from the same required-step totals (lib/journeys/tree.ts doneRequired / totalRequired),
// so the two never disagree. The what's-left line beside it still says what this week asks.
export function StepsDone({ done, total, className }: { done: number; total: number; className?: string }) {
  if (total <= 0) return null
  const d = Math.max(0, Math.min(done, total))
  return (
    <span className={className ? `jy-prog ${className}` : 'jy-prog'}>
      <span className="tx">
        {d} of {total} {total === 1 ? 'step' : 'steps'} done
      </span>
      <span className="bar" aria-hidden="true">
        <i style={{ width: `${(d / total) * 100}%` }} />
      </span>
    </span>
  )
}
