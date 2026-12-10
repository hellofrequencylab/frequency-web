import type { Metadata } from 'next'
import type { Data } from '@/lib/page-editor/types'
import { BlockRender } from '@/lib/page-editor/block-render'
import { BlockDocJsonLd } from '@/lib/page-editor/block-seo'
import { platformConfig } from '@/lib/page-editor/platform-config'
import { getPublishedPage, latestDay } from '@/lib/page-editor/data'
import { data as templateDoc } from '@/lib/page-editor/templates/about'
import { isWellFormed } from '@/lib/page-editor/templates/well-formed'
import { createAdminClient } from '@/lib/supabase/admin'
import { getLiveData } from '@/lib/page-editor/live-data'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema } from '@/lib/jsonld'
import { OG_SITE } from '@/lib/site'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'

export const revalidate = 3600

// Not the bare word (SCAN-678): the template appends the site name, and 'About · Frequency' names
// nothing a query contains. Shared with the AboutPage headline below so the two cannot drift.
const TITLE = "About Frequency and local community gatherings"

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    // Capped under the ~155 char search-snippet window, the same rule
    // /discover/circles/[id] already applies. This ran 326 characters, so
    // everything after "where they live" was cut by the SERP and the money
    // model was being written to an audience that never saw it. That paragraph
    // lives on the page and on /pricing, where a reader can actually read it.
    description:
      'The story behind Frequency and a place for community groups to share local Circles, classes and events. Read about the idea and the people behind it.',
    alternates: { canonical: '/about' },
    openGraph: {
      ...OG_SITE,
      images: shareCardImages('page/about'),
      title: 'About Frequency',
      description: 'The story behind Frequency and a place for community groups to share local Circles, classes and events. Read about the idea and the people behind it.',
      url: '/about',
    },
    // Metadata merges per TOP-LEVEL KEY, so a page that sets only `openGraph` inherits the ROOT
    // `twitter` block verbatim and posts the generic site card. Mirror the page's own OG values.
    twitter: {
      card: 'summary_large_image',
      images: twitterCardImages('page/about'),
      title: 'About Frequency',
      description: 'The story behind Frequency and a place for community groups to share local Circles, classes and events. Read about the idea and the people behind it.',
    },
  }
}

// A last-resort empty document. It is NOT a design decision: it exists only so the render path is
// total (see the gate note below), and nothing should ever reach it.
const EMPTY: Data = { content: [], root: {} }

// ONE RENDER PATH — /about is template-only (UX-MATURITY-PLAN Lift 5c, ADR-1068). The route is now
// metadata + server data + <BlockRender>: the words on this page live in the page editor, and an
// operator changing them changes the page. The coded `LegacyAbout` body (STORY_BEATS + Value + Ask,
// 250 lines) that used to sit below was already UNREACHABLE — `getTemplate('about')` always returns
// a well-formed document, so the `data ? … : <LegacyAbout />` branch could not be taken — which is
// why `about` was the safe first retirement: deleting it moves no pixels.
//
// THE CHAIN, and what watches each rung:
//   published doc  → an operator's published page wins.
//   code template  → lib/page-editor/templates/about.ts, now the LAST rung and therefore
//                    load-bearing. `templates.test.ts` asserts every EDITABLE_PAGES slug has a
//                    template the CURRENT block config can render, so the fall to EMPTY below
//                    cannot happen quietly (AGENTS.md: every fail-safe needs a gate that notices).
//   EMPTY          → unreachable; present so `data` is always a Data.
//
// ⚠️ Do NOT add a coded section to this file. `scripts/render-path-bodies.txt` records `about 0`
// and `check:render-path` matches it EXACTLY, so a second top-level component here fails the build.
// New marketing structure on this page belongs in a BLOCK (lib/page-editor/config.tsx).
// Article dates (SCAN-781). datePublished is the day this route first shipped (repository history:
// 2026-05-30); dateModified is the later of the template's last revision (2026-09-21) and the pages row's
// real published_at, so a Publish from /edit moves it and nothing is invented when none exists.
const PUBLISHED = '2026-05-30'
const UPDATED = '2026-09-21'

export default async function AboutPage() {
  const page = await getPublishedPage('about')
  const published = page?.doc ?? null
  const template = templateDoc
  const data: Data = isWellFormed(published) ? published : isWellFormed(template) ? template : EMPTY
  const live = await getLiveData(createAdminClient()).catch(() => null)
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: 'About', path: '/about' }])} />
      {/* AboutPage, not Article (SCAN-802): this document IS the page, and its headline is the page
          title rather than whatever the first block says. */}
      <BlockDocJsonLd
        data={data}
        path="/about"
        title={TITLE}
        schemaType="AboutPage"
        published={PUBLISHED}
        updated={latestDay(UPDATED, page?.published_at)}
      />
      <BlockRender config={platformConfig} data={data} metadata={live ? { live } : {}} />
    </>
  )
}
