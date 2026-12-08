// /courses under the Frequency design: Creator Lab, Frequency's training library, one shelf per track. Drawn
// with the directory pieces every /discover index shares (dir-parts: the .phero hero, the labelled .sh head,
// the .g3 card grid), so the library reads like the rest of the public site. Server component, no client JS.
//
// Every card wears the Core Course badge (owner 2026-12-01), links to the course's ONE home (courseHref) and
// states the same facts in the same order: format (live or self-paced), length, certificate. Never /journeys/*: that is the member route, robots.ts disallows it.
//
// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2823): the lede leads with the host's pain in two sentences and the
// page ends on one paid step, Founding Year pricing, with free as a quiet text link. No price is typed here.

import Link from 'next/link'
import type { CourseCard } from '@/lib/courses/library'
import { CORE_COURSE_LABEL, COURSE_HUB, courseHref, LIBRARY_NAME, type CourseTrack } from '@/lib/courses/tracks'
import { formatMinutes } from '@/components/journey/discovery-widgets'
import { BETA_ENDS_DAY_LABEL } from '@/lib/core/launch-dates'
import { SITE } from '../shared/links'
import { aura } from '../shared/parts'
import { count, DirCard, DirEmpty, DirGrid, DirHero, DirPage, DirSection, photo } from '../discover/dir-parts'

const BETA_UNTIL = `${BETA_ENDS_DAY_LABEL}, 2027`

const startFmt = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })

/** "January 7": event timestamps hold the host's wall clock, so they read in UTC. */
function runStart(iso: string): string {
  return startFmt.format(new Date(iso))
}

/** The word a shelf counts its course's phases in: the Business of Community runs in weeks, Launch School in
 *  steps, the hosting courses in parts. */
function unitsFor(track: CourseTrack): [string, string] {
  if (track.key === 'launch') return ['step', 'steps']
  return track.key === 'business' ? ['week', 'weeks'] : ['part', 'parts']
}

export function FrequencyCourses({ shelves }: { shelves: { track: CourseTrack; courses: CourseCard[] }[] }) {
  const total = shelves.reduce((n, s) => n + s.courses.length, 0)
  return (
    <DirPage side="p">
      <DirHero
        crumbs={[{ label: 'Home', href: '/' }, { label: LIBRARY_NAME }]}
        image={photo('boc-circle-dusk.jpg')}
        title={
          <>
            {LIBRARY_NAME}. Free training for people <em className="fq-iri-text">who gather others.</em>
          </>
        }
        lede="Hosting on your own is a lot to figure out. Live workshops and short self-paced courses on the business side of community, taught by Frequency members. The first part of each is free to read.">
        <Link className="btn fq-iri-btn" href="/courses/business-of-community">
          The Business of Community
        </Link>
        <Link className="btn btn-ghost fq-iri-rim" href={COURSE_HUB.path}>
          {COURSE_HUB.label}
        </Link>
      </DirHero>

      {total === 0 ? (
        <DirSection label="The library" title="The first courses are on their way.">
          <DirEmpty
            title="Nothing to start just yet."
            body="The course library is being mapped. Read the guide to building community while you wait."
          >
            <Link className="btn fq-iri-btn" href="/how-to-build-community">
              Read the guide
            </Link>
          </DirEmpty>
        </DirSection>
      ) : (
        shelves.map(({ track, courses }) => {
          const [one, many] = unitsFor(track)
          return (
            <DirSection
              key={track.key}
              id={`track-${track.key}`}
              label={track.label}
              meta={count(courses.length, 'course', 'courses')}
              lede={track.lede}
            >
              <DirGrid label={track.label}>
                {courses.map((c) => (
                  <DirCard
                    key={c.slug}
                    href={courseHref(c.slug)}
                    icon="lesson"
                    image={c.cover}
                    tags={[CORE_COURSE_LABEL, c.free && 'Free', c.nextRun ? 'Live' : 'Self-paced', c.certificate && 'Certificate']}
                    title={c.title}
                    body={c.summary}
                    meta={[c.nextRun && `Next Run ${runStart(c.nextRun)}`, c.weeks > 0 && count(c.weeks, one, many), formatMinutes(c.minutes)]}
                  />
                ))}
              </DirGrid>
            </DirSection>
          )
        })
      )}

      {/* The closer is the page's one paid step (owner 2026-12-02): Founding Year pricing for the hosts these
          courses are for. Free stays a quiet text link under it. No price is typed here; /pricing reads the
          catalog. The kit's `.closer` band, as home and /spaces draw it. */}
      <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="charge" data-screen-label="Membership">
        <div className="bg" />
        <div className="fq-aura" style={aura(0.35)} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
            Founding Year
          </p>
          <h2 className="h-xl" style={{ marginTop: 22 }}>
            Learn it here. <em className="fq-iri-text">Run it on Frequency.</em>
          </h2>
          <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
            Business is for teachers and hosts who sell classes, tickets and memberships. Pay for your Founding Year by {BETA_UNTIL} to lock in the Founding price, and the Founding Member badge is yours for good.
          </p>
          <div className="ctas">
            <Link className="btn fq-iri-btn" href={SITE.pricing}>
              See Founding Year pricing
            </Link>
          </div>
          <p style={{ margin: '18px 0 0', fontSize: 'var(--fq-text-body-s)', color: 'var(--fq-text-muted)' }}>
            <Link href={SITE.createSpace}>Or open your Space free</Link>
          </p>
        </div>
      </section>
    </DirPage>
  )
}
