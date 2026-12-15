import Link from 'next/link'
import { phStyle } from '@/components/frequency/members/shared/avatar'

// UP NEXT (design part UpNext, 2026-12-15 "Frequency Journeys"): the way back in. Cover, the next
// step, one action, what's left. Library and Course both draw it, so the two never disagree about
// where a member is. The action is the screen's ONE filled button; when there is nothing to do yet
// (caught up, finished) the caller passes `quiet` and it becomes an outline, because a finish is
// not a call to action.

export function UpNext({
  kicker,
  title,
  titleHref,
  why,
  cta,
  sub,
  left,
  cover,
  coverImage,
  coverFocus,
  slim = false,
  label = 'Up next',
}: {
  kicker: string
  title: string
  /** Where the title leads (Library: the Journey's Course page). */
  titleHref?: string
  why?: React.ReactNode
  cta?: { href: string; label: string; quiet?: boolean } | null
  /** "Exercise · 10 min", beside the action. */
  sub?: string | null
  /** The what's-left line. */
  left?: React.ReactNode
  /** The drawn cover, for a Journey with no photo. */
  cover?: React.ReactNode
  coverImage?: string | null
  coverFocus?: string | null
  /** Course: the cover already sits beside the title, so a phone drops it here. */
  slim?: boolean
  label?: string
}) {
  return (
    <section className={slim ? 'jy-hero slim' : 'jy-hero'} aria-label={label}>
      {coverImage ? (
        <span className="ph" aria-hidden="true" style={{ ...phStyle(coverImage), backgroundPosition: coverFocus ?? undefined }} />
      ) : (
        cover ?? <span className="ph" aria-hidden="true" />
      )}
      <div className="c">
        <span className="k">{kicker}</span>
        <h2 className="h2">{titleHref ? <Link href={titleHref}>{title}</Link> : title}</h2>
        {why ? <p className="why">{why}</p> : null}
        {cta ? (
          <div className="go">
            <Link className={cta.quiet ? 'btn lg' : 'btn pa lg'} href={cta.href}>
              {cta.label}
            </Link>
            {sub ? <span className="t2">{sub}</span> : null}
          </div>
        ) : null}
        {left}
      </div>
    </section>
  )
}
