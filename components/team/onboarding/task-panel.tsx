import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Box, CircleCheck, Compass, Sparkles } from 'lucide-react'
import { capsLabel } from '@/components/ui/caps-label'
import { buttonClasses } from '@/components/ui/button'
import { ONBOARDING_HOME } from '@/lib/team/onboarding/contract'
import { taskLinks, type TaskSettings } from '@/lib/team/onboarding/lesson-task'
import { SandboxPanel } from './sandbox-panel'

// TEAM ONBOARDING, the task panel on a lesson (the plan's "task card"). A Journey lesson that carries settings.onboarding is a task, and this card
// is its four beats under the lesson's own words: Tour (the real screen), Open my sandbox (the same screen in
// the person's practice Space), the Play prompt, and how it is checked off. A Server Component: the focus
// player page renders one per task and hands it to the client player in its node map, so the player ships no
// extra code for it. Links open in a new tab so the lesson keeps its place.

const CHECK_LINE: Record<TaskSettings['check'], string> = {
  auto: 'Frequency checks this one itself. Tap "Mark complete" when it is done and it will say what is missing.',
  quiz: 'Pass the short quiz on this step to check it off.',
  self: 'Tick it off when you have done it.',
}

export function TaskPanel({
  task,
  handle,
  sandboxSlug,
  check,
}: {
  task: TaskSettings
  /** The teammate's own handle, for links that carry {handle}. */
  handle: string | null
  /** Their sandbox Space slug, or null before they have made one. */
  sandboxSlug: string | null
  /** What sits under the check line: the "Was this clear?" question. */
  check?: ReactNode
}) {
  const links = taskLinks(task, { handle, sandboxSlug })
  return (
    <section aria-label="Your task" className="mt-4 max-w-prose space-y-4 rounded-card border border-border bg-surface-elevated/40 p-4 sm:p-5">
      <p className={capsLabel('text-2xs font-semibold text-muted')}>Tour it, build it, play with it, check it off</p>

      {(links.tour || links.sandbox || links.needsSandbox) && (
        <div className="flex flex-wrap items-center gap-2">
          {links.tour && (
            <Link href={links.tour} target="_blank" rel="noopener" className={buttonClasses('primary', 'sm')}>
              {links.tourInSandbox ? <Box className="h-4 w-4" aria-hidden /> : <Compass className="h-4 w-4" aria-hidden />}
              {links.tourInSandbox ? 'Open in my sandbox' : 'Tour'}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
          {links.sandbox && (
            <Link href={links.sandbox} target="_blank" rel="noopener" className={buttonClasses('secondary', 'sm')}>
              <Box className="h-4 w-4" aria-hidden /> Open my sandbox
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
          {links.needsSandbox && (
            <Link href={ONBOARDING_HOME} className={buttonClasses('secondary', 'sm')}>
              <Box className="h-4 w-4" aria-hidden /> Make my sandbox first
            </Link>
          )}
        </div>
      )}

      {/* Task A7 makes the sandbox every later task builds in (LIVE-3783). */}
      {task.key === 'A7' && <SandboxPanel sandboxSlug={sandboxSlug} />}

      {task.play && (
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
          <p className="text-body-sm leading-relaxed text-text">
            <span className="font-semibold">Play: </span>
            {task.play}
          </p>
        </div>
      )}

      <div className="flex items-start gap-2 border-t border-border pt-3">
        <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden />
        <div className="min-w-0">
          <p className="text-body-sm leading-relaxed text-muted">
            <span className="font-semibold text-text">Check: </span>
            {CHECK_LINE[task.check]}
          </p>
        </div>
      </div>
      {check}
    </section>
  )
}
