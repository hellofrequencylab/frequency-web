// /launch-school under the Frequency design: Launch School, Frequency's free self-paced courses that double as
// onboarding (owner 2026-12-07). Launch 101 gets a business open; Launch 102 gets it going. Every lesson's "Do it"
// opens the real launch step, so the course and the setup are one walk.
//
// THE COUNT. "Businesses launched" is the number of businesses whose owner finished Launch 101 and finished their
// launch (lib/courses/launch-school.ts). It shows only from LAUNCH_COUNT_FLOOR up; below that the hero says what
// counts instead, never a small number.
//
// Drawn with the directory pieces every /discover index and /courses share (dir-parts). Server component, no
// client JS. Cards link each course's ONE home (courseHref), never /journeys/*.

import Link from 'next/link'
import type { CourseCard } from '@/lib/courses/library'
import { CORE_COURSE_LABEL, courseHref, LIBRARY_HREF, LIBRARY_NAME } from '@/lib/courses/tracks'
import { LAUNCH_SCHOOL_COURSES, LAUNCH_SCHOOL_NAME } from '@/lib/courses/launch-school'
import { formatMinutes } from '@/components/journey/discovery-widgets'
import { count, DirCard, DirGrid, DirHero, DirPage, DirSection, photo } from '../discover/dir-parts'

const STEPS = [
  { n: '1', icon: 'lesson', href: courseHref('launch-101'), title: 'Read a little', body: 'Each step starts with a short read and one example business.' },
  { n: '2', icon: 'check', href: '/launch', title: 'Do the real thing', body: 'Then one button opens that step on Frequency. Your Spotlight, your Space, your first offer, your people.' },
  { n: '3', icon: 'flag', href: courseHref('launch-101'), title: 'Open your doors', body: 'Finish Launch 101 and your launch, and your business counts on the board.' },
] as const

export function FrequencyLaunchSchool({ courses, launched }: { courses: CourseCard[]; launched: number | null }) {
  const bySlug = new Map(courses.map((c) => [c.slug, c]))
  const first = LAUNCH_SCHOOL_COURSES[0]
  return (
    <DirPage side="e">
      <DirHero
        crumbs={[{ label: 'Home', href: '/' }, { label: LIBRARY_NAME, href: LIBRARY_HREF }, { label: LAUNCH_SCHOOL_NAME }]}
        image={photo('boc-circle-dusk.jpg')}
        title={
          <>
            {LAUNCH_SCHOOL_NAME}. Learn it while you <em className="fq-iri-text">open your doors.</em>
          </>
        }
        lede={
          launched !== null
            ? `${launched.toLocaleString('en-US')} businesses launched through ${LAUNCH_SCHOOL_NAME} so far. Free, self-paced, a few short steps each, and every step sets up the real thing on Frequency.`
            : `Free, self-paced, a few short steps each. Every step sets up the real thing on Frequency, so you finish with your business open. Finish Launch 101 and your launch, and you join the count of businesses launched here.`
        }
      >
        <Link className="btn fq-iri-btn" href={courseHref(first.slug)}>
          Start Launch {first.level}
        </Link>
        <Link className="btn btn-ghost fq-iri-rim" href={LIBRARY_HREF}>
          All of {LIBRARY_NAME}
        </Link>
      </DirHero>

      <DirSection id="courses" label="The courses" meta={count(LAUNCH_SCHOOL_COURSES.length, 'course', 'courses')} lede="Start with 101. Take 102 in your first month open.">
        <DirGrid label="Launch School courses">
          {LAUNCH_SCHOOL_COURSES.map((c) => {
            const card = bySlug.get(c.slug)
            return (
              <DirCard
                key={c.slug}
                href={courseHref(c.slug)}
                icon="lesson"
                image={card?.cover ?? null}
                tags={[CORE_COURSE_LABEL, 'Free', 'Self-paced', card?.certificate && 'Certificate']}
                title={`Launch ${c.level}: ${c.name}`}
                body={card?.summary ?? c.line}
                meta={[card && card.weeks > 0 && count(card.weeks, 'step', 'steps'), card && formatMinutes(card.minutes)]}
              />
            )
          })}
        </DirGrid>
      </DirSection>

      <DirSection label="How it works" title="A course and a launch, in one walk.">
        <DirGrid label="How Launch School works">
          {STEPS.map((s) => (
            <DirCard key={s.n} href={s.href} icon={s.icon} title={`${s.n}. ${s.title}`} body={s.body} />
          ))}
        </DirGrid>
      </DirSection>
    </DirPage>
  )
}
