import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, renderChapter } from '../chapter-frame'
import { SeatExamples } from './seat-examples'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-coop'), robots: LINK_ONLY_ROBOTS }

export default async function PeoplesRingPage() {
  const locked = await buildGate('ownership-coop')
  if (locked) return locked
  return renderChapter('ownership-coop', <>
    <ChapterHeader title={<>One seat. <em className="bl-iri-text">One vote.</em></>}>
      A seat would be one membership in the cooperative: $25 once, one person, one vote, whatever else you own. A person with a seat is a seatholder. The first group is the First 500.
    </ChapterHeader>
    <SeatExamples />
  </>)
}
