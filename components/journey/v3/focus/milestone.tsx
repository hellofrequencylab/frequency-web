'use client'

// Week done and Journey done (JRN-045, design parts MilestonesDesktop / MilestonesPhone / Certificate).
//
// The finish waits behind one more tap in the StepBar's spot ("Finish Week 1"); this is what that tap
// opens, IN the Focus view, not a pop-up over it. One ring per week: the finished ones are filled, the
// one just finished fills once (.jy-rings i.new, held still under reduced motion) and then nothing moves.
//   • Week done   → "Week 2, done.", what comes next (a meetup, the next week and when it opens), and
//                    the way on: the next step when it is open, else back to the Course.
//   • Journey done → "You made it through.", what it took (weeks, steps) and what it paid (Gems, read
//                    from the grant itself, never a made-up number), and the certificate when the host
//                    turned it on. The certificate reads Certified (owner 2026-12-15, JRN-048): the finish
//                    issues the credential and Share certificate opens its public page. A course that
//                    certifies by review shows the way to send in the Community Book instead.

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { formatDateMedium, formatDateWeekday } from '@/lib/format-date'

interface NextUp {
  /** "Thu 7" style date chip, or null for an undated line. */
  at: Date | null
  title: string
  sub?: string | null
}

export interface FocusMilestone {
  kind: 'phase' | 'journey'
  /** The heading's first words: "Week 2" for a week, the Journey's title for a finish. */
  title: string
  unit: 'week' | 'month'
  gems: number
  /** Index of the week just finished (its ring fills). */
  weekIndex: number
  /** Whether each week is done, in order (the filled rings). */
  weeksDone: boolean[]
  steps: number
  certificate: boolean
  nextUp: NextUp[]
  /** The Certified credential the finish just issued (public at /credentials/<id>), when there is one. */
  credentialId?: string | null
  /** A course that certifies by review: where to send in the Community Book instead. */
  certifyHref?: string | null
}

export function MilestoneView({
  milestone,
  memberName,
  courseHref,
  libraryHref,
  nextStep,
}: {
  milestone: FocusMilestone
  memberName: string | null
  courseHref: string
  libraryHref: string
  /** Go on to the next open step, when there is one (a week finish only). */
  nextStep: (() => void) | null
}) {
  const headRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headRef.current?.focus(), [])
  const isJourney = milestone.kind === 'journey'
  const weeks = milestone.weeksDone.length
  const reviewFirst = !!milestone.certifyHref
  const credentialHref = milestone.credentialId ? `/credentials/${milestone.credentialId}` : null
  const unitWord = (n: number) => `${milestone.unit}${n === 1 ? '' : 's'}`

  return (
    <section className="jy-mile" aria-labelledby="jy-mile-h">
      <div className="m">
        <span className="jy-rings" aria-hidden="true">
          {milestone.weeksDone.map((done, i) => (
            <i key={i} className={[done || i === milestone.weekIndex ? 'f' : '', i === milestone.weekIndex ? 'new' : ''].join(' ').trim()} />
          ))}
        </span>
        <div className="stack">
          <h1 className="h1" id="jy-mile-h" ref={headRef} tabIndex={-1}>
            {isJourney ? (
              <>
                You made it <span className="serif">through.</span>
              </>
            ) : (
              <>
                {milestone.title}, <span className="serif">done.</span>
              </>
            )}
          </h1>
          {!isJourney && milestone.gems > 0 && <p className="why">{`💎 ${milestone.gems} Gems for finishing it.`}</p>}
        </div>

        {isJourney && (
          <div className="jy-stats">
            <div>
              <b>{weeks}</b>
              <span>{unitWord(weeks)}</span>
            </div>
            <div>
              <b>{milestone.steps}</b>
              <span>{milestone.steps === 1 ? 'step' : 'steps'}</span>
            </div>
            {milestone.gems > 0 && (
              <div>
                <b>{`💎 ${milestone.gems}`}</b>
                <span>Gems</span>
              </div>
            )}
          </div>
        )}

        {isJourney && milestone.certificate && (
          <div className="jy-cert fq-iri-rim">
            <span className="k">{reviewFirst ? 'Certificate · Certified after review' : 'Certificate · Certified'}</span>
            <span className="h2">{milestone.title}</span>
            {memberName && (
              <>
                <span className="t2 aw">Awarded to</span>
                <span className="serif nm">{memberName}</span>
              </>
            )}
            <div className="sig">
              <span className="t2" suppressHydrationWarning>
                {formatDateMedium(new Date())}
              </span>
              <span className="jy-logo" role="img" aria-label="Frequency" />
            </div>
          </div>
        )}

        {!isJourney && milestone.nextUp.length > 0 && (
          <div className="jy-nextup">
            {milestone.nextUp.map((n, i) => {
              const [day, date] = n.at ? formatDateWeekday(n.at).split(', ') : [null, null]
              return (
                <div key={i} className="jy-opens">
                  {n.at && (
                    <span className={i === 0 ? 'jy-date' : 'jy-date calm'} aria-hidden="true">
                      {day}
                      <b>{date?.split(' ')[1]}</b>
                    </span>
                  )}
                  <span className="grow">
                    <span className="t1">{n.title}</span>
                    {n.sub && <span className="t2">{n.sub}</span>}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="jy-acts">
        {isJourney ? (
          <>
            {milestone.certificate && reviewFirst && milestone.certifyHref ? (
              <Link href={milestone.certifyHref} className="btn pa lg">
                Send in your Community Book
              </Link>
            ) : milestone.certificate && credentialHref ? (
              <Link href={credentialHref} className="btn pa lg">
                Share certificate
              </Link>
            ) : milestone.certificate ? (
              <button type="button" className="btn pa lg" onClick={() => window.print()}>
                Save certificate
              </button>
            ) : null}
            <Link href={libraryHref} className={milestone.certificate ? 'btn lg' : 'btn pa lg'}>
              Back to Library
            </Link>
          </>
        ) : nextStep ? (
          <>
            <button type="button" className="btn pa lg" onClick={nextStep}>
              Keep going
            </button>
            <Link href={courseHref} className="btn lg">
              Back to Course
            </Link>
          </>
        ) : (
          <Link href={courseHref} className="btn pa lg">
            Back to Course
          </Link>
        )}
      </div>
    </section>
  )
}
