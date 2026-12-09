import { CopyInvite } from '@/components/circles/copy-invite'
import { starterKit } from '@/lib/circles/starter-kit'
import type { CircleCallout } from '@/lib/circles/templates'

// THE STARTING KIT, INSIDE THE BUILDER (LIVE-3281). The first-meetup plan, what to bring and the
// invite a Host read on the Starter page travel into the draft as `launch` notes; this panel keeps
// them in front of the Host while they fill in the form, so the page that convinced them is not gone
// the moment they press Start. Draws nothing for a draft with no kit (a Circle started from scratch,
// or a Program Chapter). Edit-mode only: it never reaches the published Circle.
export function StarterKitPanel({ editorNotes }: { editorNotes: CircleCallout[] }) {
  const kit = starterKit(editorNotes)
  if (!kit.need && !kit.invite && kit.firstMeetup.length === 0) return null
  return (
    <details className="rounded-card border border-primary/30 bg-primary-bg/20 p-4" open>
      <summary className="cursor-pointer text-body-sm font-semibold text-text">Your starting kit</summary>
      <p className="mt-2 text-body-sm leading-relaxed text-muted">
        Three things to do from here: set your day, time and place below, send the invite to three people, then run
        the first meetup with this plan.
      </p>
      {kit.firstMeetup.length > 0 && (
        <div className="mt-4">
          <p className="eyebrow text-subtle">Your first meetup</p>
          <ul className="mt-1.5 space-y-1.5">
            {kit.firstMeetup.map((beat) => (
              <li key={beat.label || beat.body} className="text-body-sm leading-relaxed text-text">
                {beat.label && <span className="font-semibold">{beat.label}. </span>}
                {beat.body}
              </li>
            ))}
          </ul>
        </div>
      )}
      {kit.need && (
        <div className="mt-4">
          <p className="eyebrow text-subtle">What you need</p>
          <p className="mt-1.5 text-body-sm leading-relaxed text-text">{kit.need}</p>
        </div>
      )}
      {kit.invite && (
        <div className="mt-4">
          <p className="eyebrow text-subtle">The invite</p>
          <div className="mt-1.5">
            <CopyInvite text={kit.invite} />
          </div>
        </div>
      )}
    </details>
  )
}
