import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { ONBOARDING_HOME } from '@/lib/team/onboarding/contract'
import { taskLinks, type TaskSettings } from '@/lib/team/onboarding/lesson-task'
import { SandboxPanel } from '@/components/team/onboarding/sandbox-panel'

// TEAM ONBOARDING TASK, AS ONE THREAD (JRN-037; design "Frequency Journeys", TaskBeats part). The rebuilt
// Focus view draws a task's Tour, Sandbox, Play and Check as the step's own structure, straight on the page:
// no card around it and no box inside a box. Only the beats the task has are drawn. "Was this clear?" moved
// to the StepBar after the work, so it is not here. A Server Component, handed to the client player in its
// node map like the practice detail.

// Each line finishes "Done when …".
const DONE_WHEN: Record<TaskSettings['check'], string> = {
  auto: 'the work is there. Frequency checks it when you mark this complete, and says what is missing.',
  quiz: 'you pass the short quiz on this step.',
  self: 'you have done it. You tick this one off yourself.',
}

export function TaskBeats({
  task,
  handle,
  sandboxSlug,
}: {
  task: TaskSettings
  /** The teammate's own handle, for links that carry {handle}. */
  handle: string | null
  /** Their sandbox Space slug, or null before they have made one. */
  sandboxSlug: string | null
}) {
  const links = taskLinks(task, { handle, sandboxSlug })
  const hasTour = !!(links.tour || links.sandbox || links.needsSandbox)
  return (
    <ol className="jy-beats" aria-label="Your task">
      {hasTour && (
        <li className="now">
          <span className="n">
            <FqIcon name="compass" />
          </span>
          <div className="c">
            <h2 className="h3">{links.tourInSandbox ? 'Sandbox' : 'Tour'}</h2>
            <p>{links.tourInSandbox ? 'Try it in your own practice Space, where nothing you do reaches anyone.' : 'See the real screen first. It opens in a new tab, so this step keeps its place.'}</p>
            <span className="flex flex-wrap gap-2">
              {links.tour && (
                <Link href={links.tour} target="_blank" rel="noopener" className="btn">
                  {links.tourInSandbox ? 'Open in my sandbox' : 'Tour it'}
                  <FqIcon name="arrow" />
                </Link>
              )}
              {links.sandbox && (
                <Link href={links.sandbox} target="_blank" rel="noopener" className="btn">
                  Open my sandbox
                  <FqIcon name="arrow" />
                </Link>
              )}
              {links.needsSandbox && (
                <Link href={ONBOARDING_HOME} className="btn">
                  Make my sandbox first
                </Link>
              )}
            </span>
          </div>
        </li>
      )}
      {/* Task A7 makes the sandbox every later task builds in (LIVE-3783). */}
      {task.key === 'A7' && (
        <li>
          <span className="n">
            <FqIcon name="space" />
          </span>
          <div className="c">
            <h2 className="h3">Sandbox</h2>
            <SandboxPanel sandboxSlug={sandboxSlug} />
          </div>
        </li>
      )}
      {task.play && (
        <li className={hasTour ? '' : 'now'}>
          <span className="n">
            <FqIcon name="tip" />
          </span>
          <div className="c">
            <h2 className="h3">Play</h2>
            <p>{task.play}</p>
          </div>
        </li>
      )}
      <li>
        <span className="n">
          <FqIcon name="check" />
        </span>
        <div className="c">
          <h2 className="h3">Check</h2>
          <p>
            <b>Done when</b> {DONE_WHEN[task.check]}
          </p>
        </div>
      </li>
    </ol>
  )
}
