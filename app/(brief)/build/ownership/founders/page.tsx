import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { buildGate } from '../../_library/gate'
import { chapterMetadata } from '../chapters'
import { ChapterHeader, chapterIntro, renderChapter } from '../chapter-frame'
import { FounderProgram } from './founder-program'

export const dynamic = 'force-dynamic'
export const metadata = { ...chapterMetadata('ownership-founders'), robots: LINK_ONLY_ROBOTS }

export default async function FounderPage() {
  const locked = await buildGate('ownership-founders')
  if (locked) return locked
  return renderChapter('ownership-founders', <>
    <ChapterHeader title={<>Founder Buy‑In <em className="bl-iri-text">Program</em></>}>
      {await chapterIntro('ownership-founders', 'The founding COO could become an owner through service and a purchase.')} Each operating founder could earn up to 10% and buy up to 5% more.
    </ChapterHeader>
    <FounderProgram />
  </>)
}
