// /courses/<slug>/week-1: a preview of the first part of a course, free to read with no account. Same kit as the
// course page (dir-parts), a reading column beside the one action. Owner 2026-12-15: the whole week dumped on the page
// read as a mess, so the page is now "Preview the first week": what the week covers, step by step, then a short
// taste of the lesson. The full steps open in the course itself.

import Link from 'next/link'
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import { LIBRARY_NAME } from '@/lib/courses/tracks'
import { partPreview, type CoursePart } from '@/lib/courses/first-part'
import { runLabel } from '@/lib/courses/run-format'
import type { CourseView } from './course'
import { ActionPanel, DetailBody, DirHero, DirPage, Fact, photo } from '../discover/dir-parts'
import { CourseLeadForm } from './course-lead-form'
import { BOC_JOURNEY_SLUG, BOC_PRICE, BOC_REFUND_LINE, BOC_SEATS, bocPriceLine } from '@/lib/courses/boc-offer'

/** The Business of Community sells on its course page (owner card 2026-12-08), so its Week 1 page sends readers there to
 *  join, with the refund promise and the seat count (owner card 2026-12-11). */
const BOC_COURSE_PAGE = '/courses/business-of-community'

const KIND: Record<string, string> = {
  reading: 'Read',
  lesson: 'Lesson',
  exercise: 'Do',
  reflection: 'Reflect',
  resource: 'Resource',
  practice: 'Practice',
}

export function FrequencyCourseWeek({ v, part }: { v: CourseView; part: CoursePart }) {
  const run = runLabel(v.sessions)
  const first = v.sessions[0]
  const minutes = part.steps.reduce((n, s) => n + (s.minutes ?? 0), 0)
  const isBoc = v.slug === BOC_JOURNEY_SLUG
  const preview = partPreview(part)
  const primary = isBoc
    ? { href: BOC_COURSE_PAGE, label: `Join for ${BOC_PRICE}` }
    : first
    ? { href: `/events/${first.slug}`, label: 'Save your seat' }
    : { href: v.startHref, label: 'Start the course free' }
  return (
    <DirPage side="p">
      <DirHero
        crumbs={[
          { label: 'Home', href: '/' },
          { label: LIBRARY_NAME, href: '/courses' },
          { label: v.title, href: v.path },
          { label: 'Preview' },
        ]}
        image={v.image || photo('gathering-03.jpg')}
        title={part.title}
        lede={`Preview the first week of ${v.title}. No account needed.`}
        facts={
          <>
            <Fact icon="lesson">{part.steps.length} steps</Fact>
            {minutes > 0 && <Fact icon="clock">About {minutes} minutes</Fact>}
            {run && <Fact icon="event">Live: {run}</Fact>}
          </>
        }
      />
      <DetailBody
        main={
          <article className="dd-week">
            {part.intro && <p className="dd-prose">{part.intro}</p>}
            <section id="this-week">
              <h2>
                What’s in this week
                <small>{[`${part.steps.length} steps`, minutes > 0 ? `about ${minutes} minutes` : null].filter(Boolean).join(' · ')}</small>
              </h2>
              <ol className="dd-list">
                {part.steps.map((s) => (
                  <li key={s.id}>
                    {s.title}
                    <small>{[KIND[s.kind] ?? 'Step', s.minutes ? `${s.minutes} min` : null].filter(Boolean).join(' · ')}</small>
                  </li>
                ))}
              </ol>
            </section>
            {preview && (
              <section id={`step-${preview.stepId}`}>
                <h2>
                  {preview.title}
                  <small>A taste of this week’s lesson</small>
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {preview.blocks.map((b, i) =>
                    b.kind === 'p' ? (
                      <p key={i} className="dd-prose">
                        {b.text}
                      </p>
                    ) : (
                      <ul key={i} className="dd-list">
                        {b.items.map((it, j) => (
                          <li key={j}>{it}</li>
                        ))}
                      </ul>
                    ),
                  )}
                </div>
              </section>
            )}
            <p className="dd-prose" style={{ marginTop: 32 }}>
              {isBoc || first
                ? 'That’s the preview. The full lesson and the homework open when you join, and you practice the meeting live together. '
                : 'That’s the preview. The whole course is free on Frequency. '}
              <Link href={primary.href}>{primary.label}</Link>
              {primary.href !== v.path && (
                <>
                  {' '}or read <Link href={v.path}>about the course</Link>.
                </>
              )}
            </p>
          </article>
        }
        side={
          <>
            <ActionPanel title={first ? 'Join the next Run' : 'Keep going'}>
              <p>
                {isBoc
                  ? `${run}, live on Zoom. ${bocPriceLine()} ${BOC_SEATS} seats. ${BOC_REFUND_LINE}`
                  : first
                  ? `${run}, live on Zoom. Free. Save your seat once and you’re in for every session.`
                  : 'The rest of the course is free on Frequency. Make an account and pick up where this leaves off.'}
              </p>
              <Link className="btn fq-iri-btn" href={primary.href}>
                {primary.label}
              </Link>
              <Link className="btn btn-ghost fq-iri-rim" href={v.path}>
                About the course
              </Link>
            </ActionPanel>
            <ActionPanel title="Read it later">
              <p>Send this preview to your inbox{first ? ', with the dates' : ''}.</p>
              <CourseLeadForm slug={v.slug} />
            </ActionPanel>
          </>
        }
      />
      <KeepGoing
        title={first ? 'Bring this to the first session.' : 'Pick up where this leaves off.'}
        body={
          isBoc
            ? `Do the reading, then come practice it live with other organizers. ${BOC_SEATS} seats a Run. ${BOC_REFUND_LINE}`
            : first
            ? 'Do the reading, then come practice it live with others. One click saves your seat for the whole Run.'
            : 'The rest of the course is free. Start it when it suits you.'
        }
        primary={primary}
        secondary={{ href: '/courses', label: `More from ${LIBRARY_NAME}` }}
      />
    </DirPage>
  )
}
