// /launch-school: Launch School (owner 2026-12-07), Frequency's free self-paced courses that double as onboarding,
// and the public "businesses launched" count. Public and indexable. The page loads the courses and the count, sets
// metadata and schema, and renders the kit body.
import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema } from '@/lib/jsonld'
import { listCourses } from '@/lib/courses/library'
import { LIBRARY_HREF, LIBRARY_NAME, trackFor } from '@/lib/courses/tracks'
import { LAUNCH_SCHOOL_NAME, LAUNCH_SCHOOL_PATH, shownLaunchCount } from '@/lib/courses/launch-school'
import { OG_SITE, SITE_NAME } from '@/lib/site'
import { getLaunchSchoolCount } from '@/components/frequency/site/pages/shared/data'
import { FrequencyLaunchSchool } from '@/components/frequency/site/pages/courses/launch-school'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

export const revalidate = 3600

const TITLE = `${LAUNCH_SCHOOL_NAME}: free courses that get your business open`
const DESCRIPTION =
  'Launch 101 and Launch 102: free, self-paced courses where every step sets up the real thing on Frequency. Finish with your Spotlight, your Space, your first offer and your people.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: LAUNCH_SCHOOL_PATH },
  openGraph: { ...OG_SITE, title: `${TITLE} · ${SITE_NAME}`, description: DESCRIPTION, url: LAUNCH_SCHOOL_PATH, type: 'website', images: shareCardImages('page/launch-school') },
  twitter: { card: 'summary_large_image', images: twitterCardImages('page/launch-school'), title: `${TITLE} · ${SITE_NAME}`, description: DESCRIPTION },
}

export default async function LaunchSchoolPage() {
  const [all, raw] = await Promise.all([listCourses(), getLaunchSchoolCount()])
  const courses = all.filter((c) => trackFor(c) === 'launch')
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: LIBRARY_NAME, path: LIBRARY_HREF },
            { name: LAUNCH_SCHOOL_NAME, path: LAUNCH_SCHOOL_PATH },
          ]),
        ]}
      />
      <FrequencyLaunchSchool courses={courses} launched={shownLaunchCount(raw)} />
    </>
  )
}
