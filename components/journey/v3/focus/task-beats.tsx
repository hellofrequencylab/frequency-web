import Link from 'next/link'
import { FqIcon } from '@/components/frequency/icon'
import { ONBOARDING_HOME } from '@/lib/team/onboarding/contract'
import { taskLinks, type SectionSettings, type TaskSettings } from '@/lib/team/onboarding/lesson-task'
import { SandboxPanel } from '@/components/team/onboarding/sandbox-panel'

// TEAM ONBOARDING STUDY BLOCK, AS ONE THREAD (JRN-037; design "Frequency Journeys", TaskBeats part). The rebuilt
// Focus view draws a block's sections (each: what to build, Tour, Sandbox, Play) and its one Check as the step's
// own structure, straight on the page: no card around it and no box inside a box. Only what a section has is drawn. "Was this clear?" moved
// to the StepBar after the work, so it is not here. A Server Component, handed to the client player in its
// node map like the practice detail.

// Each line finishes "Done when …".
const DONE_WHEN: Record<TaskSettings['check'], string> = {
  auto: 'the work for every section is there. Frequency checks it when you mark this complete, and says what is missing.',
  self: 'you have done every section. You tick this one off yourself.',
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
  return (
    <ol className="jy-beats" aria-label="Your study block">
      {task.sections.map((section, i) => (
        <SectionBeat key={section.key} n={i + 1} first={i === 0} section={section} handle={handle} sandboxSlug={sandboxSlug} />
      ))}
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

function SectionBeat({ n, first, section, handle, sandboxSlug }: { n: number; first: boolean; section: SectionSettings; handle: string | null; sandboxSlug: string | null }) {
  const links = taskLinks(section, { handle, sandboxSlug })
  return (
    <li className={first ? 'now' : ''}>
      <span className="n">
        <FqIcon name={links.tourInSandbox ? 'space' : 'compass'} />
      </span>
      <div className="c">
        <h2 className="h3">
          {n}. {section.title}
        </h2>
        {section.build && <p>{section.build}</p>}
        {(links.tour || links.sandbox || links.needsSandbox) && (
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
        )}
        {/* Section A7 makes the sandbox every later block builds in (LIVE-3783). */}
        {section.key === 'A7' && <SandboxPanel sandboxSlug={sandboxSlug} />}
        {section.play && (
          <p>
            <b>Play:</b> {section.play}
          </p>
        )}
      </div>
    </li>
  )
}
