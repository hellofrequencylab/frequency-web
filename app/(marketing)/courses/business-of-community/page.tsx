// /courses/business-of-community: the sales page for The Business of Community 101. Public and
// indexable. An EDITABLE_PAGES slug, on the /the-community pattern (ADR-1880): an operator's published
// document wins and is drawn by <BlockRender>; until one exists the body is the Frequency kit page
// (components/frequency/site/pages/courses/business-of-community.tsx), the approved design (owner
// 2026-11-18). The code template (lib/page-editor/templates/business-of-community.ts) stays the editor's
// starting document. templates.test.ts asserts it renders under the current block config.
//
// SCHEMA, and who emits each node:
//   · Course      here, from the live Journey (lib/courses/course-page.ts): its Run on the calendar, guides,
//                 outcomes and parts. The static facts below are the fallback when the Journey cannot be read.
//   · WebPage     <BlockDocJsonLd>, from this route's own title and description (a published document only).
//   · FAQPage     the kit page's questions (BOC_FAQ), or a published document's Accordion block.
//   · Breadcrumb  here: a block cannot know the route's place in the site.
//
// ⚠️ Do NOT add a coded section to this file. scripts/render-path-bodies.txt records
// `business-of-community 0` and check:render-path matches it exactly. New structure belongs in a block.
import type { Metadata } from 'next'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { BOC_PRICE } from '@/lib/courses/boc-offer'
import type { Data } from '@/lib/page-editor/types'
import { BlockRender } from '@/lib/page-editor/block-render'
import { BlockDocJsonLd } from '@/lib/page-editor/block-seo'
import { platformConfig } from '@/lib/page-editor/platform-config'
import { getPublishedPage, latestDay } from '@/lib/page-editor/data'
import { isWellFormed } from '@/lib/page-editor/templates/well-formed'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, courseSchema } from '@/lib/jsonld'
import { coursePageSchema, loadCoursePage } from '@/lib/courses/course-page'
import { LIBRARY_NAME } from '@/lib/courses/tracks'
import { FrequencyBusinessOfCommunity } from '@/components/frequency/site/pages/courses/business-of-community'
import { OG_SITE, SITE_NAME } from '@/lib/site'
import { runCopy } from '@/lib/courses/run-copy'
import { getJourneyOffer, seatLine } from '@/lib/journeys/paid'

export const revalidate = 3600

const SLUG = 'business-of-community'
const JOURNEY_SLUG = 'the-business-of-community-101'
const PATH = '/courses/business-of-community'
const COURSE_NAME = 'The Business of Community 101'
const TITLE = 'The Business of Community 101: live core training'
const DESCRIPTION =
  `Frequency’s four-week live workshop for anyone who gathers people, ${BOC_PRICE}. Four simple meetings on the PULSE rhythm, live on Zoom and run several times a year.`
const IMAGE = '/brand/frequency/photos/boc-circle-dusk.jpg'
const PUBLISHED = '2026-11-17'

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: {
      ...OG_SITE,
      title: `${COURSE_NAME} · ${SITE_NAME}`,
      description: DESCRIPTION,
      url: PATH,
      type: 'website',
      images: shareCardImages('page/courses-business-of-community'),
    },
    // Metadata merges per top-level key: set twitter too, or the card serves the root's generic copy.
    twitter: { card: 'summary_large_image', images: twitterCardImages('page/courses-business-of-community'), title: `${COURSE_NAME} · ${SITE_NAME}`, description: DESCRIPTION },
  }
}

export default async function BusinessOfCommunityPage() {
  const [page, course] = await Promise.all([getPublishedPage(SLUG), loadCoursePage(JOURNEY_SLUG).catch(() => null)])
  // Seats left in the Run, from real enrolments (LIVE-4150). seatLine stays quiet until five or fewer are left.
  const offer = course ? await getJourneyOffer(course.plan.id) : null
  const seats = offer ? seatLine(offer) : null
  const published = page?.doc ?? null
  const data: Data | null = isWellFormed(published) ? published : null
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: LIBRARY_NAME, path: '/courses' },
            { name: COURSE_NAME, path: PATH },
          ]),
          course
            ? coursePageSchema(course)
            : courseSchema({
                name: COURSE_NAME,
                description: DESCRIPTION,
                path: PATH,
                image: IMAGE,
                free: false,
                schedule: { duration: 'PT1H30M', repeatFrequency: 'Weekly', repeatCount: 4 },
              }),
        ]}
      />
      {data ? (
        <>
          <BlockDocJsonLd
            data={data}
            path={PATH}
            title={TITLE}
            description={DESCRIPTION}
            published={PUBLISHED}
            updated={latestDay(PUBLISHED, page?.published_at)}
            image={IMAGE}
            schemaType="WebPage"
          />
          <BlockRender config={platformConfig} data={data} />
        </>
      ) : (
        <FrequencyBusinessOfCommunity run={runCopy(course?.context.sessions ?? [], 4)} seats={seats} />
      )}
    </>
  )
}
