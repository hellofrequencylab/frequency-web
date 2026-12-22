import type { Metadata } from 'next'
import type { BuildPage } from '../build-pages'

// Each chapter is a separate invite in the Governance shelf. The reader might hold only one.
// The slugs and routes are fixed: invites are keyed by them. The words here follow the chosen model:
// three rings, the Commons at 25%, and a $25 seat with one vote.
export const chapters = [
  {
    slug: 'ownership', href: '/build/ownership', label: 'Overview',
    title: 'The Fifth Seat', kicker: 'Ownership proposal',
    summary: 'Three rings would hold Frequency: the Women’s Council, the Stewards who run it, and the people, who own 25% together and elect the fifth director.',
    image: '/brand/frequency/photos/boc-circle-sunset.jpg', imageAlt: 'A Circle gathering at sunset',
  },
  {
    slug: 'ownership-founders', href: '/build/ownership/founders', label: 'Stewards',
    title: 'The Stewards', kicker: 'The Fifth Seat · Stewards',
    summary: 'Stewards are the owner-operators who run Frequency. See what an open Steward seat carries and step through how units move over time.',
    image: '/brand/frequency/photos/gathering-11.jpg', imageAlt: 'Women celebrating together by the ocean',
  },
  {
    slug: 'ownership-coop', href: '/build/ownership/co-op', label: 'Seatholders',
    title: 'The people’s ring', kicker: 'The Fifth Seat · Seatholders',
    summary: 'A seat would cost $25 once and carry one vote. See what the Commons is, where the People’s Share goes and how patronage on a program works.',
    image: '/brand/frequency/photos/gathering-08.jpg', imageAlt: 'Neighbors gathered for a group hug on the beach',
  },
  {
    slug: 'ownership-governance', href: '/build/ownership/governance', label: 'Council and board',
    title: 'Shared leadership', kicker: 'The Fifth Seat · Governance',
    summary: 'Meet the Council and the five directors, try a board vote and see when the Council and seatholders must agree.',
    image: '/brand/frequency/photos/boc-small-circle.jpg', imageAlt: 'A small Circle seated on blankets outdoors',
  },
] as const satisfies readonly (BuildPage & { slug: string; label: string })[]

export type Chapter = typeof chapters[number]['slug']

// Link previews reach people before the gate does, so they stay neutral: no ownership,
// payment or refund wording outside the invite (owner ruling 2026-12-21, SCAN-1649).
const PREVIEW_TITLE = 'The Fifth Seat · Frequency library'
const PREVIEW_DESCRIPTION = 'A private chapter in the Frequency library. Open it with your invite.'

export function chapterMetadata(id: Chapter): Metadata {
  const { href, image } = chapters.find(item => item.slug === id)!
  const title = PREVIEW_TITLE, description = PREVIEW_DESCRIPTION
  return {
    title, description, referrer: 'strict-origin-when-cross-origin',
    openGraph: { title, description, url: href, type: 'article', siteName: 'Frequency', images: [image] },
  }
}
