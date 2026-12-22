import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, chapterIntro, renderChapter } from '../chapter-frame'
import { StewardUnits } from './steward-units'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-founders'), robots: LINK_ONLY_ROBOTS }

// The route and the slug keep their first names because invites are keyed by them. The chapter is about the Stewards.
export default async function StewardsPage() {
  const locked = await buildGate('ownership-founders')
  if (locked) return locked
  return renderChapter('ownership-founders', <>
    <ChapterHeader title={<>Up to seven <em className="bl-iri-text">Stewards</em></>}>
      {await chapterIntro('ownership-founders', 'Stewards are the owner-operators who run Frequency.')} There would be up to seven Stewards: the Janitor, the COO and up to five open Steward seats.
    </ChapterHeader>
    <StewardUnits />
  </>)
}
