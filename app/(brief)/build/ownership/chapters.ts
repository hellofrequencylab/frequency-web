import type { Metadata } from 'next'
import type { BuildPage } from '../build-pages'

// Each chapter is a separate invite in the Governance shelf. The reader might hold only one.
export const chapters = [
  {
    slug: 'ownership', href: '/build/ownership', label: 'Overview',
    title: 'The Fifth Seat', kicker: 'Ownership proposal',
    summary: 'Women would lead Frequency. Members would own a fifth together and vote on how to use their share of profits.',
    image: '/brand/frequency/photos/boc-circle-sunset.jpg', imageAlt: 'A Circle gathering at sunset',
  },
  {
    slug: 'ownership-founders', href: '/build/ownership/founders', label: 'Founder buy-in',
    title: 'Founder Buy-In Program', kicker: 'The Fifth Seat · Founders',
    summary: 'Try a purchase, compare monthly payments and see how operating founders could earn and buy ownership.',
    image: '/brand/frequency/photos/gathering-11.jpg', imageAlt: 'Women celebrating together by the ocean',
  },
  {
    slug: 'ownership-coop', href: '/build/ownership/co-op', label: 'Member co-op',
    title: 'Member Cooperative', kicker: 'The Fifth Seat · Members',
    summary: 'See how a growing membership holds 20% together. Try a program pass and calculate a possible refund.',
    image: '/brand/frequency/photos/gathering-08.jpg', imageAlt: 'Neighbors gathered for a group hug on the beach',
  },
  {
    slug: 'ownership-governance', href: '/build/ownership/governance', label: 'Voting rules',
    title: 'Shared Leadership', kicker: 'The Fifth Seat · Governance',
    summary: 'Meet the five directors, try a board vote and see when members and the Women’s Council must agree.',
    image: '/brand/frequency/photos/boc-small-circle.jpg', imageAlt: 'A small Circle seated on blankets outdoors',
  },
] as const satisfies readonly (BuildPage & { slug: string; label: string })[]

export type Chapter = typeof chapters[number]['slug']

// Link previews reach people before the gate does, so they stay neutral: no ownership,
// payment or refund wording outside the invite (Daniel 2026-12-21, SCAN-1649).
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
