import type { Metadata } from 'next'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, faqSchema } from '@/lib/jsonld'
import { OG_SITE, ROOT_OG_IMAGES } from '@/lib/site'
import { FrequencySubscribe } from '@/components/frequency/site/pages/funnel/frequency-subscribe'

export const metadata: Metadata = {
  title: 'Get notes from Frequency',
  description:
    "A few notes a month from Daniel Tyack, through Frequency: Circles, practices, and events. Leave your email, confirm the link, and you're on the list.",
  alternates: { canonical: '/subscribe' },
  // A retention page for people already here, not a search landing (SCAN-1017): out of the index and
  // the sitemap, links still followed.
  robots: { index: false, follow: true },
  openGraph: {
    ...OG_SITE,
    images: ROOT_OG_IMAGES,
    title: 'Get notes from Frequency',
    description: 'A few notes a month on Circles, practices, and events. Confirm your email and you’re on the list.',
    url: '/subscribe',
  },
  // Metadata merges per TOP-LEVEL KEY: setting only `openGraph` inherits the root `twitter`
  // block verbatim, so the X/Slack card served generic site copy. Mirror this page's own.
  twitter: {
    card: 'summary_large_image',
    title: 'Get notes from Frequency',
    description: 'A few notes a month on Circles, practices, and events. Confirm your email and you’re on the list.',
  },
}

export const revalidate = 3600

// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2826): each step and answer is one short line. The body ends on the
// one paid step (Join Crew to /pricing); the email form stays the page's free ask.
const HOW_IT_WORKS = [
  { t: 'Leave your email', b: 'First name is optional.' },
  { t: 'Confirm it’s you', b: 'Click the link we send. No click, no list.' },
  { t: 'Hear from Daniel', b: 'A few notes a month. Unsubscribe in one click.' },
]

const FAQS = [
  {
    q: 'Who is emailing me?',
    a: 'Daniel Tyack, through Frequency. A real person, not an automated drip.',
  },
  {
    q: 'How often will you email me?',
    a: 'A few times a month at most: new Circles, classes and events around North County.',
  },
  {
    q: 'Can I leave later?',
    a: 'Any time. Every email has a one-click unsubscribe.',
  },
]

export default function SubscribePage() {
  const schema = (
    <JsonLd
      data={[
        faqSchema(FAQS.map((f) => ({ q: f.q, a: f.a }))),
        breadcrumbSchema([{ name: 'Subscribe', path: '/subscribe' }]),
      ]}
    />
  )
  return (
    <>
      {schema}
      <FrequencySubscribe steps={HOW_IT_WORKS} faq={FAQS} />
    </>
  )
}
