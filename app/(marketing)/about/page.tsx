import type { Metadata } from 'next'
import { BlockRender } from '@/lib/page-editor/block-render'
import { BlockDocJsonLd } from '@/lib/page-editor/block-seo'
import { platformConfig } from '@/lib/page-editor/platform-config'
import { getPublishedPage, latestDay } from '@/lib/page-editor/data'
import { isWellFormed } from '@/lib/page-editor/templates/well-formed'
import { createAdminClient } from '@/lib/supabase/admin'
import { getLiveData } from '@/lib/page-editor/live-data'
import { JsonLd } from '@/components/json-ld'
import { articleSchema, breadcrumbSchema } from '@/lib/jsonld'
import { FrequencyAbout } from '@/components/frequency/site/pages/about/frequency-about'
import { OG_SITE } from '@/lib/site'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

export const revalidate = 3600

// Not the bare word (SCAN-678): the template appends the site name, and 'About · Frequency' names
// nothing a query contains. Shared with the AboutPage headline below so the two cannot drift.
const TITLE = "About Frequency and local community gatherings"
const DESCRIPTION =
  'Circles, not walls. Bridges, not towers. Meet the team and advisors behind Frequency, and see how local community groups bring people together.'

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    // Capped under the ~155 char search-snippet window, the same rule
    // /discover/circles/[id] already applies. This ran 326 characters, so
    // everything after "where they live" was cut by the SERP and the money
    // model was being written to an audience that never saw it. That paragraph
    // lives on the page and on /pricing, where a reader can actually read it.
    description: DESCRIPTION,
    alternates: { canonical: '/about' },
    openGraph: {
      ...OG_SITE,
      images: shareCardImages('page/about'),
      title: 'About Frequency',
      description: DESCRIPTION,
      url: '/about',
    },
    // Metadata merges per TOP-LEVEL KEY, so a page that sets only `openGraph` inherits the ROOT
    // `twitter` block verbatim and posts the generic site card. Mirror the page's own OG values.
    twitter: {
      card: 'summary_large_image',
      images: twitterCardImages('page/about'),
      title: 'About Frequency',
      description: DESCRIPTION,
    },
  }
}

// ONE RENDER PATH, THE FREQUENCY LOOK (the same shape as /the-community, SCAN-1128, ADR-1880). The page
// stays editable: a document an operator published at /edit/about wins and is drawn by <BlockRender>;
// until one exists the body is the Frequency About page (owner's design canvas, 2026-12-16). The code
// template (lib/page-editor/templates/about.ts) is still what the editor opens on, and the coded page
// reads its questions from there, so the Lab's dates and the answers have one copy.
//
// Do NOT add a coded section to this file: `scripts/render-path-bodies.txt` records `about 0` and
// `check:render-path` matches it EXACTLY.
//
// Dates (SCAN-781). datePublished is the day this route first shipped (repository history: 2026-05-30);
// dateModified is the later of the coded page's last revision and the pages row's real published_at.
const PUBLISHED = '2026-05-30'
const UPDATED = '2026-12-16'

export default async function AboutPage() {
  const page = await getPublishedPage('about')
  const published = page?.doc ?? null
  if (!isWellFormed(published)) {
    return (
      <>
        <JsonLd
          data={[
            breadcrumbSchema([{ name: 'About', path: '/about' }]),
            // AboutPage, not Article (SCAN-802): the headline is the page title, not the hero line.
            articleSchema({ title: TITLE, description: DESCRIPTION, path: '/about', type: 'AboutPage', published: PUBLISHED, updated: UPDATED, image: '/images/about/hero.jpg' }),
          ]}
        />
        <FrequencyAbout />
      </>
    )
  }
  const live = await getLiveData(createAdminClient()).catch(() => null)
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: 'About', path: '/about' }])} />
      {/* AboutPage, not Article (SCAN-802): this document IS the page, and its headline is the page
          title rather than whatever the first block says. */}
      <BlockDocJsonLd
        data={published}
        path="/about"
        title={TITLE}
        schemaType="AboutPage"
        published={PUBLISHED}
        updated={latestDay(UPDATED, page?.published_at)}
      />
      <BlockRender config={platformConfig} data={published} metadata={live ? { live } : {}} />
    </>
  )
}
