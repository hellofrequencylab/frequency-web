// /courses/<slug>/week-1: the free preview of a Creator Lab course. What the first part covers, step by step,
// and a short taste of its lesson, open to anyone with no account and no email (owner 2026-11-18: a real slice of
// the course; owner 2026-12-15: a preview, not the whole week on the page). Indexable: it is the best answer to "how do I start" the course teaches. Its canonical is
// itself; it links back up to the course's one home.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema } from '@/lib/jsonld'
import { loadCoursePage } from '@/lib/courses/course-page'
import { firstPart } from '@/lib/courses/first-part'
import { LIBRARY_NAME } from '@/lib/courses/tracks'
import { OG_SITE, SITE_NAME } from '@/lib/site'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { FrequencyCourseWeek } from '@/components/frequency/site/pages/courses/course-week'

export const revalidate = 3600

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const page = await loadCoursePage(slug)
  const part = page ? firstPart(page.items) : null
  if (!page || !part) return { title: 'Course not found' }
  const title = `Preview ${part.title} · ${page.view.title}`
  const description = `Preview the first week of ${page.view.title}, ${part.title}, free with no account needed. Part of ${LIBRARY_NAME}, Frequency’s free training library.`
  const path = `/courses/${slug}/week-1`
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...OG_SITE, title: `${title} · ${SITE_NAME}`, description, url: path, type: 'article', images: shareCardImages(`course/${slug}`, page.view.title) },
    twitter: { card: 'summary_large_image', title: `${title} · ${SITE_NAME}`, description, images: twitterCardImages(`course/${slug}`) },
  }
}

export default async function CourseWeekOnePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const page = await loadCoursePage(slug)
  const part = page ? firstPart(page.items) : null
  if (!page || !part) notFound()
  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: LIBRARY_NAME, path: '/courses' },
          { name: page.view.title, path: page.view.path },
          { name: `Preview ${part.title}`, path: `/courses/${slug}/week-1` },
        ])}
      />
      <FrequencyCourseWeek v={page.view} part={part} />
    </>
  )
}
