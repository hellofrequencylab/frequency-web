import type { PhaseLockState } from './schedule'
import type { LessonContent } from './store'
import type { JourneyTree } from './tree'

// What the player page may send to the browser for a week that has not opened. PURE.
//
// The page hands the whole lesson map to a client component, so anything left in it is in the page
// source for whoever opens /journeys/<slug>/play?lesson=<id>, locked or not. The lock the member
// sees is drawn in the browser; this is the part that holds on the server.

/** The lesson map with every lesson of a locked phase withheld. The source map is not changed. */
export function withholdLockedLessons(
  tree: JourneyTree,
  locks: readonly PhaseLockState[],
  lessonsById: Readonly<Record<string, LessonContent>>,
): Record<string, LessonContent> {
  const out: Record<string, LessonContent> = { ...lessonsById }
  tree.phases.forEach((phase, i) => {
    if (!locks[i]?.locked) return
    for (const m of phase.modules)
      for (const l of m.lessons) {
        const content = out[l.id]
        if (content) out[l.id] = { ...content, body: null, media: null, check: null, coachingPrompt: null, warmupMessage: null }
      }
  })
  return out
}
